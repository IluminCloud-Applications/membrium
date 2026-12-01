"""Admin comments moderation and global toggle API."""
from datetime import datetime
from functools import wraps
from flask import Blueprint, request, jsonify, session
from sqlalchemy import or_, func

from db.database import db
from db.integration_helpers import get_integration, set_integration
from models import Admin, Course, Module, Lesson, Student, LessonComment

comments_bp = Blueprint('comments', __name__, url_prefix='/api/comments')

VALID_STATUSES = {'pending', 'approved', 'rejected'}


def admin_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session or session.get('user_type') != 'admin':
            return jsonify({'error': 'Unauthorized'}), 401
        if not Admin.query.get(session['user_id']):
            return jsonify({'error': 'Unauthorized'}), 401
        return f(*args, **kwargs)
    return decorated


def _serialize_admin_comment(comment: LessonComment, student: Student, lesson: Lesson, module: Module, course: Course):
    return {
        'id': comment.id,
        'content': comment.content,
        'status': comment.status,
        'createdAt': comment.created_at.isoformat() if comment.created_at else None,
        'reviewedAt': comment.reviewed_at.isoformat() if comment.reviewed_at else None,
        'adminReply': comment.admin_reply,
        'repliedAt': comment.replied_at.isoformat() if comment.replied_at else None,
        'repliedBy': (
            {
                'id': comment.replier.id,
                'name': comment.replier.name or comment.replier.platform_name or 'Equipe',
            }
            if comment.replier
            else None
        ),
        'student': {
            'id': student.id,
            'name': student.name,
            'email': student.email,
        },
        'lesson': {
            'id': lesson.id,
            'title': lesson.title,
        },
        'module': {
            'id': module.id,
            'name': module.name,
        },
        'course': {
            'id': course.id,
            'name': course.name,
        },
    }


@comments_bp.route('/settings', methods=['GET'])
@admin_required
def get_comments_settings():
    enabled, _ = get_integration('comments')
    return jsonify({'enabled': bool(enabled)})


@comments_bp.route('/settings', methods=['PUT'])
@admin_required
def update_comments_settings():
    data = request.get_json() or {}
    enabled = bool(data.get('enabled', False))
    _, current_config = get_integration('comments')
    set_integration('comments', enabled, current_config)
    return jsonify({'success': True, 'enabled': enabled})


@comments_bp.route('', methods=['GET'])
@admin_required
def list_comments():
    enabled, _ = get_integration('comments')

    status_filter = request.args.get('status', 'pending')
    course_id = request.args.get('course_id', 'all')
    search = (request.args.get('search') or '').strip()
    sort = request.args.get('sort', 'newest')
    page = max(1, request.args.get('page', 1, type=int))
    per_page = min(100, max(1, request.args.get('per_page', 20, type=int)))

    query = (
        db.session.query(LessonComment, Student, Lesson, Module, Course)
        .join(Student, LessonComment.student_id == Student.id)
        .join(Lesson, LessonComment.lesson_id == Lesson.id)
        .join(Module, Lesson.module_id == Module.id)
        .join(Course, Module.course_id == Course.id)
    )

    if status_filter in VALID_STATUSES:
        query = query.filter(LessonComment.status == status_filter)

    if course_id and course_id != 'all':
        try:
            query = query.filter(Course.id == int(course_id))
        except ValueError:
            pass

    if search:
        like_term = f'%{search}%'
        query = query.filter(
            or_(
                LessonComment.content.ilike(like_term),
                LessonComment.admin_reply.ilike(like_term),
                Student.name.ilike(like_term),
                Student.email.ilike(like_term),
                Lesson.title.ilike(like_term),
                Course.name.ilike(like_term),
            )
        )

    if sort == 'oldest':
        query = query.order_by(LessonComment.created_at.asc())
    else:
        query = query.order_by(LessonComment.created_at.desc())

    total = query.count()
    total_pages = max(1, (total + per_page - 1) // per_page)
    rows = query.offset((page - 1) * per_page).limit(per_page).all()

    # Global stats grouped by status
    status_counts = dict(
        db.session.query(LessonComment.status, func.count(LessonComment.id))
        .group_by(LessonComment.status)
        .all()
    )
    pending_count = status_counts.get('pending', 0)
    approved_count = status_counts.get('approved', 0)
    rejected_count = status_counts.get('rejected', 0)

    courses = [
        {'id': c.id, 'name': c.name}
        for c in Course.query.order_by(Course.order.asc(), Course.name.asc()).all()
    ]

    return jsonify({
        'enabled': bool(enabled),
        'items': [
            _serialize_admin_comment(comment, student, lesson, module, course)
            for comment, student, lesson, module, course in rows
        ],
        'total': total,
        'page': page,
        'perPage': per_page,
        'totalPages': total_pages,
        'stats': {
            'total': pending_count + approved_count + rejected_count,
            'pending': pending_count,
            'approved': approved_count,
            'rejected': rejected_count,
        },
        'courses': courses,
    })


@comments_bp.route('/<int:comment_id>/status', methods=['PATCH'])
@admin_required
def update_comment_status(comment_id):
    comment = LessonComment.query.get_or_404(comment_id)
    data = request.get_json() or {}
    new_status = data.get('status')

    if new_status not in VALID_STATUSES:
        return jsonify({'error': 'Status inválido'}), 400

    comment.status = new_status
    comment.reviewed_by = session['user_id']
    comment.reviewed_at = datetime.utcnow()
    db.session.commit()

    return jsonify({
        'success': True,
        'id': comment.id,
        'status': comment.status,
    })


@comments_bp.route('/<int:comment_id>/reply', methods=['PUT'])
@admin_required
def update_comment_reply(comment_id):
    comment = LessonComment.query.get_or_404(comment_id)
    data = request.get_json() or {}
    reply_text = (data.get('reply') or '').strip()
    approve = bool(data.get('approve', False))

    if len(reply_text) > 2000:
        return jsonify({'error': 'A resposta deve ter no máximo 2000 caracteres'}), 400

    if reply_text:
        comment.admin_reply = reply_text
        comment.replied_by = session['user_id']
        comment.replied_at = datetime.utcnow()
        if approve and comment.status != 'approved':
            comment.status = 'approved'
            comment.reviewed_by = session['user_id']
            comment.reviewed_at = datetime.utcnow()
    else:
        comment.admin_reply = None
        comment.replied_by = None
        comment.replied_at = None

    db.session.commit()

    return jsonify({
        'success': True,
        'id': comment.id,
        'status': comment.status,
        'adminReply': comment.admin_reply,
        'repliedAt': comment.replied_at.isoformat() if comment.replied_at else None,
        'repliedBy': (
            {
                'id': comment.replier.id,
                'name': comment.replier.name or comment.replier.platform_name or 'Equipe',
            }
            if comment.replier
            else None
        ),
    })


@comments_bp.route('/<int:comment_id>', methods=['DELETE'])
@admin_required
def delete_comment(comment_id):
    comment = LessonComment.query.get_or_404(comment_id)
    db.session.delete(comment)
    db.session.commit()
    return jsonify({'success': True})
