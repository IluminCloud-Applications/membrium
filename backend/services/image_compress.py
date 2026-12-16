"""
Image compression service.

Converts any image to WebP with:
  - Default: Quality 75, Max width 1280px, Method 4 (fast + efficient)
  - Module images: Quality 88, Max dimension 1920px (e.g. 1080x1920), Method 6 (high quality, lightweight)

Naming convention: {original_stem}_compress.webp
The original file is removed after successful compression.
"""
import logging
import os
from pathlib import Path
from typing import Optional

from PIL import Image, ImageOps

logger = logging.getLogger("services.image_compress")

WEBP_QUALITY = 75
WEBP_METHOD = 4
MAX_WIDTH = 1280

MODULE_WEBP_QUALITY = 88
MODULE_WEBP_METHOD = 6
MODULE_MAX_DIMENSION = 1920

COMPRESS_SUFFIX = "_compress"


def is_compressed(filename: str) -> bool:
    """Returns True if the file was already processed by this service or is a generated video poster."""
    stem = Path(filename).stem
    return stem.endswith(COMPRESS_SUFFIX) or stem.endswith("_poster")


def is_image(filename: str) -> bool:
    """Returns True if the file extension looks like a raster image."""
    return Path(filename).suffix.lower() in {".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".tiff"}


def compressed_filename(original_filename: str) -> str:
    """
    Build the output filename for a compressed version.

    Example:
        cover_1.jpg  ->  cover_1_compress.webp
        banner.png   ->  banner_compress.webp
    """
    stem = Path(original_filename).stem
    return f"{stem}{COMPRESS_SUFFIX}.webp"


def compress_image(
    src_path: str,
    uploads_dir: str,
    is_module: bool = False,
) -> tuple[bool, str, Optional[str]]:
    """
    Compress a single image file.

    Module images use higher quality (88, method 6) and a 1920px max dimension
    (e.g. 1080x1920) so they stay sharp on large cards while remaining lightweight.

    Returns (success, message, new_filename | None).
    The original file is deleted on success.
    """
    filename = os.path.basename(src_path)

    if not os.path.isfile(src_path):
        return False, f"Arquivo não encontrado: {filename}", None

    if not is_image(filename):
        return False, f"Arquivo não é uma imagem suportada: {filename}", None

    if is_compressed(filename):
        return False, f"Imagem já está comprimida: {filename}", None

    out_filename = compressed_filename(filename)
    out_path = os.path.join(uploads_dir, out_filename)

    quality = MODULE_WEBP_QUALITY if is_module else WEBP_QUALITY
    method = MODULE_WEBP_METHOD if is_module else WEBP_METHOD

    try:
        with Image.open(src_path) as img:
            img = ImageOps.exif_transpose(img)
            # Convert to RGB so WebP encoder never complains about RGBA/palette
            img = img.convert("RGB")

            if is_module:
                # Cap longest side at 1920px (e.g. 1080x1920 for 9:16, 1920x1080 for 16:9)
                longest = max(img.width, img.height)
                if longest > MODULE_MAX_DIMENSION:
                    ratio = MODULE_MAX_DIMENSION / longest
                    new_width = round(img.width * ratio)
                    new_height = round(img.height * ratio)
                    img = img.resize((new_width, new_height), Image.LANCZOS)
            else:
                # Resize if wider than MAX_WIDTH (keep aspect ratio)
                if img.width > MAX_WIDTH:
                    ratio = MAX_WIDTH / img.width
                    new_height = int(img.height * ratio)
                    img = img.resize((MAX_WIDTH, new_height), Image.LANCZOS)

            img.save(
                out_path,
                format="WEBP",
                quality=quality,
                method=method,
                optimize=True,
            )

        os.remove(src_path)
        logger.info("Compressed %s -> %s", filename, out_filename)
        return True, f"Comprimido com sucesso: {out_filename}", out_filename

    except Exception as exc:
        logger.error("Failed to compress %s: %s", filename, exc)
        # Clean up partial output if it exists
        if os.path.exists(out_path):
            try:
                os.remove(out_path)
            except Exception:
                pass
        return False, f"Erro ao comprimir {filename}: {exc}", None
