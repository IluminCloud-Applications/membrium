"""
Hidden Admin Migration Routes (/api/admin/migrate/*).

Allows admins who know the /admin/migrate URL to inspect where all lesson
videos are hosted and migrate Cloudflare R2 / direct MP4 videos to YouTube
via streaming (zero full-file RAM buffering).
"""
import logging
from functools import wraps
import requests as http_requests
from flask import Blueprint, jsonify, request, session

from db.database import db
from db.integration_helpers import get_integration
from models import Admin, Course, Lesson, Module
from cache import invalidate_course, invalidate_lesson

logger = logging.getLogger("routes.migrate")

migrate_bp = Blueprint("admin_migrate", __name__)


def admin_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if "user_id" not in session or session.get("user_type") != "admin":
            return jsonify({"success": False, "message": "Não autorizado"}), 401
        if not Admin.query.get(session["user_id"]):
            return jsonify({"success": False, "message": "Não autorizado"}), 401
        return f(*args, **kwargs)
    return decorated_function


def _get_youtube_status():
    _, youtube = get_integration("youtube")
    connected = bool(
        youtube.get("refresh_token")
        and youtube.get("client_id")
        and youtube.get("client_secret")
    )
    return connected, youtube


@migrate_bp.route("/api/admin/migrate/videos", methods=["GET"])
@admin_required
def list_migrate_videos():
    """Return all lessons with videos, their current hosting platform, and YouTube status."""
    yt_connected, yt_cfg = _get_youtube_status()

    rows = (
        db.session.query(Lesson, Module, Course)
        .join(Module, Lesson.module_id == Module.id)
        .join(Course, Module.course_id == Course.id)
        .order_by(Course.id.asc(), Module.order.asc(), Lesson.order.asc())
        .all()
    )

    videos = []
    summary = {
        "total": 0,
        "cloudflare": 0,
        "youtube": 0,
        "vturb": 0,
        "custom": 0,
        "other": 0,
    }

    for lesson, module, course in rows:
        video_url = (lesson.video_url or "").strip()
        if not video_url:
            continue

        vtype = (lesson.video_type or "other").lower()
        summary["total"] += 1
        if vtype in summary:
            summary[vtype] += 1
        else:
            summary["other"] += 1

        videos.append({
            "lessonId": lesson.id,
            "lessonTitle": lesson.title,
            "status": lesson.status or "published",
            "moduleId": module.id,
            "moduleName": module.name,
            "courseId": course.id,
            "courseName": course.name,
            "videoType": vtype,
            "videoUrl": video_url,
        })

    return jsonify({
        "success": True,
        "youtubeConnected": yt_connected,
        "youtubeChannel": yt_cfg.get("channel_title") or yt_cfg.get("channel_name") or None,
        "summary": summary,
        "videos": videos,
    })


