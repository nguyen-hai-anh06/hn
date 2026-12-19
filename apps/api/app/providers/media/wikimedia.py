import html
import logging
import re
import urllib.parse

import httpx

from app.providers.media.storage import CollectedMediaItem

logger = logging.getLogger("hn.media.wikimedia")

WIKIMEDIA_USER_AGENT = "hn-animal-dictionary/1.0 (https://github.com/hn-app; dev@hn.local)"

EXCLUDED_FILE_KEYWORDS: tuple[str, ...] = (
    ".svg",
    ".gif",
    ".pdf",
    ".tiff",
    ".tif",
    "map",
    "distribution",
    "range_",
    "_range",
    "skull",
    "skeleton",
    "diagram",
    "cladogram",
    "stamp",
    "logo",
    "icon",
    "wikidata",
    "wikispecies",
    "ambox",
    "crystal_clear",
    "red_pog",
    "location",
    "footprint",
    "coin",
    "flag_of",
    "coat_of_arms",
    "status_iucn",
    "iucn",
    "disambig",
    "question_book",
    "edit-clear",
    "padlock",
    "birds_and_nature",
)

ALLOWED_AUDIO_EXTENSIONS: tuple[str, ...] = (".ogg", ".oga", ".mp3", ".wav")


def _strip_html(raw: str) -> str:
    cleaned = re.sub(r"<[^>]+>", " ", raw or "")
    cleaned = html.unescape(cleaned)
    return " ".join(cleaned.split()).strip()[:180]


def _clean_wikimedia_url(url: str) -> str:
    if "wikimedia.org" in url and "?utm_source=" in url:
        return url.split("?utm_source=", 1)[0]
    return url


def is_valid_wikimedia_image(
    title_or_url: str,
    mime: str | None = None,
    width: int | None = None,
    height: int | None = None,
) -> bool:
    """Bộ lọc ảnh Wikimedia: loại bỏ SVG, bản đồ phân bố, sơ đồ, icon và ảnh quá nhỏ."""
    lower = title_or_url.lower()
    if any(keyword in lower for keyword in EXCLUDED_FILE_KEYWORDS):
        return False
    if mime:
        if not mime.startswith("image/"):
            return False
        if mime in ("image/svg+xml", "image/gif", "image/tiff"):
            return False
    if width is not None and width < 500:
        return False
    if width and height and height > 0:
        ratio = width / height
        if ratio < 0.5 or ratio > 2.4:
            return False
    return True


def _is_valid_audio_candidate(title_or_url: str, duration: float | None = None) -> bool:
    lower = title_or_url.lower()
    if not any(lower.endswith(ext) for ext in ALLOWED_AUDIO_EXTENSIONS):
        return False
    # Loại bỏ các file đọc bài viết Wikipedia (Spoken Wikipedia)
    if any(prefix in lower for prefix in ("en-", "vi-", "spoken_", "pronunciation")):
        return False
    if duration is not None and (duration < 1.0 or duration > 30.0):
        return False
    return True


