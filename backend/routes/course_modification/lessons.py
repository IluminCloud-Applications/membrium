from flask import Blueprint, jsonify, request, session, current_app
from functools import wraps
from datetime import datetime
from werkzeug.utils import secure_filename
from db.database import db
from db.utils import ensure_upload_directory
from models import Admin, Module, Lesson, Document, FAQ, LessonTranscript
from .transcript_sync import auto_fetch_transcript
from services.lesson_thumbnail import (
    youtube_thumbnail_url,
    extract_r2_thumbnail_background,
    save_uploaded_thumbnail,
)
import os
import logging
from cache import invalidate_lesson

logger = logging.getLogger("routes.course_modification.lessons")

lessons_bp = Blueprint('course_mod_lessons', __name__)


def admin_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if 'user_id' not in session or session.get('user_type') != 'admin':
            return jsonify({'error': 'Unauthorized'}), 401
        if not Admin.query.get(session['user_id']):
            return jsonify({'error': 'Unauthorized'}), 401
        return f(*args, **kwargs)
    return decorated_function


@lessons_bp.route('/modules/<int:module_id>/lessons', methods=['POST'])
@admin_required
def create_lesson(module_id):
    """Create a new lesson in a module."""
    module = Module.query.get_or_404(module_id)

    title = request.form.get('title', '').strip()
    description = request.form.get('description', '')
    video_url = request.form.get('video_url', '')
    video_type = request.form.get('video_platform', 'youtube')
    has_button = request.form.get('has_cta', 'false').lower() == 'true'
    button_text = request.form.get('cta_text') if has_button else None
    button_link = request.form.get('cta_url') if has_button else None
    button_delay = _parse_int(request.form.get('cta_delay'))

    if not title:
        return jsonify({'success': False, 'message': 'Título é obrigatório'}), 400

    # Derive YouTube thumbnail immediately from URL (no extra work needed)
    thumbnail = None
    if video_type == 'youtube' and video_url:
        thumbnail = youtube_thumbnail_url(video_url)

    new_lesson = Lesson(
        title=title,
        description=description,
        video_url=video_url,
        video_type=video_type,
        thumbnail_url=thumbnail,
        module=module,
        order=len(module.lessons) + 1,
        has_button=has_button,
        button_text=button_text,
        button_link=button_link,
        button_delay=button_delay,
        status='draft',
    )
    db.session.add(new_lesson)

    # Handle document uploads
    _handle_document_uploads(request, new_lesson)

    db.session.commit()

    # For R2 videos: prefer client-generated thumbnail; fallback to background extraction only if missing
    if video_type == 'cloudflare' and video_url and not thumbnail:
        uploaded_thumb = save_uploaded_thumbnail(request.files.get('thumbnail'), new_lesson.id)
        if uploaded_thumb:
            new_lesson.thumbnail_url = uploaded_thumb
            db.session.commit()
        else:
            extract_r2_thumbnail_background(
                current_app._get_current_object(),
                new_lesson.id,
                video_url,
                module.course_id,
                module_id,
            )

    # Auto-fetch transcript: synchronous for YouTube, background for Cloudflare/AssemblyAI
    transcript_result = {"success": False, "message": "Skipped"}
    if video_url and new_lesson.video_type in ('youtube', 'cloudflare'):
        logger.info(f"Auto-importando transcrição para lesson={new_lesson.id} (type={new_lesson.video_type})")
        transcript_result = auto_fetch_transcript(new_lesson.id)

    invalidate_lesson(module.course_id, module_id)
    return jsonify({
        'success': True,
        'lesson': _serialize_lesson(new_lesson),
        'transcript_imported': transcript_result.get('success', False),
        'transcript_message': transcript_result.get('message', ''),
    })


