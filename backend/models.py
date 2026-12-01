from uuid import uuid4
from werkzeug.security import generate_password_hash, check_password_hash
from datetime import datetime
from db.database import db

# Tabelas de associação
student_courses = db.Table('student_courses',
    db.Column('student_id', db.Integer, db.ForeignKey('student.id'), primary_key=True),
    db.Column('course_id', db.Integer, db.ForeignKey('course.id'), primary_key=True)
)

student_lessons = db.Table('student_lessons',
    db.Column('student_id', db.Integer, db.ForeignKey('student.id'), primary_key=True),
    db.Column('lesson_id', db.Integer, db.ForeignKey('lesson.id'), primary_key=True)
)

from models_combo import CourseCombo, combo_courses




class Admin(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=True)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password = db.Column(db.String(255), nullable=False)
    platform_name = db.Column(db.String(120), nullable=False)
    is_installed = db.Column(db.Boolean, default=False)
    role = db.Column(db.String(20), nullable=False, default='admin')  # 'admin' or 'support'
    api_key = db.Column(db.String(255), unique=True, nullable=True, index=True)

    def set_password(self, password):
        self.password = generate_password_hash(password)

    def check_password(self, password):
        return check_password_hash(self.password, password)

class Course(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    uuid = db.Column(db.String(36), unique=True, nullable=False, default=lambda: str(uuid4()))
    name = db.Column(db.String(120), nullable=False)
    description = db.Column(db.Text)
    image = db.Column(db.String(255))
    category = db.Column(db.String(20), default='principal')  # 'principal', 'order_bump', 'upsell', 'bonus'
    is_published = db.Column(db.Boolean, default=True)
    module_format = db.Column(db.String(20), default='standard')  # 'standard' or 'netflix'
    cover_desktop = db.Column(db.String(255))  # filename for desktop cover
    cover_mobile = db.Column(db.String(255))   # filename for mobile cover
    checkout_url = db.Column(db.String(500), nullable=True) # URL de compra opcional
    order = db.Column(db.Integer, default=0, nullable=False)

    menu_items = db.Column(db.JSON, default=list)  # [{name, url, icon, order}]
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    modules = db.relationship('Module', backref='course', lazy=True, cascade="all, delete-orphan", order_by='Module.order')

class Module(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    image = db.Column(db.String(255))
    order = db.Column(db.Integer)
    unlock_after_days = db.Column(db.Integer, default=0)  # 0 = immediate, 1+ = days after enrollment
    course_id = db.Column(db.Integer, db.ForeignKey('course.id'), nullable=False)
    lessons = db.relationship('Lesson', backref='module', lazy=True, cascade="all, delete-orphan", order_by='Lesson.order')

class Lesson(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text, nullable=True)
    video_url = db.Column(db.Text, nullable=True)
    video_type = db.Column(db.String(50), default='youtube')  # 'youtube', 'vturb', 'cloudflare', ou 'custom'
    thumbnail_url = db.Column(db.Text, nullable=True)  # Pre-generated thumbnail: YouTube img URL or /static/uploads/... for R2
    order = db.Column(db.Integer, nullable=False)
    has_button = db.Column(db.Boolean, default=False)
    button_text = db.Column(db.String(100))
    button_link = db.Column(db.String(500))
    button_delay = db.Column(db.Integer)
    module_id = db.Column(db.Integer, db.ForeignKey('module.id'), nullable=False)
    status = db.Column(db.String(20), nullable=False, default='draft')  # 'draft' | 'published'
    documents = db.relationship('Document', backref='lesson', lazy=True)
    
    def format_video_url(self):
        """Returns the video URL as stored — each type is already in its final form."""
        return self.video_url

class Document(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    filename = db.Column(db.String(255), nullable=False)
    lesson_id = db.Column(db.Integer, db.ForeignKey('lesson.id'), nullable=False)

class Student(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password = db.Column(db.String(255), nullable=False)
    name = db.Column(db.String(120), nullable=False)
    phone = db.Column(db.String(20), nullable=True)
    extra_data = db.Column(db.JSON, default=dict)  # Dados extras da plataforma de pagamento
    uuid = db.Column(db.String(36), unique=True, nullable=False, default=lambda: str(uuid4()))
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    courses = db.relationship('Course', secondary=student_courses, backref=db.backref('students', lazy='dynamic'))
    completed_lessons = db.relationship('Lesson', secondary=student_lessons, backref=db.backref('completed_by', lazy='dynamic'))

    def set_password(self, password):
        self.password = generate_password_hash(password)

    def check_password(self, password):
        return check_password_hash(self.password, password)

    def record_access(self, force=False, min_interval_seconds=300):
        """Records student's last access timestamp in extra_data['last_access_at']."""
        from sqlalchemy.orm.attributes import flag_modified

        now = datetime.utcnow()
        extra = dict(self.extra_data or {})
        last_str = extra.get('last_access_at')

        if not force and last_str:
            try:
                last_dt = datetime.fromisoformat(last_str)
                if (now - last_dt).total_seconds() < min_interval_seconds:
                    return
            except Exception:
                pass

        extra['last_access_at'] = now.isoformat()
        self.extra_data = extra
        flag_modified(self, 'extra_data')
        try:
            db.session.commit()
        except Exception:
            db.session.rollback()

class EmailBlacklist(db.Model):
    """Emails que fizeram unsubscribe e não devem receber notificações."""
    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(120), unique=True, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)


class StudentEmailAccessTracker(db.Model):
    """Rastreamento de abertura do e-mail de acesso e reenvios automáticos em caso de não abertura."""
    __tablename__ = 'student_email_access_tracker'

    id = db.Column(db.Integer, primary_key=True)
    student_id = db.Column(db.Integer, db.ForeignKey('student.id', ondelete='CASCADE'), nullable=True)
    email = db.Column(db.String(120), nullable=False, index=True)
    tracking_token = db.Column(db.String(64), unique=True, index=True, nullable=False)

    stage = db.Column(db.Integer, default=1, nullable=False)  # 1: 1º envio, 2: reenvio 30m, 3: aviso spam 60m
    status = db.Column(db.String(20), default='pending', nullable=False)  # 'pending', 'opened', 'fallback_sent', 'superseded'

    first_sent_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    last_sent_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    next_check_at = db.Column(db.DateTime, nullable=True, index=True)
    opened_at = db.Column(db.DateTime, nullable=True)

    base_url = db.Column(db.String(255), nullable=True)
    student_data = db.Column(db.JSON, default=dict)

    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    student = db.relationship('Student', backref=db.backref('email_trackers', lazy=True, cascade="all, delete-orphan"))




class IntegrationConfig(db.Model):
    """Configurações flexíveis por integração — uma linha por provider.
    
    Providers: 'support', 'brevo', 'evolution', 'youtube', 'gemini', 'openai', 'chatbot', 'cloudflare_r2', 'assemblyai'
    
    Cada provider armazena seus dados específicos no campo JSONB `config`.
    O campo `enabled` é separado para facilitar queries de integrações ativas.
    """
    id = db.Column(db.Integer, primary_key=True)
    provider = db.Column(db.String(50), unique=True, nullable=False)
    enabled = db.Column(db.Boolean, default=False)
    config = db.Column(db.JSON, default=dict)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class Customization(db.Model):
    """Platform customization — JSONB columns per area for flexibility."""
    id = db.Column(db.Integer, primary_key=True)
    login_page = db.Column(db.JSON, nullable=True, default=dict)   # Login page customization
    member_area = db.Column(db.JSON, nullable=True, default=dict)  # Future: member area customization


class Promotion(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(120), nullable=False)
    description = db.Column(db.Text, nullable=False)
    media_type = db.Column(db.String(10), nullable=False)  # 'image' or 'video'
    media_url = db.Column(db.Text, nullable=False)  # Image filename, video URL, or embed code
    video_source = db.Column(db.String(20), nullable=True)  # 'youtube', 'vimeo', 'custom' (VTurb, Panda, etc.)
    start_date = db.Column(db.DateTime, nullable=False)
    end_date = db.Column(db.DateTime, nullable=False)
    button_delay = db.Column(db.Integer, default=0)
    has_cta = db.Column(db.Boolean, default=False)
    cta_text = db.Column(db.String(120))
    cta_url = db.Column(db.String(255))
    is_active = db.Column(db.Boolean, default=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    hide_video_controls = db.Column(db.Boolean, default=True)

    @property
    def status(self):
        now = datetime.utcnow()
        if not self.is_active:
            return 'inactive'
        elif now < self.start_date:
            return 'upcoming'
        elif now > self.end_date:
            return 'expired'
        else:
            return 'active'

class PromotionAnalytics(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    promotion_id = db.Column(db.Integer, db.ForeignKey('promotion.id'), nullable=False)
    date = db.Column(db.Date, nullable=False)
    views = db.Column(db.Integer, default=0)
    clicks = db.Column(db.Integer, default=0)
    __table_args__ = (db.UniqueConstraint('promotion_id', 'date', name='uix_promotion_date'),)
    promotion = db.relationship('Promotion', backref='analytics', lazy=True)

class Event(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(120), nullable=False)
    description = db.Column(db.Text, nullable=False)
    media_type = db.Column(db.String(10), nullable=False)  # 'image' or 'html'
    media_url = db.Column(db.Text, nullable=True)  # Image filename if image
    html_content = db.Column(db.Text, nullable=True) # HTML content if html
    call_link = db.Column(db.String(500), nullable=True) # Zoom/Meet link
    event_date = db.Column(db.DateTime, nullable=False)
    send_email = db.Column(db.Boolean, default=False)
    send_whatsapp = db.Column(db.Boolean, default=False)
    is_active = db.Column(db.Boolean, default=True)
    sent_reminder = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    @property
    def status(self):
        now = datetime.utcnow()
        if not self.is_active:
            return 'inactive'
        elif now > self.event_date:
            return 'expired'
        else:
            return 'upcoming'

class EventAnalytics(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    event_id = db.Column(db.Integer, db.ForeignKey('event.id'), nullable=False)
    date = db.Column(db.Date, nullable=False)
    views = db.Column(db.Integer, default=0)
    clicks = db.Column(db.Integer, default=0)
    __table_args__ = (db.UniqueConstraint('event_id', 'date', name='uix_event_date'),)
    event = db.relationship('Event', backref='analytics', lazy=True)

class Showcase(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    description = db.Column(db.Text)
    image = db.Column(db.String(255))
    url = db.Column(db.String(500), nullable=False)
    status = db.Column(db.String(20), default='inactive')
    priority = db.Column(db.Integer, default=5)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class ShowcaseAnalytics(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    showcase_id = db.Column(db.Integer, db.ForeignKey('showcase.id'), nullable=False)
    date = db.Column(db.Date, nullable=False)  # Nova coluna para a data (ex: 2025-01-30)
    views = db.Column(db.Integer, default=0)
    conversions = db.Column(db.Integer, default=0)
    __table_args__ = (db.UniqueConstraint('showcase_id', 'date', name='uix_showcase_date'),)
    showcase = db.relationship('Showcase', backref='analytics', lazy=True)

class FAQ(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    lesson_id = db.Column(db.Integer, db.ForeignKey('lesson.id'), nullable=False)
    question = db.Column(db.String(255), nullable=False)
    answer = db.Column(db.Text, nullable=False)
    order = db.Column(db.Integer, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class LessonTranscript(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    lesson_id = db.Column(db.Integer, db.ForeignKey('lesson.id'), nullable=False, unique=True)
    
    # Cache hierarchical data for faster searches
    lesson_title = db.Column(db.String(120), nullable=False)
    module_id = db.Column(db.Integer, nullable=False)
    module_name = db.Column(db.String(120), nullable=False)
    course_id = db.Column(db.Integer, nullable=False)
    course_name = db.Column(db.String(120), nullable=False)
    video_url = db.Column((db.Text), nullable=True)  # Store the video URL for comparison
    
    # Transcript content
    transcript_text = db.Column(db.Text, nullable=False)
    
    # Metadata
    transcription_provider = db.Column(db.String(50), nullable=True)  # e.g., 'openai', 'groq', etc.
    transcription_model = db.Column(db.String(100), nullable=True)    # Model used for transcription
    language = db.Column(db.String(10), default='pt-BR')  # ISO language code
    duration_seconds = db.Column(db.Integer, nullable=True)  # Video/audio duration
    word_count = db.Column(db.Integer, nullable=True)
    
    # For search optimization
    transcript_vector = db.Column(db.Text, nullable=True)  # Optional: For vector embedding storage
    searchable_keywords = db.Column(db.Text, nullable=True)  # Optional: Extracted keywords
    
    # Timestamps
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    def __repr__(self):
        return f"<LessonTranscript: {self.lesson_title}>"


class StudentActivityLog(db.Model):
    """Logs de atividades e acessos dos alunos (login, aulas, cursos, progresso)."""
    __tablename__ = 'student_activity_log'

    id = db.Column(db.Integer, primary_key=True)
    student_id = db.Column(db.Integer, db.ForeignKey('student.id', ondelete='CASCADE'), nullable=False, index=True)
    action = db.Column(db.String(50), nullable=False, index=True)
    description = db.Column(db.String(255), nullable=False)
    module_name = db.Column(db.String(150), nullable=True)
    item_name = db.Column(db.String(150), nullable=True)
    ip_address = db.Column(db.String(45), nullable=True)
    user_agent = db.Column(db.String(255), nullable=True)
    details = db.Column(db.JSON, default=dict)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False, index=True)

    student = db.relationship('Student', backref=db.backref('activity_logs', lazy=True, cascade="all, delete-orphan"))

    @classmethod
    def log(
        cls,
        student_id: int,
        action: str,
        description: str,
        module_name: str | None = None,
        item_name: str | None = None,
        details: dict | None = None,
        debounce_seconds: int = 120,
    ):
        """Registra uma atividade para o aluno com proteção contra flood/repetições seguidas."""
        from flask import request
        from datetime import datetime, timedelta

        try:
            now = datetime.utcnow()

            # Debounce: evita duplicar a mesma ação repetida em curto intervalo (ex: F5, cliques múltiplos)
            if debounce_seconds > 0:
                cutoff = now - timedelta(seconds=debounce_seconds)
                recent = cls.query.filter(
                    cls.student_id == student_id,
                    cls.action == action,
                    cls.item_name == item_name,
                    cls.created_at >= cutoff
                ).first()
                if recent:
                    return recent

            # Extração de IP
            ip = None
            ua_str = None
            try:
                if request:
                    xfwd = request.headers.get('X-Forwarded-For')
                    if xfwd:
                        ip = xfwd.split(',')[0].strip()
                    else:
                        ip = request.remote_addr

                    ua_raw = request.headers.get('User-Agent', '')[:255]
                    ua_lower = ua_raw.lower()
                    dev = "Computador"
                    if "iphone" in ua_lower or "android" in ua_lower and "mobile" in ua_lower:
                        dev = "Celular"
                    elif "ipad" in ua_lower or "tablet" in ua_lower:
                        dev = "Tablet"

                    browser = "Navegador"
                    if "chrome" in ua_lower and "edg" not in ua_lower:
                        browser = "Chrome"
                    elif "safari" in ua_lower and "chrome" not in ua_lower:
                        browser = "Safari"
                    elif "firefox" in ua_lower:
                        browser = "Firefox"
                    elif "edg" in ua_lower:
                        browser = "Edge"

                    ua_str = f"{browser} ({dev})"
            except Exception:
                pass

            log_entry = cls(
                student_id=student_id,
                action=action,
                description=description,
                module_name=module_name,
                item_name=item_name,
                ip_address=ip,
                user_agent=ua_str,
                details=details or {},
                created_at=now,
            )
            db.session.add(log_entry)
            db.session.commit()
            return log_entry
        except Exception:
            try:
                db.session.rollback()
            except Exception:
                pass
            return None


class LessonComment(db.Model):
    """Comentários dos alunos nas aulas com fluxo de moderação (revisão)."""
    __tablename__ = 'lesson_comment'

    id = db.Column(db.Integer, primary_key=True)
    lesson_id = db.Column(db.Integer, db.ForeignKey('lesson.id', ondelete='CASCADE'), nullable=False, index=True)
    student_id = db.Column(db.Integer, db.ForeignKey('student.id', ondelete='CASCADE'), nullable=False, index=True)
    content = db.Column(db.Text, nullable=False)
    status = db.Column(db.String(20), nullable=False, default='pending', index=True)  # 'pending', 'approved', 'rejected'
    reviewed_by = db.Column(db.Integer, db.ForeignKey('admin.id', ondelete='SET NULL'), nullable=True)
    reviewed_at = db.Column(db.DateTime, nullable=True)
    admin_reply = db.Column(db.Text, nullable=True)
    replied_by = db.Column(db.Integer, db.ForeignKey('admin.id', ondelete='SET NULL'), nullable=True)
    replied_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False, index=True)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (
        db.Index('idx_lesson_comment_lesson_status', 'lesson_id', 'status', 'created_at'),
        db.Index('idx_lesson_comment_status_created', 'status', 'created_at'),
    )

    lesson = db.relationship('Lesson', backref=db.backref('comments', lazy=True, cascade="all, delete-orphan"))
    student = db.relationship('Student', backref=db.backref('comments', lazy=True, cascade="all, delete-orphan"))
    reviewer = db.relationship('Admin', foreign_keys=[reviewed_by])
    replier = db.relationship('Admin', foreign_keys=[replied_by])


def init_db(app):
    db.init_app(app)
    with app.app_context():
        db.create_all()