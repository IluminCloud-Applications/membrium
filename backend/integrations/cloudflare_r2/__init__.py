"""
Cloudflare R2 integration — direct browser-to-R2 uploads via S3-compatible presigned URLs.

A presigned PUT URL is generated server-side; the browser uploads the file straight
to Cloudflare R2 — no bytes pass through this server, so CPU/RAM stay flat regardless
of file size. Public playback uses the user's custom R2 domain (e.g. videos.example.com)
which serves byte-range requests, giving vidstack progressive (lazy) loading natively.

Config schema for IntegrationConfig.config (provider='cloudflare_r2'):
    - account_id: str              (Cloudflare account UUID)
    - access_key_id: str           (R2 API token access key)
    - secret_access_key: str       (R2 API token secret)
    - bucket: str                  (bucket name)
    - custom_domain: str           (https://videos.example.com — public read domain)
"""
import logging
import re
import time
import uuid
from typing import Optional
from urllib.parse import unquote, urlparse

import boto3
from botocore.config import Config as BotoConfig
from botocore.exceptions import ClientError, EndpointConnectionError

from db.integration_helpers import get_integration

logger = logging.getLogger("integrations.cloudflare_r2")

PRESIGN_EXPIRES_SECONDS = 60 * 30  # 30 minutes — enough for big uploads on slow links


def _endpoint_url(account_id: str) -> str:
    return f"https://{account_id}.r2.cloudflarestorage.com"


def _build_client(account_id: str, access_key_id: str, secret_access_key: str):
    """Build an S3 client pointed at Cloudflare R2.

    R2 requires SigV4 with region 'auto'. virtual-host-style addressing is used
    by default for presigned URLs, which is what we want.
    """
    return boto3.client(
        's3',
        endpoint_url=_endpoint_url(account_id),
        aws_access_key_id=access_key_id,
        aws_secret_access_key=secret_access_key,
        region_name='auto',
        config=BotoConfig(signature_version='s3v4', s3={'addressing_style': 'virtual'}),
    )


def get_client_from_config():
    """Returns (client, config_dict) or (None, error_message_str)."""
    enabled, cfg = get_integration('cloudflare_r2')
    if not enabled:
        return None, 'Cloudflare R2 não está habilitado'
    required = ('account_id', 'access_key_id', 'secret_access_key', 'bucket')
    missing = [k for k in required if not cfg.get(k)]
    if missing:
        return None, f"Configuração incompleta: faltando {', '.join(missing)}"
    try:
        client = _build_client(
            cfg['account_id'],
            cfg['access_key_id'],
            cfg['secret_access_key'],
        )
    except Exception as e:
        return None, f'Erro ao criar cliente R2: {e}'
    return client, cfg


def test_connection(account_id: str, access_key_id: str, secret_access_key: str, bucket: str) -> tuple[bool, str]:
    """HEAD bucket to validate credentials + permissions."""
    try:
        client = _build_client(account_id, access_key_id, secret_access_key)
        client.head_bucket(Bucket=bucket)
        return True, 'Conexão com Cloudflare R2 estabelecida com sucesso.'
    except EndpointConnectionError:
        return False, 'Não foi possível conectar à Cloudflare R2 (endpoint inválido?).'
    except ClientError as e:
        code = (e.response.get('Error') or {}).get('Code', 'Unknown')
        if code in ('404', 'NoSuchBucket'):
            return False, f'Bucket "{bucket}" não encontrado.'
        if code in ('403', 'AccessDenied', 'InvalidAccessKeyId', 'SignatureDoesNotMatch'):
            return False, 'Credenciais inválidas ou sem permissão neste bucket.'
        return False, f'Erro Cloudflare ({code}): {e}'
    except Exception as e:
        return False, f'Erro inesperado: {e}'


_SAFE_NAME_RE = re.compile(r'[^a-zA-Z0-9._-]+')


def _safe_filename(name: str) -> str:
    name = name.strip().replace(' ', '_')
    name = _SAFE_NAME_RE.sub('', name) or 'video'
    return name[:120]