@lessons_bp.route('/lessons/<int:lesson_id>', methods=['PUT'])
@admin_required
def update_lesson(lesson_id):
    """Update a lesson."""
    lesson = Lesson.query.get_or_404(lesson_id)

    old_video_url = lesson.video_url
    old_video_type = lesson.video_type

    lesson.title = request.form.get('title', lesson.title)
    lesson.description = request.form.get('description', lesson.description)
    lesson.video_url = request.form.get('video_url', lesson.video_url)
    lesson.video_type = request.form.get('video_platform', lesson.video_type)

    has_button = request.form.get('has_cta', 'false').lower() == 'true'
    lesson.has_button = has_button
    lesson.button_text = request.form.get('cta_text') if has_button else None
    lesson.button_link = request.form.get('cta_url') if has_button else None
    lesson.button_delay = _parse_int(request.form.get('cta_delay'))

    # Regenerate thumbnail when video URL/type changed, a new thumbnail was uploaded, or thumbnail is missing
    video_changed = (lesson.video_url != old_video_url or lesson.video_type != old_video_type)
    has_uploaded_thumb = bool(request.files.get('thumbnail') and getattr(request.files.get('thumbnail'), 'filename', ''))
    needs_thumbnail = video_changed or has_uploaded_thumb or not lesson.thumbnail_url

    if needs_thumbnail:
        if lesson.video_type == 'youtube' and lesson.video_url:
            _delete_old_thumbnail(lesson)
            lesson.thumbnail_url = youtube_thumbnail_url(lesson.video_url)
        elif lesson.video_type == 'cloudflare' and lesson.video_url:
            _delete_old_thumbnail(lesson)
            lesson.thumbnail_url = None  # will be set after commit
        else:
            _delete_old_thumbnail(lesson)
            lesson.thumbnail_url = None

    _handle_document_uploads(request, lesson)
    db.session.commit()

    # For R2 videos: prefer client-generated thumbnail; fallback to background extraction only if missing
    if needs_thumbnail and lesson.video_type == 'cloudflare' and lesson.video_url:
        uploaded_thumb = save_uploaded_thumbnail(request.files.get('thumbnail'), lesson.id)
        if uploaded_thumb:
            lesson.thumbnail_url = uploaded_thumb
            db.session.commit()
        else:
            extract_r2_thumbnail_background(
                current_app._get_current_object(),
                lesson.id,
                lesson.video_url,
                lesson.module.course_id,
                lesson.module_id,
            )

    invalidate_lesson(lesson.module.course_id, lesson.module_id)
    return jsonify({
        'success': True,
        'lesson': _serialize_lesson(lesson),
    })


@lessons_bp.route('/lessons/<int:lesson_id>/status', methods=['PUT'])
@admin_required
def update_lesson_status(lesson_id):
    """Update only the status (draft/published) of a single lesson."""
    lesson = Lesson.query.get_or_404(lesson_id)
    data = request.get_json() or {}
    status = data.get('status')
    if status not in ('draft', 'published'):
        return jsonify({'success': False, 'message': 'Status inválido'}), 400

    lesson.status = status
    db.session.commit()

    invalidate_lesson(lesson.module.course_id, lesson.module_id)
    return jsonify({
        'success': True,
        'lesson': _serialize_lesson(lesson),
    })


@lessons_bp.route('/lessons/<int:lesson_id>', methods=['DELETE'])
@admin_required
def delete_lesson(lesson_id):
    """Delete a lesson and all related data (optionally deleting the R2 video)."""
    try:
        lesson = Lesson.query.get_or_404(lesson_id)
        delete_r2 = request.args.get('delete_r2', 'false').lower() in ('1', 'true', 'yes')
        video_type = lesson.video_type
        video_url = lesson.video_url

        for faq in FAQ.query.filter_by(lesson_id=lesson_id).all():
            db.session.delete(faq)

        transcript = LessonTranscript.query.filter_by(lesson_id=lesson_id).first()
        if transcript:
            db.session.delete(transcript)

        for doc in lesson.documents[:]:
            _delete_file(doc.filename)
            db.session.delete(doc)

        course_id = lesson.module.course_id
        module_id = lesson.module_id
        _delete_old_thumbnail(lesson)
        db.session.delete(lesson)
        db.session.commit()
        invalidate_lesson(course_id, module_id)

        r2_deleted = False
        r2_error = None
        if delete_r2 and video_type == 'cloudflare' and video_url:
            from integrations.cloudflare_r2 import delete_from_r2
            r2_deleted, r2_error = delete_from_r2(video_url)
            if not r2_deleted:
                logger.warning(f"Falha ao remover vídeo do R2 para lesson={lesson_id}: {r2_error}")

        return jsonify({
            'success': True,
            'r2_deleted': r2_deleted,
            'r2_error': r2_error,
        })

    except Exception as e:
        print(f"Erro ao deletar aula: {e}")
        db.session.rollback()
        return jsonify({'success': False, 'message': 'Erro ao deletar aula'}), 500


@lessons_bp.route('/lessons/reorder', methods=['POST'])
@admin_required
def reorder_lessons():
    """Reorder lessons by providing an ordered list of IDs."""
    data = request.get_json()
    new_order = data.get('order', [])
    course_id = None
    module_id = None
    for index, lesson_id in enumerate(new_order, start=1):
        lesson = Lesson.query.get(lesson_id)
        if lesson:
            lesson.order = index
            if module_id is None:
                module_id = lesson.module_id
                course_id = lesson.module.course_id
    db.session.commit()
    if course_id and module_id:
        invalidate_lesson(course_id, module_id)
    return jsonify({'success': True})


