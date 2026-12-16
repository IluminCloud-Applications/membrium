from flask import Blueprint, jsonify, request, session, url_for
from functools import wraps
from datetime import datetime
from db.database import db
from db.utils import ensure_upload_directory
from models import (
    Admin, Course, Module, Lesson, Document,
    Showcase, ShowcaseAnalytics, FAQ, LessonTranscript,
    student_courses
)
import os
from cache import invalidate_course
from services.media_helpers import remove_media_and_poster

crud_courses_bp = Blueprint('courses_crud', __name__)


def admin_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if 'user_id' not in session or session.get('user_type') != 'admin':
            return jsonify({'error': 'Unauthorized'}), 401
        if not Admin.query.get(session['user_id']):
            return jsonify({'error': 'Unauthorized'}), 401
        return f(*args, **kwargs)
    return decorated_function


@crud_courses_bp.route('', methods=['POST'])
@admin_required
def create_course():
    """Create a new course."""
    name = request.form.get('name', '').strip()
    description = request.form.get('description', '').strip() or None
    category = request.form.get('category', 'principal')
    image = request.files.get('image')

    checkout_url = request.form.get('checkout_url', '').strip() or None

    if not name:
        return jsonify({'success': False, 'message': 'Nome é obrigatório'}), 400

    # Enforce single principal course
    if category == 'principal':
        existing_principal = Course.query.filter_by(category='principal').first()
        if existing_principal:
            return jsonify({
                'success': False,
                'message': f'Já existe um curso principal: "{existing_principal.name}". Apenas 1 curso principal é permitido.'
            }), 400

    filename = None
    if image:
        ensure_upload_directory()
        filename = f"course_{datetime.now().strftime('%Y%m%d%H%M%S')}.jpg"
        image.save(os.path.join('static/uploads', filename))

    new_course = Course(
        name=name,
        description=description,
        category=category,
        image=filename,
        checkout_url=checkout_url
    )
    db.session.add(new_course)
    db.session.commit()
    invalidate_course(new_course.id)

    return jsonify({
        'success': True,
        'course': {
            'id': new_course.id,
            'uuid': new_course.uuid,
            'name': new_course.name,
        }
    })


@crud_courses_bp.route('/<int:course_id>', methods=['PUT'])
@admin_required
def update_course(course_id):
    """Update an existing course."""
    try:
        course = Course.query.get_or_404(course_id)
        course.name = request.form.get('name', course.name)
        if 'description' in request.form:
            course.description = request.form.get('description', '').strip() or None
        if 'checkout_url' in request.form:
            course.checkout_url = request.form.get('checkout_url', '').strip() or None

        new_category = request.form.get('category', course.category)
        # Enforce single principal course (allow keeping own category)
        if new_category == 'principal' and course.category != 'principal':
            existing_principal = Course.query.filter_by(category='principal').first()
            if existing_principal:
                return jsonify({
                    'success': False,
                    'message': f'Já existe um curso principal: "{existing_principal.name}". Apenas 1 curso principal é permitido.'
                }), 400
        course.category = new_category

        # Handle is_published
        is_published = request.form.get('is_published')
        if is_published is not None:
            course.is_published = is_published.lower() in ('true', '1')

        # Handle image
        image = request.files.get('image')
        if image:
            ensure_upload_directory()
            filename = f"course_{datetime.now().strftime('%Y%m%d%H%M%S')}.jpg"
            image.save(os.path.join('static/uploads', filename))

            # Remove old image if exists
            if course.image:
                old_path = os.path.join('static/uploads', course.image)
                if os.path.exists(old_path):
                    os.remove(old_path)

            course.image = filename

        # Handle image removal
        if request.form.get('image_removed') == 'true' and not image:
            if course.image:
                old_path = os.path.join('static/uploads', course.image)
                if os.path.exists(old_path):
                    os.remove(old_path)
                course.image = None

        db.session.commit()
        invalidate_course(course_id)
        return jsonify({'success': True})

    except Exception as e:
        print(f"Erro ao atualizar curso: {e}")
        db.session.rollback()
        return jsonify({'success': False, 'message': 'Erro ao atualizar curso'}), 500


@crud_courses_bp.route('/<int:course_id>', methods=['DELETE'])
@admin_required
def delete_course(course_id):
    """Delete a course and all its related data."""
    try:
        course = Course.query.get_or_404(course_id)

        # 2. Delete modules with all nested data
        modules = Module.query.filter_by(course_id=course_id).all()
        for module in modules:
            lessons = Lesson.query.filter_by(module_id=module.id).all()
            for lesson in lessons:
                # Delete FAQs
                for faq in FAQ.query.filter_by(lesson_id=lesson.id).all():
                    db.session.delete(faq)

                # Delete transcripts
                transcript = LessonTranscript.query.filter_by(lesson_id=lesson.id).first()
                if transcript:
                    db.session.delete(transcript)

                # Delete documents
                for doc in lesson.documents[:]:
                    try:
                        file_path = os.path.join('static/uploads', doc.filename)
                        if os.path.exists(file_path):
                            os.remove(file_path)
                    except Exception:
                        pass
                    db.session.delete(doc)

                db.session.delete(lesson)

            # Remove module image/video and paired poster
            if module.image:
                remove_media_and_poster(module.image, 'static/uploads')

            db.session.delete(module)

        # 3. Remove course image and covers (including paired video posters)
        for media_file in (course.image, course.cover_desktop, course.cover_mobile):
            if media_file:
                remove_media_and_poster(media_file, 'static/uploads')

        # 4. Remove from student associations
        db.session.execute(
            student_courses.delete().where(
                student_courses.c.course_id == course_id
            )
        )

        # 5. Delete the course
        db.session.delete(course)
        db.session.commit()
        invalidate_course(course_id)

        return jsonify({'success': True, 'message': 'Curso excluído com sucesso'})

    except Exception as e:
        print(f"Erro ao deletar curso: {e}")
        db.session.rollback()
        return jsonify({'success': False, 'message': 'Erro ao deletar curso'}), 500


@crud_courses_bp.route('/reorder', methods=['POST'])
@admin_required
def reorder_courses():
    """Update the sort order of courses."""
    try:
        data = request.get_json()
        if not data or 'ids' not in data:
            return jsonify({'success': False, 'message': 'IDs não informados'}), 400
        
        ids = data['ids']
        for index, course_id in enumerate(ids):
            course = Course.query.get(course_id)
            if course:
                course.order = index + 1
        
        db.session.commit()
        
        # Invalidate member courses list cache
        from cache import cache_delete
        cache_delete('courses:published')
        
        return jsonify({'success': True, 'message': 'Ordenação atualizada com sucesso'})
    except Exception as e:
        print(f"Erro ao reordenar cursos: {e}")
        db.session.rollback()
        return jsonify({'success': False, 'message': 'Erro ao reordenar cursos'}), 500

