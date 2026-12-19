import io
import uuid
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import httpx
import respx
from PIL import Image

from app.core.config import Settings, get_settings
from app.db.models import Animal, AnimalMedia
from app.providers.media.r2_storage import (
    CloudflareR2StorageAdapter,
    process_image_to_webp_variants,
)
from app.providers.media.storage import (
    CollectedMediaItem,
    ExternalUrlStorageAdapter,
    get_media_storage_adapter,
)
from app.services.media_service import AggregatedMedia
from scripts.verify_media_links import probe_media_url, verify_and_repair_media
from tests.test_rate_limit import FakeRedisForCore


def _make_png_bytes(width: int = 2000, height: int = 1000, mode: str = "RGBA") -> bytes:
    img = Image.new(mode, (width, height), (34, 139, 34, 255) if mode == "RGBA" else (34, 139, 34))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_process_image_to_webp_variants_resizes_and_encodes() -> None:
    raw = _make_png_bytes(2000, 1000, "RGBA")
    full_bytes, thumb_bytes, width, height = process_image_to_webp_variants(raw)

    assert (width, height) == (1400, 700)
    assert full_bytes[:4] == b"RIFF"
    assert thumb_bytes[:4] == b"RIFF"

    with Image.open(io.BytesIO(full_bytes)) as full_img:
        assert full_img.format == "WEBP"
        assert full_img.size == (1400, 700)

    with Image.open(io.BytesIO(thumb_bytes)) as thumb_img:
        assert thumb_img.format == "WEBP"
        assert thumb_img.size == (420, 210)


async def test_r2_adapter_passthrough_when_disabled() -> None:
    item = CollectedMediaItem(
        media_type="image",
        url="https://upload.wikimedia.org/orig.jpg",
        thumbnail_url="https://upload.wikimedia.org/orig_thumb.jpg",
    )
    adapter = CloudflareR2StorageAdapter(settings=Settings(R2_ENABLED=False))
    result = await adapter.store(item, "sao-la")
    assert result == item


class _FakeS3Client:
    def __init__(self, should_fail: bool = False) -> None:
        self.calls: list[dict[str, Any]] = []
        self.should_fail = should_fail

    def put_object(self, **kwargs: Any) -> None:
        if self.should_fail:
            raise RuntimeError("S3 upload error")
        self.calls.append(kwargs)


@respx.mock
async def test_r2_adapter_uploads_webp_variants_and_rewrites_urls() -> None:
    source_url = "https://upload.wikimedia.org/wikipedia/commons/sao-la.png"
    respx.get(source_url).mock(
        return_value=httpx.Response(200, content=_make_png_bytes(800, 600, "RGB"))
    )

    fake_s3 = _FakeS3Client()
    settings = Settings(
        R2_ENABLED=True,
        R2_ACCOUNT_ID="acct_test",
        R2_ACCESS_KEY_ID="key_test",
        R2_SECRET_ACCESS_KEY="secret_test",
        R2_BUCKET_NAME="hn-media",
        R2_PUBLIC_BASE_URL="https://pub-test.r2.dev/",
    )
    adapter = CloudflareR2StorageAdapter(settings=settings, s3_client=fake_s3)

    item = CollectedMediaItem(
        media_type="image",
        url=source_url,
        thumbnail_url=source_url,
        caption_vi="Sao la",
    )
    stored = await adapter.store(item, "sao-la")

    assert len(fake_s3.calls) == 2
    assert fake_s3.calls[0]["Bucket"] == "hn-media"
    assert fake_s3.calls[0]["ContentType"] == "image/webp"
    assert fake_s3.calls[0]["Key"].startswith("animals/sao-la/")
    assert fake_s3.calls[1]["Key"].endswith("_thumb.webp")
    assert stored.url.startswith("https://pub-test.r2.dev/animals/sao-la/")
    assert stored.thumbnail_url is not None
    assert stored.thumbnail_url.endswith("_thumb.webp")
    assert (stored.width, stored.height) == (800, 600)

    # Audio items are not mirrored to R2 WebP
    audio_item = CollectedMediaItem(media_type="audio", url="https://xeno-canto.org/123/download")
    assert await adapter.store(audio_item, "sao-la") == audio_item


@respx.mock
async def test_r2_adapter_falls_back_gracefully_on_network_or_s3_error() -> None:
    source_url = "https://upload.wikimedia.org/broken.png"
    respx.get(source_url).mock(return_value=httpx.Response(502))

    settings = Settings(
        R2_ENABLED=True,
        R2_ACCOUNT_ID="acct_test",
        R2_ACCESS_KEY_ID="key_test",
        R2_SECRET_ACCESS_KEY="secret_test",
        R2_BUCKET_NAME="hn-media",
        R2_PUBLIC_BASE_URL="https://pub-test.r2.dev",
    )
    adapter = CloudflareR2StorageAdapter(settings=settings, s3_client=_FakeS3Client())
    item = CollectedMediaItem(media_type="image", url=source_url)
    assert await adapter.store(item, "sao-la") == item


def test_get_media_storage_adapter_selects_external_or_r2(monkeypatch) -> None:
    monkeypatch.setenv("R2_ENABLED", "false")
    get_settings.cache_clear()
    assert isinstance(get_media_storage_adapter(), ExternalUrlStorageAdapter)

    monkeypatch.setenv("R2_ENABLED", "true")
    monkeypatch.setenv("R2_ACCOUNT_ID", "acc")
    monkeypatch.setenv("R2_ACCESS_KEY_ID", "k")
    monkeypatch.setenv("R2_SECRET_ACCESS_KEY", "s")
    monkeypatch.setenv("R2_BUCKET_NAME", "b")
    monkeypatch.setenv("R2_PUBLIC_BASE_URL", "https://cdn.example.com")
    get_settings.cache_clear()
    assert isinstance(get_media_storage_adapter(), CloudflareR2StorageAdapter)
    get_settings.cache_clear()


