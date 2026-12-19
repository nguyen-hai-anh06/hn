import httpx

from app.providers.media.storage import CollectedMediaItem


class INaturalistMediaProvider:
    """Tìm ảnh động vật hoang dã thực địa theo phân loại học từ iNaturalist API."""

    async def fetch_images(
        self,
        client: httpx.AsyncClient,
        scientific_name: str | None,
        english_name: str | None,
        caption_vi: str,
        limit: int = 3,
    ) -> list[CollectedMediaItem]:
        query = scientific_name or english_name
        if not query:
            return []

        resp = await client.get(
            "https://api.inaturalist.org/v1/taxa",
            params={"q": query, "per_page": "3"},
        )
        resp.raise_for_status()
        data = resp.json()

        results = data.get("results") or []
        if not results:
            return []

        taxon = results[0]
        candidates: list[dict] = []
        if taxon.get("default_photo"):
            candidates.append(taxon["default_photo"])
        for tp in taxon.get("taxon_photos") or []:
            if tp.get("photo"):
                candidates.append(tp["photo"])

        items: list[CollectedMediaItem] = []
        seen_urls: set[str] = set()

        for photo in candidates:
            license_code = str(photo.get("license_code") or "").lower()
            if license_code == "all-rights-reserved":
                continue

            med_url = photo.get("medium_url") or ""
            large_url = photo.get("large_url") or photo.get("original_url") or med_url
            if not large_url or large_url in seen_urls:
                continue

            dims = photo.get("original_dimensions") or {}
            width = dims.get("width")
            height = dims.get("height")
            if width is not None and width < 450:
                continue
            if width and height and height > 0:
                ratio = width / height
                if ratio < 0.5 or ratio > 2.4:
                    continue

            seen_urls.add(large_url)
            items.append(
                CollectedMediaItem(
                    media_type="image",
                    url=large_url,
                    thumbnail_url=med_url or large_url,
                    caption_vi=caption_vi,
                    author=str(photo.get("attribution") or "iNaturalist Contributor")[:180],
                    license=(license_code or "CC").upper(),
                    source_name="inaturalist",
                    source_page_url=photo.get("url")
                    or f"https://www.inaturalist.org/taxa/{taxon.get('id')}",
                    width=width,
                    height=height,
                )
            )
            if len(items) >= limit:
                break

        return items