@migrate_bp.route("/api/admin/migrate/video/<int:lesson_id>", methods=["POST"])
@admin_required
def migrate_single_video(lesson_id):
    """Stream a lesson's video from its Cloudflare R2 / direct URL to YouTube and update the lesson."""
    from integrations.youtube.resumable_session import create_resumable_upload_session
    from integrations.youtube.connection import get_youtube_service
    from integrations.youtube.playlist import get_or_create_playlist, add_video_to_playlist
    from services.lesson_thumbnail import youtube_thumbnail_url

    data = request.get_json(silent=True) or {}
    target = (data.get("target") or "youtube").lower()
    if target != "youtube":
        return jsonify({"success": False, "message": "Destino de migração não suportado."}), 400

    yt_connected, yt_cfg = _get_youtube_status()
    if not yt_connected:
        return jsonify({"success": False, "message": "YouTube não está conectado nas integrações."}), 400

    lesson = Lesson.query.get_or_404(lesson_id)
    source_url = (lesson.video_url or "").strip()
    if not source_url or not source_url.startswith(("http://", "https://")):
        return jsonify({"success": False, "message": "URL do vídeo inválida para migração."}), 400

    if (lesson.video_type or "").lower() == "youtube":
        return jsonify({"success": False, "message": "Esta aula já está no YouTube."}), 400

    playlist_id = (data.get("playlist_id") or "").strip() or None

    try:
        # 1. Open streaming GET to R2 / CDN URL
        with http_requests.get(source_url, stream=True, timeout=(15, 600)) as src_resp:
            if src_resp.status_code >= 400:
                return jsonify({
                    "success": False,
                    "message": f"Falha ao baixar vídeo da origem (HTTP {src_resp.status_code}).",
                }), 502

            content_type = (src_resp.headers.get("Content-Type") or "video/mp4").split(";")[0].strip()
            if content_type.startswith("text/html"):
                return jsonify({
                    "success": False,
                    "message": "A URL retornou uma página HTML em vez de um arquivo de vídeo.",
                }), 400

            raw_len = src_resp.headers.get("Content-Length")
            content_length = int(raw_len) if raw_len and raw_len.isdigit() else None

            # 2. Create YouTube resumable upload session (description stays in DB for the member area)
            session_result = create_resumable_upload_session(
                client_id=yt_cfg["client_id"],
                client_secret=yt_cfg["client_secret"],
                refresh_token=yt_cfg["refresh_token"],
                title=lesson.title or f"Aula {lesson.id}",
                description="",
                privacy_status="unlisted",
                content_type=content_type,
                content_length=content_length,
            )

            if not session_result.get("success"):
                return jsonify({
                    "success": False,
                    "message": session_result.get("error", "Falha ao criar sessão no YouTube."),
                }), 502

            upload_url = session_result["upload_url"]

            # 3. Upload to YouTube using official 8 MB Content-Range chunks (max 8 MB RAM)
            if content_length is not None and content_length > 0:
                chunk_target = 8 * 1024 * 1024  # 8 MB (multiple of 256 KB required by Google)
                buf = bytearray()
                offset = 0
                yt_resp = None

                def _send_range_chunk(chunk_bytes: bytes, start_pos: int):
                    end_pos = start_pos + len(chunk_bytes) - 1
                    return http_requests.put(
                        upload_url,
                        data=bytes(chunk_bytes),
                        headers={
                            "Content-Type": content_type,
                            "Content-Range": f"bytes {start_pos}-{end_pos}/{content_length}",
                        },
                        timeout=(15, 300),
                    )

                for piece in src_resp.iter_content(chunk_size=1024 * 1024):
                    if not piece:
                        continue
                    buf.extend(piece)
                    while len(buf) >= chunk_target:
                        part = buf[:chunk_target]
                        del buf[:chunk_target]
                        yt_resp = _send_range_chunk(part, offset)
                        offset += len(part)
                        if yt_resp.status_code not in (200, 201, 308):
                            break
                    if yt_resp is not None and yt_resp.status_code not in (200, 201, 308):
                        break

                if buf and (yt_resp is None or yt_resp.status_code == 308):
                    yt_resp = _send_range_chunk(buf, offset)
            else:
                # Unknown Content-Length: let requests use Transfer-Encoding: chunked WITHOUT Content-Length
                def chunk_generator():
                    for piece in src_resp.iter_content(chunk_size=1024 * 1024):
                        if piece:
                            yield piece

                yt_resp = http_requests.put(
                    upload_url,
                    data=chunk_generator(),
                    headers={"Content-Type": content_type},
                    timeout=(15, 600),
                )

            if yt_resp is None or yt_resp.status_code not in (200, 201):
                status_code = yt_resp.status_code if yt_resp is not None else "N/A"
                body_text = yt_resp.text if yt_resp is not None else ""
                logger.error(f"[migrate] YouTube upload failed ({status_code}): {body_text}")
                return jsonify({
                    "success": False,
                    "message": f"YouTube retornou erro {status_code} durante o upload.",
                }), 502

            yt_data = yt_resp.json()
            video_id = yt_data.get("id")
            if not video_id:
                return jsonify({
                    "success": False,
                    "message": "YouTube não retornou o ID do vídeo.",
                }), 502

        # 4. Add to module playlist (best-effort)
        module = lesson.module
        if module:
            try:
                service = get_youtube_service(
                    client_id=yt_cfg["client_id"],
                    client_secret=yt_cfg["client_secret"],
                    refresh_token=yt_cfg["refresh_token"],
                )
                if not playlist_id:
                    course_name = module.course.name if module.course else ""
                    desc = f'Aulas do módulo "{module.name}"'
                    if course_name:
                        desc += f" — Curso: {course_name}"
                    playlist_id = get_or_create_playlist(
                        youtube_service=service,
                        title=module.name,
                        description=desc,
                    )
                if playlist_id:
                    add_video_to_playlist(service, playlist_id, video_id)
            except Exception as pl_err:
                logger.warning(f"[migrate] Playlist warning for lesson {lesson.id}: {pl_err}")

        # 5. Update lesson in DB to point to YouTube
        new_url = f"https://www.youtube.com/watch?v={video_id}"
        lesson.video_url = new_url
        lesson.video_type = "youtube"
        thumb = youtube_thumbnail_url(new_url)
        if thumb:
            lesson.thumbnail_url = thumb
        db.session.commit()

        if module:
            invalidate_lesson(module.course_id, module.id)
            invalidate_course(module.course_id)

        logger.info(f"[migrate] Lesson {lesson.id} migrated to {new_url}")
        return jsonify({
            "success": True,
            "lessonId": lesson.id,
            "videoId": video_id,
            "videoUrl": new_url,
            "videoType": "youtube",
            "playlistId": playlist_id,
        })

    except http_requests.RequestException as e:
        logger.error(f"[migrate] Network error for lesson {lesson.id}: {e}")
        return jsonify({"success": False, "message": f"Erro de rede: {str(e)}"}), 502
    except Exception as e:
        db.session.rollback()
        logger.error(f"[migrate] Unexpected error for lesson {lesson.id}: {e}", exc_info=True)
        return jsonify({"success": False, "message": f"Erro inesperado: {str(e)}"}), 500