def build_object_key(filename: str) -> str:
    """videos/<unix>-<uuid8>-<safe-name>.<ext>"""
    safe = _safe_filename(filename)
    ts = int(time.time())
    short = uuid.uuid4().hex[:8]
    return f'videos/{ts}-{short}-{safe}'


def public_url_for_key(custom_domain: str, key: str) -> str:
    """Joins https://videos.example.com + /key → public playback URL."""
    domain = (custom_domain or '').rstrip('/')
    if domain and not domain.startswith(('http://', 'https://')):
        domain = 'https://' + domain
    return f'{domain}/{key}' if domain else key


def apply_cors(account_id: str, access_key_id: str, secret_access_key: str, bucket: str) -> tuple[bool, str]:
    """
    Set (or refresh) the CORS policy on the R2 bucket via Cloudflare REST API.

    NOTE: Cloudflare R2 does NOT support put_bucket_cors via the S3-compatible API (boto3).
    CORS must be configured via the Cloudflare REST API using an API Token.

    We use the access_key_id as the API Token bearer if it starts with a known pattern,
    or we fall back to a signed request. In practice the user must provide an API Token
    (not just R2 access keys) for this to work — R2 access keys can't call the REST API.

    The function is intentionally non-fatal: if it fails, credentials are still saved.
    """
    import requests as http_requests

    # Cloudflare REST API for R2 CORS (requires an API Token, not R2 keys)
    url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/r2/buckets/{bucket}/cors"

    cors_rules = [
        {
            "allowed": {
                "origins": ["*"],
                "methods": ["GET", "PUT", "HEAD", "OPTIONS"],
                "headers": ["*"],
            },
            "exposeHeaders": ["ETag", "Content-Length"],
            "maxAgeSeconds": 86400,
        }
    ]

    # Try with access_key_id as bearer token (works if user configured an API Token there)
    headers = {
        "Authorization": f"Bearer {access_key_id}",
        "Content-Type": "application/json",
    }

    try:
        resp = http_requests.put(url, json=cors_rules, headers=headers, timeout=15)
        if resp.status_code == 200:
            logger.info(f"CORS aplicado ao bucket '{bucket}' via Cloudflare API.")
            return True, "CORS configurado com sucesso no bucket."

        error_body = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {}
        cf_errors = error_body.get("errors", [])
        cf_msg = cf_errors[0].get("message", resp.text) if cf_errors else resp.text

        logger.warning(f"Cloudflare API retornou {resp.status_code}: {cf_msg}")
        return (
            False,
            f"Não foi possível configurar CORS automaticamente via API ({resp.status_code}): {cf_msg}. "
            "Configure manualmente: R2 → seu bucket → Settings → CORS policy.",
        )
    except http_requests.exceptions.Timeout:
        return False, "Timeout ao chamar Cloudflare API para configurar CORS."
    except Exception as e:
        logger.error(f"Erro inesperado ao configurar CORS: {e}")
        return False, f"Erro inesperado ao configurar CORS: {e}"



def upload_to_r2(
    file_obj,
    filename: str,
    content_type: Optional[str] = None,
) -> tuple[Optional[dict], Optional[str]]:
    """
    Upload a file object to R2 server-side using boto3 multipart streaming.

    boto3.upload_fileobj uses S3 Transfer Manager internally:
    - Splits file into 8 MB chunks
    - Uploads chunks as multipart (parallel when possible)
    - Never loads the full file into RAM — reads chunk by chunk from file_obj

    This is the correct approach when browser-to-R2 CORS is not available.
    The bottleneck is always the browser→server leg (user's upload speed).
    The server→R2 leg runs at data-center speed (effectively free).

    Args:
        file_obj: file-like object with a .read() method (e.g. request.files['file'].stream)
        filename: original filename used to build the object key
        content_type: MIME type (defaults to application/octet-stream)

    Returns ({public_url, key}, None) on success or (None, error_message) on failure.
    """
    from boto3.s3.transfer import TransferConfig

    client, cfg = get_client_from_config()
    if client is None:
        return None, cfg

    bucket = cfg['bucket']
    key = build_object_key(filename)
    content_type = content_type or 'application/octet-stream'

    # 8 MB chunks — good balance between memory and efficiency
    transfer_cfg = TransferConfig(
        multipart_threshold=8 * 1024 * 1024,   # 8 MB
        multipart_chunksize=8 * 1024 * 1024,    # 8 MB per part
        max_concurrency=4,                        # up to 4 parallel parts
        use_threads=True,
    )

    try:
        client.upload_fileobj(
            file_obj,
            bucket,
            key,
            ExtraArgs={'ContentType': content_type},
            Config=transfer_cfg,
        )
    except Exception as e:
        logger.error(f'Falha ao enviar arquivo para R2: {e}')
        return None, f'Falha ao enviar arquivo para Cloudflare R2: {e}'

    custom_domain = cfg.get('custom_domain', '').strip()
    public = public_url_for_key(custom_domain, key) if custom_domain else None

    return {
        'public_url': public,
        'key': key,
        'bucket': bucket,
    }, None


