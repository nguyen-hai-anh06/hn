from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass(slots=True)
class CollectedMediaItem:
    """Đối tượng media thu thập từ nguồn mở trước khi lưu trữ/ghi DB."""

    media_type: str  # "image" | "audio"
    url: str
    thumbnail_url: str | None = None
    caption_vi: str | None = None
    author: str | None = None
    license: str | None = None
    source_name: str = "wikimedia"
    source_page_url: str | None = None
    width: int | None = None
    height: int | None = None
    sort_order: int = 0


class MediaStorageAdapter(ABC):
    """Điểm nối lưu trữ media: v1.0 giữ URL nguồn mở, Phase 6 hỗ trợ mirror R2/S3."""

    @abstractmethod
    async def store(self, item: CollectedMediaItem, slug: str) -> CollectedMediaItem:
        """Chuẩn hóa/lưu trữ media và trả về item với URL sẵn sàng phục vụ."""
        ...


class ExternalUrlStorageAdapter(MediaStorageAdapter):
    """Adapter mặc định v1.0: giữ nguyên URL đã kiểm chứng từ nguồn mở."""

    async def store(self, item: CollectedMediaItem, slug: str) -> CollectedMediaItem:
        return item


def get_media_storage_adapter() -> MediaStorageAdapter:
    """Chọn CloudflareR2StorageAdapter nếu đã cấu hình đủ R2, ngược lại giữ ExternalUrl."""
    from app.core.config import get_settings
    from app.providers.media.r2_storage import CloudflareR2StorageAdapter

    settings = get_settings()
    if settings.is_r2_ready:
        return CloudflareR2StorageAdapter(settings=settings)
    return ExternalUrlStorageAdapter()
