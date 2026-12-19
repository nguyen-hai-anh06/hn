import asyncio
import hashlib
import io
import logging
from dataclasses import replace

import boto3
import httpx
from botocore.config import Config as BotoConfig
from PIL import Image, ImageOps

from app.core.config import Settings, get_settings
from app.providers.media.storage import CollectedMediaItem, MediaStorageAdapter

logger = logging.getLogger("hn.media.r2")

MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024
FULL_MAX_DIMENSION = 1400
THUMB_MAX_DIMENSION = 420
DOWNLOAD_HEADERS = {
    "User-Agent": "hn-animal-encyclopedia/2.0 (https://github.com/nguyen-hai-anh06/hn)"
}


def process_image_to_webp_variants(raw_bytes: bytes) -> tuple[bytes, bytes, int, int]:
    """Giải mã ảnh, chuẩn hóa hướng EXIF và nén 2 bản WebP (full + thumbnail)."""
    with Image.open(io.BytesIO(raw_bytes)) as src:
        img = ImageOps.exif_transpose(src)
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGBA" if "A" in img.getbands() else "RGB")

        full_img = img.copy()
        full_img.thumbnail((FULL_MAX_DIMENSION, FULL_MAX_DIMENSION), Image.Resampling.LANCZOS)
        full_w, full_h = full_img.size

        full_buf = io.BytesIO()
        full_img.save(full_buf, format="WEBP", quality=84, method=4)

        thumb_img = full_img.copy()
        thumb_img.thumbnail((THUMB_MAX_DIMENSION, THUMB_MAX_DIMENSION), Image.Resampling.LANCZOS)
        thumb_buf = io.BytesIO()
        thumb_img.save(thumb_buf, format="WEBP", quality=78, method=4)

        return full_buf.getvalue(), thumb_buf.getvalue(), full_w, full_h


class CloudflareR2StorageAdapter(MediaStorageAdapter):
    """Tải ảnh nguồn mở, nén WebP (full + thumb) và mirror lên Cloudflare R2/S3."""

    def __init__(
        self,
        settings: Settings | None = None,
        s3_client=None,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._s3_client = s3_client
        self._http_client = http_client

    def _get_s3_client(self):
        if self._s3_client is None:
            self._s3_client = boto3.client(
                "s3",
                endpoint_url=self._settings.effective_r2_endpoint,
                aws_access_key_id=self._settings.R2_ACCESS_KEY_ID,
                aws_secret_access_key=self._settings.R2_SECRET_ACCESS_KEY,
                region_name="auto",
                config=BotoConfig(
                    signature_version="s3v4",
                    s3={"addressing_style": "path"},
                ),
            )
        return self._s3_client

    def _upload_bytes(self, key: str, body: bytes) -> None:
        client = self._get_s3_client()
        client.put_object(
            Bucket=self._settings.R2_BUCKET_NAME,
            Key=key,
            Body=body,
            ContentType="image/webp",
            CacheControl="public, max-age=31536000, immutable",
        )

    async def _download_bytes(self, url: str) -> bytes:
        async def _fetch(client: httpx.AsyncClient) -> bytes:
            resp = await client.get(url, headers=DOWNLOAD_HEADERS, follow_redirects=True)
            resp.raise_for_status()
            if len(resp.content) > MAX_DOWNLOAD_BYTES:
                raise ValueError(f"Image exceeds {MAX_DOWNLOAD_BYTES} bytes limit")
            return resp.content

        if self._http_client is not None:
            return await _fetch(self._http_client)

        async with httpx.AsyncClient(timeout=5.0) as client:
            return await _fetch(client)

    async def store(self, item: CollectedMediaItem, slug: str) -> CollectedMediaItem:
        if item.media_type != "image" or not self._settings.is_r2_ready:
            return item

        public_base = self._settings.R2_PUBLIC_BASE_URL.strip().rstrip("/")
        if item.url.startswith(public_base):
            return item

        try:
            raw_bytes = await self._download_bytes(item.url)
            full_webp, thumb_webp, width, height = await asyncio.to_thread(
                process_image_to_webp_variants,
                raw_bytes,
            )
            digest = hashlib.sha256(item.url.encode("utf-8")).hexdigest()[:16]
            safe_slug = slug.strip("/") or "animal"
            full_key = f"animals/{safe_slug}/{digest}.webp"
            thumb_key = f"animals/{safe_slug}/{digest}_thumb.webp"

            await asyncio.to_thread(self._upload_bytes, full_key, full_webp)
            await asyncio.to_thread(self._upload_bytes, thumb_key, thumb_webp)

            return replace(
                item,
                url=f"{public_base}/{full_key}",
                thumbnail_url=f"{public_base}/{thumb_key}",
                width=width,
                height=height,
            )
        except Exception as exc:
            logger.warning("R2 mirror fallback to source URL (%s): %s", item.url, exc)
            return item