async def _fetch_commons_imageinfo(
    client: httpx.AsyncClient,
    file_titles: list[str],
    caption_vi: str,
) -> list[CollectedMediaItem]:
    if not file_titles:
        return []
    ordered_titles = file_titles[:10]
    joined = "|".join(ordered_titles)
    params = {
        "action": "query",
        "titles": joined,
        "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata",
        "iiurlwidth": "640",
        "format": "json",
    }
    resp = await client.get(
        "https://commons.wikimedia.org/w/api.php",
        params=params,
        headers={"User-Agent": WIKIMEDIA_USER_AGENT},
    )
    resp.raise_for_status()
    data = resp.json()

    query = data.get("query") or {}
    norm_map = {item["from"]: item["to"] for item in (query.get("normalized") or [])}
    pages = query.get("pages") or {}
    by_title: dict[str, CollectedMediaItem] = {}

    for page in pages.values():
        title = page.get("title", "")
        infos = page.get("imageinfo") or []
        if not infos:
            continue
        info = infos[0]
        img_url = _clean_wikimedia_url(info.get("url", ""))
        thumb_url = _clean_wikimedia_url(info.get("thumburl") or img_url)
        mime = info.get("mime", "")
        w = info.get("width")
        h = info.get("height")

        if not img_url or not is_valid_wikimedia_image(f"{title} {img_url}", mime, w, h):
            continue

        ext = info.get("extmetadata") or {}
        artist = _strip_html((ext.get("Artist") or {}).get("value", "")) or "Wikimedia Commons"
        license_name = (
            _strip_html((ext.get("LicenseShortName") or {}).get("value", "")) or "CC BY-SA"
        )
        by_title[title] = CollectedMediaItem(
            media_type="image",
            url=img_url,
            thumbnail_url=thumb_url,
            caption_vi=caption_vi,
            author=artist,
            license=license_name,
            source_name="wikimedia",
            source_page_url=info.get("descriptionurl")
            or f"https://commons.wikimedia.org/wiki/{urllib.parse.quote(title)}",
            width=w,
            height=h,
        )

    ordered: list[CollectedMediaItem] = []
    for raw_t in ordered_titles:
        resolved = norm_map.get(raw_t, raw_t)
        if resolved in by_title:
            ordered.append(by_title[resolved])
    return ordered


async def _fetch_wikipedia_page_images(
    client: httpx.AsyncClient,
    title: str,
    lang: str,
    caption_vi: str,
) -> list[CollectedMediaItem]:
    if not title:
        return []
    resp = await client.get(
        f"https://{lang}.wikipedia.org/w/api.php",
        params={
            "action": "query",
            "titles": title,
            "redirects": "1",
            "prop": "pageimages|images",
            "piprop": "original|thumbnail",
            "pithumbsize": "640",
            "imlimit": "15",
            "format": "json",
        },
        headers={"User-Agent": WIKIMEDIA_USER_AGENT},
    )
    resp.raise_for_status()
    data = resp.json()
    pages = (data.get("query") or {}).get("pages") or {}

    lead_file: str | None = None
    extra_files: list[str] = []
    fallback_lead: CollectedMediaItem | None = None

    for page in pages.values():
        if "missing" in page:
            continue
        pageimage = page.get("pageimage")
        orig = page.get("original")
        thumb = page.get("thumbnail")
        if pageimage:
            lead_file = pageimage if pageimage.startswith("File:") else f"File:{pageimage}"
        if orig and orig.get("source"):
            src = _clean_wikimedia_url(orig["source"])
            w = orig.get("width")
            h = orig.get("height")
            if is_valid_wikimedia_image(src, None, w, h):
                fallback_lead = CollectedMediaItem(
                    media_type="image",
                    url=src,
                    thumbnail_url=_clean_wikimedia_url(thumb["source"]) if thumb else src,
                    caption_vi=caption_vi,
                    author="Wikimedia Commons Contributor",
                    license="CC BY-SA / Public Domain",
                    source_name="wikimedia",
                    source_page_url=(
                        f"https://commons.wikimedia.org/wiki/File:{urllib.parse.quote(pageimage)}"
                        if pageimage
                        else f"https://{lang}.wikipedia.org/wiki/{urllib.parse.quote(title)}"
                    ),
                    width=w,
                    height=h,
                )
        for im in page.get("images") or []:
            t = im.get("title", "")
            if t.startswith("Tập tin:"):
                t = "File:" + t[len("Tập tin:") :]
            if not t.startswith("File:") or t == lead_file:
                continue
            if is_valid_wikimedia_image(t) and t not in extra_files:
                extra_files.append(t)

    candidates = ([lead_file] if lead_file else []) + extra_files[:6]
    items = await _fetch_commons_imageinfo(client, candidates, caption_vi)
    if not items and fallback_lead:
        return [fallback_lead]
    return items


