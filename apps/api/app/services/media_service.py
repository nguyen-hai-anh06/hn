import asyncio
import logging
from dataclasses import dataclass, field

import httpx

from app.providers.media.inaturalist import INaturalistMediaProvider
from app.providers.media.storage import (
    CollectedMediaItem,
    ExternalUrlStorageAdapter,
    MediaStorageAdapter,
)
from app.providers.media.unsplash import UnsplashMediaProvider
from app.providers.media.wikimedia import WikimediaMediaProvider
from app.providers.media.xenocanto import XenoCantoMediaProvider

logger = logging.getLogger("hn.media")

PROVIDER_TIMEOUT_SECONDS = 2.5
MAX_IMAGES = 5
MAX_AUDIO_CLIPS = 2


@dataclass(slots=True)
class AggregatedMedia:
    """Kết quả tổng hợp ảnh và âm thanh cho một loài vật."""

    images: list[CollectedMediaItem] = field(default_factory=list)
    audio_clips: list[CollectedMediaItem] = field(default_factory=list)


class MediaService:
    """Điều phối tìm ảnh và tiếng kêu loài vật song song từ các nguồn mở."""

    def __init__(
        self,
        wikimedia: WikimediaMediaProvider | None = None,
        inaturalist: INaturalistMediaProvider | None = None,
        unsplash: UnsplashMediaProvider | None = None,
        xenocanto: XenoCantoMediaProvider | None = None,
        storage: MediaStorageAdapter | None = None,
    ) -> None:
        self._wikimedia = wikimedia or WikimediaMediaProvider()
        self._inaturalist = inaturalist or INaturalistMediaProvider()
        self._unsplash = unsplash or UnsplashMediaProvider()
        self._xenocanto = xenocanto or XenoCantoMediaProvider()
        self._storage = storage or ExternalUrlStorageAdapter()

    async def _with_timeout(self, coro, label: str) -> list[CollectedMediaItem]:
        try:
            return await asyncio.wait_for(coro, timeout=PROVIDER_TIMEOUT_SECONDS)
        except TimeoutError:
            logger.warning("Media provider timeout: %s", label)
            return []
        except Exception as exc:
            logger.warning("Media provider error (%s): %s", label, exc)
            return []

    async def collect_for_animal(
        self,
        slug: str,
        canonical_name_vi: str,
        english_name: str | None = None,
        scientific_name: str | None = None,
        search_terms: list[str] | None = None,
        include_audio: bool = True,
        client: httpx.AsyncClient | None = None,
    ) -> AggregatedMedia:
        """Thu thập song song ảnh (1 chính + tối đa 4 phụ) và âm thanh (tối đa 2 clip)."""
        wiki_terms: list[str] = []
        for candidate in [
            *(search_terms or []),
            scientific_name or "",
            english_name or "",
        ]:
            clean = candidate.strip()
            if clean and clean not in wiki_terms:
                wiki_terms.append(clean)

        async def _run_with_client(http_client: httpx.AsyncClient) -> AggregatedMedia:
            tasks = [
                self._with_timeout(
                    self._wikimedia.fetch_images(http_client, wiki_terms, canonical_name_vi),
                    "wikimedia_images",
                ),
                self._with_timeout(
                    self._inaturalist.fetch_images(
                        http_client, scientific_name, english_name, canonical_name_vi
                    ),
                    "inaturalist_images",
                ),
            ]
            if include_audio:
                tasks.extend(
                    [
                        self._with_timeout(
                            self._wikimedia.fetch_audio(
                                http_client, scientific_name, english_name, canonical_name_vi
                            ),
                            "wikimedia_audio",
                        ),
                        self._with_timeout(
                            self._xenocanto.fetch_audio(
                                http_client, scientific_name, canonical_name_vi
                            ),
                            "xenocanto_audio",
                        ),
                    ]
                )

            results = await asyncio.gather(*tasks)
            wiki_imgs = results[0]
            inat_imgs = results[1]
            raw_audio = (results[2] + results[3]) if include_audio else []

            dedup_images: list[CollectedMediaItem] = []
            seen_img_urls: set[str] = set()
            for item in [*wiki_imgs, *inat_imgs]:
                if item.url not in seen_img_urls:
                    seen_img_urls.add(item.url)
                    dedup_images.append(item)

            if len(dedup_images) < 3 and english_name:
                unsplash_imgs = await self._with_timeout(
                    self._unsplash.fetch_images(http_client, english_name, canonical_name_vi),
                    "unsplash_images",
                )
                for item in unsplash_imgs:
                    if item.url not in seen_img_urls:
                        seen_img_urls.add(item.url)
                        dedup_images.append(item)

            final_images: list[CollectedMediaItem] = []
            for idx, img in enumerate(dedup_images[:MAX_IMAGES]):
                stored = await self._storage.store(img, slug)
                stored.sort_order = idx
                final_images.append(stored)

            dedup_audio: list[CollectedMediaItem] = []
            seen_audio_urls: set[str] = set()
            for idx, clip in enumerate(raw_audio):
                if clip.url in seen_audio_urls:
                    continue
                seen_audio_urls.add(clip.url)
                stored = await self._storage.store(clip, slug)
                stored.sort_order = idx
                dedup_audio.append(stored)
                if len(dedup_audio) >= MAX_AUDIO_CLIPS:
                    break

            return AggregatedMedia(images=final_images, audio_clips=dedup_audio)

        if client is not None:
            return await _run_with_client(client)

        async with httpx.AsyncClient(follow_redirects=True) as new_client:
            return await _run_with_client(new_client)