@respx.mock
async def test_probe_media_url_head_and_range_fallback() -> None:
    respx.head("https://cdn.example.com/ok.webp").mock(
        return_value=httpx.Response(200, headers={"content-type": "image/webp"})
    )
    respx.head("https://cdn.example.com/no-head.jpg").mock(return_value=httpx.Response(405))
    respx.get("https://cdn.example.com/no-head.jpg").mock(
        return_value=httpx.Response(206, headers={"content-type": "image/jpeg"})
    )
    respx.head("https://cdn.example.com/missing.jpg").mock(return_value=httpx.Response(404))
    respx.head("https://cdn.example.com/html.jpg").mock(
        return_value=httpx.Response(200, headers={"content-type": "text/html"})
    )

    async with httpx.AsyncClient() as client:
        assert await probe_media_url(client, "https://cdn.example.com/ok.webp", "image") is True
        assert (
            await probe_media_url(client, "https://cdn.example.com/no-head.jpg", "image")
            is True
        )
        assert (
            await probe_media_url(client, "https://cdn.example.com/missing.jpg", "image")
            is False
        )
        assert (
            await probe_media_url(client, "https://cdn.example.com/html.jpg", "image")
            is False
        )
        assert await probe_media_url(client, "ftp://invalid/file.jpg", "image") is False


class _VerifyResult:
    def __init__(self, rows: list[Any]) -> None:
        self._rows = rows

    def scalars(self) -> "_VerifyResult":
        return self

    def all(self) -> list[Any]:
        return self._rows


class _FakeVerifyDB:
    def __init__(self, animals: list[Animal], media: list[AnimalMedia]) -> None:
        self.animals = animals
        self.media = media
        self.committed = False

    def add(self, obj: Any) -> None:
        if isinstance(obj, AnimalMedia):
            if obj.id is None:
                obj.id = uuid.uuid4()
            self.media.append(obj)

    async def flush(self) -> None:
        return None

    async def commit(self) -> None:
        self.committed = True

    async def execute(self, stmt: Any) -> _VerifyResult:
        sql = str(stmt)
        if "SELECT animal_media.url" in sql:
            return _VerifyResult([m.url for m in self.media])
        if "FROM animal_media" in sql:
            verified = [m for m in self.media if m.is_verified and m.media_type == "image"]
            verified.sort(key=lambda m: m.sort_order)
            return _VerifyResult(verified)
        if "FROM animals" in sql:
            return _VerifyResult(self.animals)
        return _VerifyResult([])


class _FakeMediaService:
    async def collect_for_animal(self, **_kwargs: Any) -> AggregatedMedia:
        return AggregatedMedia(
            images=[
                CollectedMediaItem(
                    media_type="image",
                    url="https://pub-test.r2.dev/animals/sao-la/repaired.webp",
                    thumbnail_url="https://pub-test.r2.dev/animals/sao-la/repaired_thumb.webp",
                    caption_vi="Sao la mới",
                    source_name="wikimedia",
                    width=1024,
                    height=768,
                    sort_order=0,
                )
            ],
            audio_clips=[],
        )


@respx.mock
async def test_verify_and_repair_media_replaces_broken_primary_and_clears_redis() -> None:
    animal_id = uuid.uuid4()
    broken_url = "https://cdn.example.com/broken-primary.jpg"
    animal = SimpleNamespace(
        id=animal_id,
        slug="sao-la",
        canonical_name_vi="Sao la",
        english_name="Saola",
        scientific_name="Pseudoryx nghetinhensis",
        primary_image_url=broken_url,
    )
    m_broken = SimpleNamespace(
        id=uuid.uuid4(),
        animal_id=animal_id,
        media_type="image",
        url=broken_url,
        thumbnail_url=broken_url,
        sort_order=0,
        is_verified=True,
        last_checked_at=datetime.now(UTC),
    )

    respx.head(broken_url).mock(return_value=httpx.Response(404))

    fake_db = _FakeVerifyDB(animals=[animal], media=[m_broken])  # type: ignore[arg-type]
    fake_redis = FakeRedisForCore()
    await fake_redis.set("hn:animal:sao-la", "{}")
    await fake_redis.set("hn:featured:vn:8", "{}")

    async with httpx.AsyncClient() as http_client:
        # Dry run must not mutate DB
        dry_report = await verify_and_repair_media(
            db=fake_db,  # type: ignore[arg-type]
            http_client=http_client,
            media_service=_FakeMediaService(),  # type: ignore[arg-type]
            redis=fake_redis,  # type: ignore[arg-type]
            dry_run=True,
        )
        assert dry_report.checked == 1
        assert dry_report.broken == 1
        assert dry_report.animals_refreshed == 0
        assert m_broken.is_verified is True

        # Actual run repairs broken primary + clears Redis
        report = await verify_and_repair_media(
            db=fake_db,  # type: ignore[arg-type]
            http_client=http_client,
            media_service=_FakeMediaService(),  # type: ignore[arg-type]
            redis=fake_redis,  # type: ignore[arg-type]
            dry_run=False,
        )

    assert report.checked == 1
    assert report.broken == 1
    assert report.animals_refreshed == 1
    assert report.new_media_added == 1
    assert fake_db.committed is True
    assert m_broken.is_verified is False
    assert animal.primary_image_url == "https://pub-test.r2.dev/animals/sao-la/repaired.webp"
    assert await fake_redis.get("hn:animal:sao-la") is None
    assert await fake_redis.get("hn:featured:vn:8") is None