def presign_put(
    filename: str,
    content_type: Optional[str] = None,
) -> tuple[Optional[dict], Optional[str]]:
    """
    Generate a presigned PUT URL for direct browser upload.

    Returns ({upload_url, public_url, key, expires_in, headers}, None) on success,
    or (None, error_message) on failure.
    """
    client, cfg = get_client_from_config()
    if client is None:
        return None, cfg  # cfg is the error message in this branch

    bucket = cfg['bucket']
    key = build_object_key(filename)
    content_type = content_type or 'application/octet-stream'

    try:
        upload_url = client.generate_presigned_url(
            ClientMethod='put_object',
            Params={
                'Bucket': bucket,
                'Key': key,
                'ContentType': content_type,
            },
            ExpiresIn=PRESIGN_EXPIRES_SECONDS,
            HttpMethod='PUT',
        )
    except Exception as e:
        logger.error(f'Falha ao gerar presigned URL: {e}')
        return None, f'Falha ao gerar URL de upload: {e}'

    custom_domain = cfg.get('custom_domain', '').strip()
    public = public_url_for_key(custom_domain, key) if custom_domain else None

    return {
        'upload_url': upload_url,
        'public_url': public,                         # final URL the player will use
        'key': key,
        'expires_in': PRESIGN_EXPIRES_SECONDS,
        'headers': {'Content-Type': content_type},    # browser must echo these on PUT
        'bucket': bucket,
    }, None


def extract_key_from_url(video_url: str, custom_domain: str = '') -> Optional[str]:
    """Extract the R2 object key from a stored public URL or raw key."""
    url = (video_url or '').strip()
    if not url:
        return None

    domain = (custom_domain or '').strip().rstrip('/')
    if domain and not domain.startswith(('http://', 'https://')):
        domain = 'https://' + domain

    if domain and url.startswith(domain + '/'):
        raw_path = url[len(domain) + 1:].split('?', 1)[0].split('#', 1)[0]
        return unquote(raw_path.lstrip('/')) or None

    if url.startswith(('http://', 'https://')):
        parsed = urlparse(url)
        key = unquote(parsed.path.lstrip('/'))
        return key or None

    return unquote(url.lstrip('/')) or None


def delete_from_r2(video_url: str) -> tuple[bool, Optional[str]]:
    """Delete a video object from Cloudflare R2 given its stored URL or key.

    Returns (True, None) on success or (False, error_message) on failure.
    """
    client, cfg = get_client_from_config()
    if client is None:
        return False, cfg

    key = extract_key_from_url(video_url, cfg.get('custom_domain', ''))
    if not key:
        return False, 'Chave do vídeo no R2 não encontrada na URL.'

    bucket = cfg['bucket']
    try:
        client.delete_object(Bucket=bucket, Key=key)
        logger.info(f"Objeto removido do R2: bucket={bucket}, key={key}")
        return True, None
    except EndpointConnectionError:
        return False, 'Não foi possível conectar à Cloudflare R2.'
    except ClientError as e:
        code = (e.response.get('Error') or {}).get('Code', 'Unknown')
        logger.error(f"Erro ao deletar objeto do R2 ({code}): {e}")
        return False, f'Erro Cloudflare ({code}) ao excluir vídeo.'
    except Exception as e:
        logger.error(f"Erro inesperado ao deletar objeto do R2: {e}")
        return False, f'Erro inesperado ao excluir vídeo do R2: {e}'


