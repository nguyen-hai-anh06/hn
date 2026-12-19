import httpx

from app.providers.media.storage import CollectedMediaItem


def _parse_duration_seconds(length_str: str | None) -> float | None:
    if not length_str:
        return None
    parts = str(length_str).strip().split(":")
    try:
        if len(parts) == 2:
            return float(parts[0]) * 60 + float(parts[1])
        if len(parts) == 1:
            return float(parts[0])
    except ValueError:
        return None
    return None


class XenoCantoMediaProvider:
    """Tìm bản ghi tiếng kêu động vật chất lượng cao (chim, ếch, côn trùng) từ Xeno-canto."""

    async def fetch_audio(
        self,
        client: httpx.AsyncClient,
        scientific_name: str | None,
        caption_vi: str,
        limit: int = 2,
    ) -> list[CollectedMediaItem]:
        if not scientific_name:
            return []

        resp = await client.get(
            "https://xeno-canto.org/api/2/recordings",
            params={"query": f"{scientific_name} q:A"},
        )
        resp.raise_for_status()
        data = resp.json()

        recordings = data.get("recordings") or []
        items: list[CollectedMediaItem] = []

        for rec in recordings:
            quality = str(rec.get("q") or "").upper()
            if quality not in ("A", "B"):
                continue

            duration = _parse_duration_seconds(rec.get("length"))
            if duration is not None and (duration < 1.5 or duration > 22.0):
                continue

            file_url = rec.get("file") or ""
            if file_url.startswith("//"):
                file_url = f"https:{file_url}"
            if not file_url.startswith("https://"):
                continue

            rec_id = rec.get("id")
            page_url = rec.get("url") or (f"https://xeno-canto.org/{rec_id}" if rec_id else None)
            if page_url and page_url.startswith("//"):
                page_url = f"https:{page_url}"

            items.append(
                CollectedMediaItem(
                    media_type="audio",
                    url=file_url,
                    caption_vi=f"Tiếng kêu {caption_vi}",
                    author=str(rec.get("rec") or "Xeno-canto Contributor")[:180],
                    license="CC BY-NC-SA",
                    source_name="xenocanto",
                    source_page_url=page_url,
                )
            )
            if len(items) >= limit:
                break

        return items