@lessons_bp.route('/lessons/<int:lesson_id>/move', methods=['POST'])
@admin_required
def move_lesson(lesson_id):
    """Move a lesson to another module within the same course and update ordering."""
    lesson = Lesson.query.get_or_404(lesson_id)
    data = request.get_json() or {}
    target_module_id = data.get('target_module_id')
    if not target_module_id:
        return jsonify({'success': False, 'message': 'target_module_id é obrigatório'}), 400

    target_module = Module.query.get_or_404(target_module_id)
    source_module_id = lesson.module_id
    course_id = lesson.module.course_id

    if target_module.course_id != course_id:
        return jsonify({'success': False, 'message': 'O módulo de destino deve pertencer ao mesmo curso'}), 400

    target_order = data.get('target_order')
    source_order = data.get('source_order')

    if source_module_id != target_module.id:
        lesson.module_id = target_module.id
        db.session.flush()

    if isinstance(target_order, list) and target_order:
        for index, lid in enumerate(target_order, start=1):
            item = Lesson.query.get(lid)
            if item and item.module_id == target_module.id:
                item.order = index
    elif source_module_id != target_module.id:
        max_order = db.session.query(db.func.max(Lesson.order)).filter(
            Lesson.module_id == target_module.id,
            Lesson.id != lesson.id,
        ).scalar() or 0
        lesson.order = max_order + 1

    if source_module_id != target_module.id:
        if isinstance(source_order, list):
            for index, lid in enumerate(source_order, start=1):
                item = Lesson.query.get(lid)
                if item and item.module_id == source_module_id:
                    item.order = index
        else:
            remaining = Lesson.query.filter_by(module_id=source_module_id).order_by(Lesson.order).all()
            for index, item in enumerate(remaining, start=1):
                item.order = index

    db.session.commit()

    invalidate_lesson(course_id, source_module_id)
    if target_module.id != source_module_id:
        invalidate_lesson(course_id, target_module.id)

    return jsonify({
        'success': True,
        'lesson': _serialize_lesson(lesson),
    })


@lessons_bp.route('/lessons/<int:lesson_id>/files/<int:file_id>', methods=['DELETE'])
@admin_required
def delete_lesson_file(lesson_id, file_id):
    """Delete a single file from a lesson."""
    document = Document.query.get_or_404(file_id)
    if document.lesson_id != lesson_id:
        return jsonify({'success': False, 'message': 'Arquivo não pertence a esta aula'}), 400

    try:
        lesson = Lesson.query.get(lesson_id)
        course_id = lesson.module.course_id if lesson else None
        module_id = lesson.module_id if lesson else None
        _delete_file(document.filename)
        db.session.delete(document)
        db.session.commit()
        if course_id and module_id:
            invalidate_lesson(course_id, module_id)
        return jsonify({'success': True})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': f'Erro: {str(e)}'}), 500


# ---- Helpers ----

def _parse_int(value):
    """Parse string to int, return None if invalid."""
    if value and str(value).strip():
        try:
            return int(value)
        except ValueError:
            return None
    return None


def _delete_old_thumbnail(lesson: Lesson):
    """Remove the locally stored thumbnail file when the video is replaced."""
    if lesson.thumbnail_url and lesson.thumbnail_url.startswith('/static/uploads/'):
        filepath = lesson.thumbnail_url.split('?', 1)[0].lstrip('/')
        if os.path.exists(filepath):
            try:
                os.remove(filepath)
            except Exception:
                pass


def _delete_file(filename):
    """Safely delete a file from uploads."""
    try:
        path = os.path.join('static/uploads', filename)
        if os.path.exists(path):
            os.remove(path)
    except Exception:
        pass


def _handle_document_uploads(req, lesson):
    """Process document file uploads for a lesson."""
    documents = req.files.getlist('documents')
    for doc in documents:
        if doc and doc.filename:
            ensure_upload_directory()
            filename = secure_filename(
                f"doc_{datetime.now().strftime('%Y%m%d%H%M%S')}_{doc.filename}"
            )
            doc.save(os.path.join('static/uploads', filename))
            new_doc = Document(filename=filename, lesson=lesson)
            db.session.add(new_doc)


def _serialize_lesson(lesson):
    """Serialize a lesson to dict."""
    return {
        'id': lesson.id,
        'module_id': lesson.module_id,
        'title': lesson.title,
        'description': lesson.description or '',
        'video_platform': lesson.video_type or 'youtube',
        'video_url': lesson.video_url or '',
        'thumbnail_url': lesson.thumbnail_url or '',
        'order': lesson.order,
        'status': lesson.status or 'published',
        'has_cta': lesson.has_button or False,
        'cta_text': lesson.button_text or '',
        'cta_url': lesson.button_link or '',
        'cta_delay': lesson.button_delay or 0,
        'attachments': [{
            'id': doc.id,
            'name': doc.filename,
        } for doc in lesson.documents],
    }