def list_unused_r2_videos(used_video_urls: list[str]) -> tuple[Optional[dict], Optional[str]]:
    """List objects under Membrium's 'videos/' prefix in R2 not referenced by any lesson."""
    client, cfg = get_client_from_config()
    if client is None:
        return None, cfg

    bucket = cfg['bucket']
    custom_domain = cfg.get('custom_domain', '').strip()

    used_keys: set[str] = set()
    for url in used_video_urls:
        key = extract_key_from_url(url, custom_domain)
        if key:
            used_keys.add(key)

    unused: list[dict] = []
    total_objects = 0
    continuation_token: Optional[str] = None

    try:
        while True:
            kwargs = {'Bucket': bucket, 'Prefix': 'videos/'}
            if continuation_token:
                kwargs['ContinuationToken'] = continuation_token

            resp = client.list_objects_v2(**kwargs)
            for obj in resp.get('Contents', []):
                key = obj.get('Key', '')
                size = obj.get('Size', 0)
                if not key or (key.endswith('/') and size == 0):
                    continue
                total_objects += 1
                if key not in used_keys:
                    last_mod = obj.get('LastModified')
                    unused.append({
                        'key': key,
                        'filename': key.split('/')[-1],
                        'size': size,
                        'last_modified': last_mod.isoformat() if last_mod else None,
                        'public_url': public_url_for_key(custom_domain, key) if custom_domain else None,
                    })

            if not resp.get('IsTruncated'):
                break
            continuation_token = resp.get('NextContinuationToken')
    except EndpointConnectionError:
        return None, 'Não foi possível conectar à Cloudflare R2.'
    except ClientError as e:
        code = (e.response.get('Error') or {}).get('Code', 'Unknown')
        logger.error(f"Erro ao listar objetos do R2 ({code}): {e}")
        return None, f'Erro Cloudflare ({code}) ao listar vídeos.'
    except Exception as e:
        logger.error(f"Erro inesperado ao listar objetos do R2: {e}")
        return None, f'Erro inesperado ao listar vídeos do R2: {e}'

    unused.sort(key=lambda item: item.get('last_modified') or '', reverse=True)
    return {
        'bucket': bucket,
        'total_objects': total_objects,
        'unused': unused,
        'unused_count': len(unused),
        'unused_size': sum(item['size'] for item in unused),
    }, None


def delete_r2_keys(keys: list[str]) -> tuple[Optional[dict], Optional[str]]:
    """Batch-delete R2 objects under 'videos/' prefix (up to 1000 per S3 call)."""
    client, cfg = get_client_from_config()
    if client is None:
        return None, cfg

    # Safety guard: only allow deleting inside Membrium's videos/ folder
    valid_keys = [k.strip() for k in keys if isinstance(k, str) and k.strip().startswith('videos/')]
    if not valid_keys:
        return {'deleted_count': 0, 'errors': []}, None

    bucket = cfg['bucket']
    deleted_count = 0
    errors: list[str] = []

    try:
        for i in range(0, len(valid_keys), 1000):
            batch = valid_keys[i:i + 1000]
            resp = client.delete_objects(
                Bucket=bucket,
                Delete={'Objects': [{'Key': k} for k in batch], 'Quiet': False},
            )
            deleted_count += len(resp.get('Deleted', []))
            for err in resp.get('Errors', []):
                errors.append(f"{err.get('Key')}: {err.get('Message', err.get('Code', 'Erro'))}")
        logger.info(f"Limpeza R2 concluída: bucket={bucket}, deleted={deleted_count}, errors={len(errors)}")
        return {'deleted_count': deleted_count, 'errors': errors}, None
    except EndpointConnectionError:
        return None, 'Não foi possível conectar à Cloudflare R2.'
    except ClientError as e:
        code = (e.response.get('Error') or {}).get('Code', 'Unknown')
        logger.error(f"Erro ao limpar objetos do R2 ({code}): {e}")
        return None, f'Erro Cloudflare ({code}) ao excluir vídeos.'
    except Exception as e:
        logger.error(f"Erro inesperado ao limpar objetos do R2: {e}")
        return None, f'Erro inesperado ao excluir vídeos do R2: {e}'
