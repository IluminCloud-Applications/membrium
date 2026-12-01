"""Member lesson comments API — shadow moderation (pending visible only to author)."""
from flask import Blueprint, request, jsonify
from sqlalchemy import or_, and_
from db.database import db
from db.integration_helpers import get_integration
from models import Lesson, LessonComment, Student, StudentActivityLog
from .auth_helpers import student_required, member_or_preview

member_comments_bp = Blueprint('member_comments', __name__)

MAX_COMMENT_LENGTH = 2000


def _serialize_member_comment(comment: LessonComment, student_name: str, current_student_id: int | None):
    reply_data = None
    if comment.admin_reply:
        replier_name = 'Equipe'
        if comment.replier and comment.replier.platform_name:
            replier_name = comment.replier.platform_name
        reply_data = {
            'content': comment.admin_reply,
            'authorName': replier_name,
            'repliedAt': comment.replied_at.isoformat() if comment.replied_at else None,
        }

    return {
        'id': comment.id,
        'lessonId': comment.lesson_id,
        'studentName': student_name or 'Aluno',
        'isOwn': current_student_id is not None and comment.student_id == current_student_id,
        'content': comment.content,
        'createdAt': comment.created_at.isoformat() if comment.created_at else None,
        'reply': reply_data,
    }


@member_comments_bp.route('/lessons/<int:lesson_id>/comments', methods=['GET'])
@member_or_preview
def get_lesson_comments(student, lesson_id):
    """Returns approved comments + the current student's own pending comments."""
    enabled, _ = get_integration('comments')
    if not enabled:
        return jsonify({'enabled': False, 'comments': []})

    lesson = Lesson.query.get_or_404(lesson_id)
    if student is not None and lesson.module.course not in student.courses:
        return jsonify({'error': 'Sem acesso a este curso'}), 403

    query = db.session.query(LessonComment, Student.name).join(
        Student, LessonComment.student_id == Student.id
    ).filter(LessonComment.lesson_id == lesson_id)

    if student is not None:
        query = query.filter(
            or_(
                LessonComment.status == 'approved',
                and_(
                    LessonComment.student_id == student.id,
                    LessonComment.status == 'pending',
                ),
            )
        )
    else:
        query = query.filter(LessonComment.status == 'approved')

    rows = query.order_by(LessonComment.created_at.desc()).all()
    current_student_id = student.id if student is not None else None

    return jsonify({
        'enabled': True,
        'comments': [
            _serialize_member_comment(comment, student_name, current_student_id)
            for comment, student_name in rows
        ],
    })


@member_comments_bp.route('/lessons/<int:lesson_id>/comments', methods=['POST'])
@student_required
def create_lesson_comment(student, lesson_id):
    """Creates a new lesson comment with status='pending' (visible to author immediately)."""
    enabled, _ = get_integration('comments')
    if not enabled:
        return jsonify({'error': 'Comentários desativados'}), 403

    lesson = Lesson.query.get_or_404(lesson_id)
    if lesson.module.course not in student.courses:
        return jsonify({'error': 'Sem acesso a este curso'}), 403

    data = request.get_json() or {}
    content = (data.get('content') or '').strip()

    if not content:
        return jsonify({'error': 'O comentário não pode estar vazio'}), 400
    if len(content) > MAX_COMMENT_LENGTH:
        return jsonify({'error': f'O comentário deve ter no máximo {MAX_COMMENT_LENGTH} caracteres'}), 400

    comment = LessonComment(
        lesson_id=lesson.id,
        student_id=student.id,
        content=content,
        status='pending',
    )
    db.session.add(comment)
    db.session.commit()

    StudentActivityLog.log(
        student_id=student.id,
        action='comment_lesson',
        description=f"Comentou na aula '{lesson.title}'",
        module_name=lesson.module.name if lesson.module else None,
        item_name=lesson.title,
        details={
            'lesson_id': lesson.id,
            'module_id': lesson.module_id,
            'course_id': lesson.module.course_id if lesson.module else None,
            'comment_id': comment.id,
        },
        debounce_seconds=0,
    )

    return jsonify(_serialize_member_comment(comment, student.name, student.id)), 201


@member_comments_bp.route('/comments/<int:comment_id>', methods=['DELETE'])
@student_required
def delete_own_comment(student, comment_id):
    """Allows a student to delete their own comment."""
    comment = LessonComment.query.get_or_404(comment_id)
    if comment.student_id != student.id:
        return jsonify({'error': 'Sem permissão para excluir este comentário'}), 403

    db.session.delete(comment)
    db.session.commit()
    return jsonify({'success': True})
