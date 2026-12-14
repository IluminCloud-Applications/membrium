"""
Rotas de webhook — ponto de entrada para todas as plataformas.
Registra as URLs e despacha para o processador correto.
"""
from flask import Blueprint, request, jsonify
from models import db, Course, CourseCombo
from .platforms.manual import parse_manual
from .platforms.payt import parse_payt
from .platforms.cartpanda import parse_cartpanda
from .platforms.kiwify import parse_kiwify
from .platforms.hotmart import parse_hotmart
from .platforms.monetizze import parse_monetizze
from .platforms.perfectpay import parse_perfectpay
from .platforms.kirvano import parse_kirvano
from .platforms.lastlink import parse_lastlink
from .platforms.activecampaign import parse_activecampaign
from .platforms.hubla import parse_hubla
from .platforms.cakto import parse_cakto
from .core import process_student
from .combo import process_combo_student
import logging

logger = logging.getLogger(__name__)

webhook_bp = Blueprint('webhook', __name__)

# Mapa de plataformas → funções de parsing
PLATFORM_PARSERS = {
    'manual': parse_manual,
    'payt': parse_payt,
    'cartpanda': parse_cartpanda,
    'kiwify': parse_kiwify,
    'hotmart': parse_hotmart,
    'monetizze': parse_monetizze,
    'perfectpay': parse_perfectpay,
    'kirvano': parse_kirvano,
    'lastlink': parse_lastlink,
    'hubla': parse_hubla,
    'cakto': parse_cakto,
}

# Lista de plataformas suportadas (para o frontend)
SUPPORTED_PLATFORMS = [
    {'id': 'hotmart', 'name': 'Hotmart', 'logo': '/platforms/hotmart.png'},
    {'id': 'kiwify', 'name': 'Kiwify', 'logo': '/platforms/kiwify.png'},
    {'id': 'payt', 'name': 'Payt', 'logo': '/platforms/payt.png'},
    {'id': 'monetizze', 'name': 'Monetizze', 'logo': '/platforms/monetizze.png'},
    {'id': 'perfectpay', 'name': 'PerfectPay', 'logo': '/platforms/perfectpay.png'},
    {'id': 'kirvano', 'name': 'Kirvano', 'logo': '/platforms/kirvano.png'},
    {'id': 'lastlink', 'name': 'LastLink', 'logo': '/platforms/lastlink.png'},
    {'id': 'cartpanda', 'name': 'CartPanda', 'logo': '/platforms/cartpanda.svg'},
    {'id': 'activecampaign', 'name': 'ActiveCampaign', 'logo': '/platforms/active.png'},
    {'id': 'hubla', 'name': 'Hubla', 'logo': '/platforms/hubla.png'},
    {'id': 'cakto', 'name': 'Cakto', 'logo': '/platforms/cakto.webp'},
    {'id': 'manual', 'name': 'API (n8n)', 'logo': '/platforms/n8n.webp'},
]


@webhook_bp.route('/api/webhook/platforms', methods=['GET'])
def list_platforms():
    """Retorna a lista de plataformas suportadas e a base URL para webhook."""
    # Detecta base URL (funciona em dev e produção com reverse proxy)
    if request.headers.get('X-Forwarded-Proto') and request.headers.get('X-Forwarded-Host'):
        base_url = f"{request.headers.get('X-Forwarded-Proto')}://{request.headers.get('X-Forwarded-Host')}"
    else:
        base_url = request.url_root.rstrip('/')

    return jsonify({
        'platforms': SUPPORTED_PLATFORMS,
        'base_url': base_url,
    }), 200


def _is_require_principal_enabled() -> bool:
    """Verifica se a query string exige que o aluno já possua um curso principal."""
    val = (
        request.args.get('require_principal')
        or request.args.get('principal')
        or ''
    ).strip().lower()
    return val in ('1', 'true', 'yes', 'sim')


@webhook_bp.route('/webhook/<platform>/<uuid>', methods=['POST'])
def receive_webhook(platform, uuid):
    """Rota principal de webhook — recebe dados de qualquer plataforma para curso ou combo."""
    course = Course.query.filter_by(uuid=uuid).first()
    combo = None
    if not course:
        combo = CourseCombo.query.filter_by(uuid=uuid).first()

    if not course and not combo:
        return jsonify({'error': 'Curso ou Combo não encontrado'}), 404

    # ActiveCampaign tem tratamento especial (form data + query param)
    if platform == 'activecampaign':
        return _handle_activecampaign(course, combo=combo)

    # Verifica se a plataforma é suportada
    parser = PLATFORM_PARSERS.get(platform)
    if not parser:
        return jsonify({'error': 'Plataforma não suportada'}), 400

    data = request.get_json(force=True, silent=True)
    if not isinstance(data, dict) or not data:
        return jsonify({'error': 'Dados da requisição não encontrados'}), 400

    try:
        target_name = course.name if course else (combo.name if combo else 'N/A')
        event_name = data.get('Event') or data.get('event') or data.get('order_status') or data.get('type') or 'N/A'
        logger.info(f"[Webhook {platform.upper()}] Recebido para '{target_name}' (uuid={uuid}), evento={event_name}")

        # Parseia os dados (cada plataforma normaliza para o formato padrão)
        result = parser(data)

        if result.get('error'):
            logger.warning(f"[Webhook {platform.upper()}] Erro no parsing: {result['error']}")
            return jsonify({'error': result['error']}), 400

        if result.get('skip'):
            logger.info(f"[Webhook {platform.upper()}] Evento ignorado: {result.get('message')}")
            return jsonify({'message': result.get('message', 'Evento não processado')}), 200

        if combo:
            return process_combo_student(
                nome=result['name'],
                email=result['email'],
                combo=combo,
                add=result['add'],
                phone=result.get('phone'),
                extra_data=result.get('metadata'),
            )

        return process_student(
            nome=result['name'],
            email=result['email'],
            course_id=course.id,
            add=result['add'],
            phone=result.get('phone'),
            extra_data=result.get('metadata'),
            require_principal=_is_require_principal_enabled(),
        )
    except Exception as e:
        db.session.rollback()
        logger.exception(f"[Webhook {platform.upper()}] Erro interno ao processar webhook (uuid={uuid}): {e}")
        return jsonify({'error': 'Erro interno ao processar webhook'}), 500


def _handle_activecampaign(course, combo=None):
    """Tratamento especial para ActiveCampaign (envia via form data)."""
    status = request.args.get('status')
    if not status:
        return jsonify({'error': 'O parâmetro status é obrigatório'}), 400

    data = request.form.to_dict()
    if not data:
        data = request.get_json(force=True, silent=True)
    if not data:
        return jsonify({'error': 'Dados da requisição não encontrados'}), 400

    result = parse_activecampaign(data, status)

    if result.get('error'):
        return jsonify({'error': result['error']}), 400

    if result.get('skip'):
        return jsonify({'message': result.get('message', 'Evento não processado')}), 200

    if combo:
        return process_combo_student(
            nome=result['name'],
            email=result['email'],
            combo=combo,
            add=result['add'],
            phone=result.get('phone'),
            extra_data=result.get('metadata'),
        )

    return process_student(
        nome=result['name'],
        email=result['email'],
        course_id=course.id,
        add=result['add'],
        phone=result.get('phone'),
        extra_data=result.get('metadata'),
        require_principal=_is_require_principal_enabled(),
    )
