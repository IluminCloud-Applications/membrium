from flask import Blueprint, jsonify, request, session, url_for
from functools import wraps
from datetime import datetime
from db.database import db
from db.utils import ensure_upload_directory
from db.integration_helpers import get_integration, set_integration
from models import Admin, Course, Module, Lesson, Document
import os
from cache import invalidate_course, cache_delete_pattern
from services.media_helpers import save_uploaded_media, remove_media_and_poster

course_details_bp = Blueprint('course_details', __name__)


def admin_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if 'user_id' not in session or session.get('user_type') != 'admin':
            return jsonify({'error': 'Unauthorized'}), 401
        if not Admin.query.get(session['user_id']):
            return jsonify({'error': 'Unauthorized'}), 401
        return f(*args, **kwargs)
    return decorated_function


def _image_url(filename):
    """Build image URL or return None."""
    if not filename:
        return None
    return url_for('static', filename=f'uploads/{filename}')


def _serialize_lesson(lesson):
    """Serialize a lesson for the modification page."""
    return {
        'id': lesson.id,
        'module_id': lesson.module_id,
        'title': lesson.title,
        'description': lesson.description or '',
        'video_platform': lesson.video_type or 'youtube',
        'video_url': lesson.video_url or '',
        'order': lesson.order,
        'status': lesson.status or 'published',
        'has_cta': lesson.has_button or False,
        'cta_text': lesson.button_text or '',
        'cta_url': lesson.button_link or '',
        'cta_delay': lesson.button_delay or 0,
        'attachments': [{
            'id': doc.id,
            'name': doc.filename,
            'url': _image_url(doc.filename),
        } for doc in lesson.documents],
    }


def _serialize_module(module):
    """Serialize a module with its lessons."""
    return {
        'id': module.id,
        'course_id': module.course_id,
        'name': module.name,
        'image': _image_url(module.image),
        'order': module.order,
        'unlock_after_days': module.unlock_after_days or 0,
        'lessons': [_serialize_lesson(l) for l in module.lessons],
    }


@course_details_bp.route('/<int:course_id>', methods=['GET'])
@admin_required
def get_course_full(course_id):
    """Get full course data for the modification page."""
    course = Course.query.get_or_404(course_id)

    # Return global menu instead of per-course menu
    _, menu_config = get_integration('menu')
    global_menu = menu_config.get('items', [])

    principal_course = Course.query.filter_by(category='principal').first()
    has_principal_cover = False
    if principal_course:
        has_principal_cover = bool(principal_course.cover_desktop or principal_course.cover_mobile)

    return jsonify({
        'id': course.id,
        'name': course.name,
        'description': course.description or '',
        'category': course.category or 'principal',
        'is_published': course.is_published,
        'modules': [_serialize_module(m) for m in course.modules],
        'cover': {
            'desktop': _image_url(course.cover_desktop),
            'mobile': _image_url(course.cover_mobile),
        },
        'menu_items': global_menu,
        'has_principal_cover': has_principal_cover,
    })


@course_details_bp.route('/<int:course_id>/cover', methods=['PUT'])
@admin_required
def update_cover(course_id):
    """Update course cover images (desktop and/or mobile)."""
    course = Course.query.get_or_404(course_id)
    ensure_upload_directory()

    for field in ['desktop', 'mobile']:
        file = request.files.get(field)
        poster = request.files.get(f'{field}_poster')
        removed = request.form.get(f'{field}_removed') == 'true'
        attr = f'cover_{field}'

        if file:
            filename = save_uploaded_media(
                file,
                f"cover_{field}_{course_id}_{datetime.now().strftime('%Y%m%d%H%M%S')}",
                'static/uploads',
                poster_file=poster,
            )
            # Remove old file and its paired poster
            old = getattr(course, attr)
            if old:
                remove_media_and_poster(old, 'static/uploads')
            setattr(course, attr, filename)
        elif removed:
            old = getattr(course, attr)
            if old:
                remove_media_and_poster(old, 'static/uploads')
            setattr(course, attr, None)

    db.session.commit()
    invalidate_course(course_id)
    return jsonify({
        'success': True,
        'cover': {
            'desktop': _image_url(course.cover_desktop),
            'mobile': _image_url(course.cover_mobile),
        },
    })


@course_details_bp.route('/<int:course_id>/menu', methods=['PUT', 'POST'])
@admin_required
def update_menu(course_id):
    """Replace all global menu items (shared across all courses)."""
    data = request.get_json()
    if data is None:
        return jsonify({'success': False, 'message': 'Body inválido'}), 400

    items = data.get('items', [])
    set_integration('menu', True, {'items': items})
    # Menu is embedded in every course response — wipe all course detail caches
    cache_delete_pattern('course:*:detail')

    return jsonify({
        'success': True,
        'menu_items': items,
    })
