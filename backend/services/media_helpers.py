"""
Shared helpers for handling image/video uploads and their paired WebP posters.
"""
import os
from pathlib import Path
from typing import Optional

VIDEO_EXTENSIONS = {".mp4", ".webm", ".mov", ".m4v"}
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
ALLOWED_MEDIA_EXTENSIONS = VIDEO_EXTENSIONS | IMAGE_EXTENSIONS

_MIME_TO_EXT = {
    "video/mp4": ".mp4",
    "video/webm": ".webm",
    "video/quicktime": ".mov",
    "video/x-m4v": ".m4v",
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}


def is_video_filename(filename: Optional[str]) -> bool:
    """Return True if the filename has a supported video extension."""
    if not filename:
        return False
    return Path(filename).suffix.lower() in VIDEO_EXTENSIONS


def poster_filename_for(filename: Optional[str]) -> Optional[str]:
    """Return the paired `_poster.webp` filename for a video, or None for images."""
    if not filename or not is_video_filename(filename):
        return None
    return f"{Path(filename).stem}_poster.webp"


def resolve_media_extension(file_storage) -> str:
    """Resolve a safe extension from the uploaded filename or MIME type."""
    ext = Path(getattr(file_storage, "filename", "") or "").suffix.lower()
    if ext in ALLOWED_MEDIA_EXTENSIONS:
        return ext
    mimetype = (getattr(file_storage, "mimetype", "") or "").lower()
    return _MIME_TO_EXT.get(mimetype, ".jpg")


def save_uploaded_media(
    file_storage,
    stem: str,
    uploads_dir: str = "static/uploads",
    poster_file=None,
) -> str:
    """
    Save an uploaded image or video preserving its extension,
    and save its paired `_poster.webp` if provided for a video.
    """
    ext = resolve_media_extension(file_storage)
    filename = f"{stem}{ext}"
    file_storage.save(os.path.join(uploads_dir, filename))

    if poster_file and is_video_filename(filename):
        poster_name = poster_filename_for(filename)
        if poster_name:
            poster_file.save(os.path.join(uploads_dir, poster_name))

    return filename


def remove_media_and_poster(filename: Optional[str], uploads_dir: str = "static/uploads") -> None:
    """Remove a media file and its paired `_poster.webp` (if any) from disk."""
    if not filename:
        return

    for candidate in (filename, poster_filename_for(filename)):
        if not candidate:
            continue
        path = os.path.join(uploads_dir, candidate)
        if os.path.exists(path):
            try:
                os.remove(path)
            except OSError:
                pass