async def _search_commons_files(
    client: httpx.AsyncClient,
    query: str,
    caption_vi: str,
    media_type: str = "image",
) -> list[CollectedMediaItem]:
    if not query:
        return []
    search_query = f"{query} sound OR call" if media_type == "audio" else query
    resp = await client.get(
        "https://commons.wikimedia.org/w/api.php",
        params={
            "action": "query",
            "generator": "search",
            "gsrsearch": search_query,
            "gsrnamespace": "6",
            "gsrlimit": "8",
            "prop": "imageinfo",
            "iiprop": "url|size|mime|extmetadata",
            "iiurlwidth": "640",
            "format": "json",
        },
        headers={"User-Agent": WIKIMEDIA_USER_AGENT},
    )
    resp.raise_for_status()
    data = resp.json()
    if "error" in data:
        logger.debug("Commons search returned error for %s: %s", query, data["error"])
        return []

    pages = (data.get("query") or {}).get("pages") or {}
    results: list[CollectedMediaItem] = []

    for page in sorted(pages.values(), key=lambda p: p.get("index", 999)):
        title = page.get("title", "")
        infos = page.get("imageinfo") or []
        if not infos:
            continue
        info = infos[0]
        url = _clean_wikimedia_url(info.get("url", ""))
        if not url:
            continue

        ext = info.get("extmetadata") or {}
        artist = _strip_html((ext.get("Artist") or {}).get("value", "")) or "Wikimedia Commons"
        license_name = (
            _strip_html((ext.get("LicenseShortName") or {}).get("value", "")) or "CC BY-SA"
        )
        page_url = info.get("descriptionurl") or (
            f"https://commons.wikimedia.org/wiki/{urllib.parse.quote(title)}"
        )

        if media_type == "image":
            w = info.get("width")
            h = info.get("height")
            mime = info.get("mime", "")
            if not is_valid_wikimedia_image(f"{title} {url}", mime, w, h):
                continue
            results.append(
                CollectedMediaItem(
                    media_type="image",
                    url=url,
                    thumbnail_url=_clean_wikimedia_url(info.get("thumburl") or url),
                    caption_vi=caption_vi,
                    author=artist,
                    license=license_name,
                    source_name="wikimedia",
                    source_page_url=page_url,
                    width=w,
                    height=h,
                )
            )
        else:
            duration = info.get("duration")
            if not _is_valid_audio_candidate(f"{title} {url}", duration):
                continue
            results.append(
                CollectedMediaItem(
                    media_type="audio",
                    url=url,
                    caption_vi=f"Tiếng kêu {caption_vi}",
                    author=artist,
                    license=license_name,
                    source_name="wikimedia",
                    source_page_url=page_url,
                )
            )
    return results


class WikimediaMediaProvider:
    """Tìm ảnh và âm thanh tiếng kêu từ Wikipedia & Wikimedia Commons."""

    async def fetch_images(
        self,
        client: httpx.AsyncClient,
        search_terms: list[str],
        caption_vi: str,
        limit: int = 4,
    ) -> list[CollectedMediaItem]:
        items: list[CollectedMediaItem] = []
        seen_urls: set[str] = set()

        for term in search_terms[:3]:
            if len(items) >= limit:
                break
            wiki_items = await _fetch_wikipedia_page_images(client, term, "en", caption_vi)
            for item in wiki_items:
                if item.url not in seen_urls:
                    seen_urls.add(item.url)
                    items.append(item)
                    if len(items) >= limit:
                        break

        if len(items) < limit and search_terms:
            commons_items = await _search_commons_files(
                client, search_terms[0], caption_vi, media_type="image"
            )
            for item in commons_items:
                if item.url not in seen_urls:
                    seen_urls.add(item.url)
                    items.append(item)
                    if len(items) >= limit:
                        break

        return items[:limit]

    async def fetch_audio(
        self,
        client: httpx.AsyncClient,
        scientific_name: str | None,
        english_name: str | None,
        caption_vi: str,
        limit: int = 2,
    ) -> list[CollectedMediaItem]:
        query = scientific_name or english_name
        if not query:
            return []
        clips = await _search_commons_files(client, query, caption_vi, media_type="audio")
        return clips[:limit]
