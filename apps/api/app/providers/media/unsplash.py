import httpx

from app.core.config import get_settings
from app.providers.media.storage import CollectedMediaItem


class UnsplashMediaProvider:
    """Nguồn ảnh dự phòng chất lượng cao từ Unsplash (chỉ chạy khi có API key)."""

    async def fetch_images(
        self,
        client: httpx.AsyncClient,
        english_name: str | None,
        caption_vi: str,
        limit: int = 3,
    ) -> list[CollectedMediaItem]:
        settings = get_settings()
        if not settings.UNSPLASH_ACCESS_KEY or not english_name:
            return []

        resp = await client.get(
            "https://api.unsplash.com/search/photos",
            params={
                "query": f"{english_name} animal wildlife",
                "per_page": str(max(3, limit)),
                "content_filter": "high",
            },
            headers={"Authorization": f"Client-ID {settings.UNSPLASH_ACCESS_KEY}"},
        )
        resp.raise_for_status()
        data = resp.json()

        items: list[CollectedMediaItem] = []
        for photo in data.get("results") or []:
            urls = photo.get("urls") or {}
            img_url = urls.get("regular") or urls.get("full")
            thumb_url = urls.get("small") or img_url
            if not img_url:
                continue

            width = photo.get("width")
            height = photo.get("height")
            if width and height and height > 0:
                ratio = width / height
                if ratio < 0.5 or ratio > 2.4:
                    continue

            user = photo.get("user") or {}
            links = photo.get("links") or {}
            items.append(
                CollectedMediaItem(
                    media_type="image",
                    url=img_url,
                    thumbnail_url=thumb_url,
                    caption_vi=caption_vi,
                    author=str(user.get("name") or "Unsplash Photographer")[:180],
                    license="Unsplash License",
                    source_name="unsplash",
                    source_page_url=links.get("html") or "https://unsplash.com",
                    width=width,
                    height=height,
                )
            )
            if len(items) >= limit:
                break

        return items
