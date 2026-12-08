"""Parser para webhook Cakto."""

# Eventos de concessão / ativação / manutenção de acesso
ADD_EVENTS = (
    'purchase_approved',
    'subscription_renewed',
    'subscription_resumed',
)

# Eventos de revogação / suspensão / reembolso de acesso
REMOVE_EVENTS = (
    'refund',
    'chargeback',
    'subscription_paused',
    'subscription_canceled',
)


def parse_cakto(data: dict) -> dict:
    """
    Formato Cakto:
    {
        "secret": "...",
        "event": "purchase_approved" | "subscription_renewed" | "subscription_resumed"
                 | "refund" | "chargeback" | "subscription_paused" | "subscription_canceled",
        "data": {
            "id": "...",
            "customer": { "name": "...", "email": "...", "phone": "...", "docNumber": "..." },
            "product": { "name": "..." },
            "offer": { "name": "...", "price": ... },
            "amount": ...,
            "paymentMethod": "...",
            "utm_source": "...", ...
        }
    }
    """
    if not isinstance(data, dict):
        return {'error': 'Payload inválido'}

    event = str(data.get('event') or '').strip().lower()
    if event not in ADD_EVENTS and event not in REMOVE_EVENTS:
        return {'skip': True, 'message': f'Evento {event or "desconhecido"} não processado'}

    event_data = data.get('data') if isinstance(data.get('data'), dict) else {}
    subscription = event_data.get('subscription') if isinstance(event_data.get('subscription'), dict) else {}
    customer = event_data.get('customer') if isinstance(event_data.get('customer'), dict) and event_data.get('customer') else (
        subscription.get('customer') if isinstance(subscription.get('customer'), dict) else {}
    )
    product = event_data.get('product') if isinstance(event_data.get('product'), dict) else {}
    offer = event_data.get('offer') if isinstance(event_data.get('offer'), dict) else {}

    email = str(customer.get('email') or '').strip().lower()
    full_name = str(customer.get('name') or '').strip()
    if not full_name and email:
        username = email.split('@')[0]
        full_name = username.replace('.', ' ').replace('_', ' ').replace('-', ' ').title().strip() or 'Aluno'
    name = full_name.split()[0] if full_name else ''
    phone = str(customer.get('phone') or '').strip()

    if not name or not email:
        return {'error': 'Nome e email são obrigatórios'}

    metadata = {'source': 'cakto', 'full_name': full_name}
    if customer.get('docNumber'):
        metadata['doc'] = customer.get('docNumber')

    tx_id = event_data.get('id') or event_data.get('refId')
    if tx_id:
        metadata['transaction_id'] = tx_id
    if event_data.get('paymentMethod'):
        metadata['payment_method'] = event_data.get('paymentMethod')
    if product.get('name'):
        metadata['product_name'] = product.get('name')
    if offer.get('name'):
        metadata['offer_name'] = offer.get('name')

    price = event_data.get('amount') if event_data.get('amount') is not None else offer.get('price')
    if price is not None:
        metadata['price'] = price

    utms = {
        k: v for k, v in {
            'sck': event_data.get('sck'),
            'utm_source': event_data.get('utm_source'),
            'utm_medium': event_data.get('utm_medium'),
            'utm_campaign': event_data.get('utm_campaign'),
            'utm_term': event_data.get('utm_term'),
            'utm_content': event_data.get('utm_content'),
        }.items() if v is not None and str(v).strip() != ''
    }
    if utms:
        metadata['utms'] = utms

    return {
        'name': name,
        'email': email,
        'add': event in ADD_EVENTS,
        'phone': phone,
        'metadata': metadata,
    }
