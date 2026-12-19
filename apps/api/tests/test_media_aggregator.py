import httpx
import respx

from app.core.config import get_settings
from app.providers.media.wikimedia import is_valid_wikimedia_image
from app.services.media_service import MediaService


def test_wikimedia_image_filter_rejects_svg_maps_skulls_and_small_images() -> None:
    assert (
        is_valid_wikimedia_image("File:Saola_distribution_map.png", "image/png", 1200, 800)
        is False
    )
    assert is_valid_wikimedia_image("File:Tiger_icon.svg", "image/svg+xml", 1200, 800) is False
    assert is_valid_wikimedia_image("File:Elephant_skull.jpg", "image/jpeg", 1200, 800) is False
    assert is_valid_wikimedia_image("File:Tiny_frog.jpg", "image/jpeg", 320, 240) is False
    assert is_valid_wikimedia_image("File:Panoramic_banner.jpg", "image/jpeg", 2000, 400) is False
    assert (
        is_valid_wikimedia_image("File:Pseudoryx_nghetinhensis.jpg", "image/jpeg", 1200, 800)
        is True
    )


@respx.mock
async def test_media_service_filters_invalid_and_aggregates_sources(monkeypatch) -> None:
    monkeypatch.setenv("UNSPLASH_ACCESS_KEY", "test_unsplash_key")
    get_settings.cache_clear()

    respx.get("https://en.wikipedia.org/w/api.php").mock(
        return_value=httpx.Response(
            200,
            json={
                "query": {
                    "pages": {
                        "1": {
                            "pageimage": "Capybara_real.jpg",
                            "images": [
                                {"title": "File:Capybara_distribution_map.svg"},
                                {"title": "File:Capybara_skull.jpg"},
                            ],
                        }
                    }
                }
            },
        )
    )
    def _commons_handler(request: httpx.Request) -> httpx.Response:
        params = request.url.params
        if params.get("titles"):
            return httpx.Response(
                200,
                json={
                    "query": {
                        "pages": {
                            "10": {
                                "title": "File:Capybara_real.jpg",
                                "imageinfo": [
                                    {
                                        "url": "https://upload.wikimedia.org/wikipedia/commons/capybara.jpg",
                                        "thumburl": "https://upload.wikimedia.org/wikipedia/commons/thumb/capybara.jpg",
                                        "mime": "image/jpeg",
                                        "width": 1200,
                                        "height": 800,
                                        "descriptionurl": "https://commons.wikimedia.org/wiki/File:Capybara_real.jpg",
                                        "extmetadata": {
                                            "Artist": {"value": "<a>Wildlife Photographer</a>"},
                                            "LicenseShortName": {"value": "CC BY-SA 4.0"},
                                        },
                                    }
                                ],
                            }
                        }
                    }
                },
            )
        return httpx.Response(200, json={"query": {"pages": {}}})

    respx.get("https://commons.wikimedia.org/w/api.php").mock(side_effect=_commons_handler)
    respx.get("https://api.inaturalist.org/v1/taxa").mock(
        return_value=httpx.Response(
            200,
            json={
                "results": [
                    {
                        "id": 43804,
                        "default_photo": {
                            "large_url": "https://inaturalist-open-data.s3.amazonaws.com/photos/1/large.jpg",
                            "medium_url": "https://inaturalist-open-data.s3.amazonaws.com/photos/1/medium.jpg",
                            "attribution": "(c) Nature Lover",
                            "license_code": "cc-by",
                            "original_dimensions": {"width": 1000, "height": 750},
                        },
                        "taxon_photos": [
                            {
                                "photo": {
                                    "large_url": "https://inaturalist-open-data.s3.amazonaws.com/photos/2/large.jpg",
                                    "license_code": "all-rights-reserved",
                                    "original_dimensions": {"width": 1000, "height": 750},
                                }
                            }
                        ],
                    }
                ]
            },
        )
    )
    respx.get("https://api.unsplash.com/search/photos").mock(
        return_value=httpx.Response(
            200,
            json={
                "results": [
                    {
                        "urls": {
                            "regular": "https://images.unsplash.com/photo-capybara",
                            "small": "https://images.unsplash.com/photo-capybara?w=400",
                        },
                        "width": 1600,
                        "height": 1067,
                        "user": {"name": "Unsplash Author"},
                        "links": {"html": "https://unsplash.com/photos/abc"},
                    }
                ]
            },
        )
    )
    respx.get("https://xeno-canto.org/api/2/recordings").mock(
        return_value=httpx.Response(200, json={"recordings": []})
    )

    service = MediaService()
    result = await service.collect_for_animal(
        slug="chuot-lang-nuoc",
        canonical_name_vi="Chuột lang nước",
        english_name="Capybara",
        scientific_name="Hydrochoerus hydrochaeris",
    )

    assert len(result.images) == 3
    assert [img.source_name for img in result.images] == ["wikimedia", "inaturalist", "unsplash"]
    assert result.images[0].author == "Wildlife Photographer"
    assert result.images[0].license == "CC BY-SA 4.0"

    get_settings.cache_clear()


@respx.mock
async def test_media_service_graceful_degradation_when_providers_fail(monkeypatch) -> None:
    monkeypatch.setenv("UNSPLASH_ACCESS_KEY", "")
    get_settings.cache_clear()

    # Wikimedia HTTP 500 & Xeno-canto Timeout -> iNaturalist vẫn trả ảnh bình thường
    respx.get("https://en.wikipedia.org/w/api.php").mock(return_value=httpx.Response(500))
    respx.get("https://commons.wikimedia.org/w/api.php").mock(return_value=httpx.Response(500))
    respx.get("https://xeno-canto.org/api/2/recordings").mock(
        side_effect=httpx.TimeoutException("Timed out")
    )
    respx.get("https://api.inaturalist.org/v1/taxa").mock(
        return_value=httpx.Response(
            200,
            json={
                "results": [
                    {
                        "id": 999,
                        "default_photo": {
                            "large_url": "https://inaturalist-open-data.s3.amazonaws.com/photos/999/large.jpg",
                            "medium_url": "https://inaturalist-open-data.s3.amazonaws.com/photos/999/medium.jpg",
                            "attribution": "Field Observer",
                            "license_code": "cc0",
                            "original_dimensions": {"width": 1200, "height": 900},
                        },
                    }
                ]
            },
        )
    )

    service = MediaService()
    result = await service.collect_for_animal(
        slug="sao-la",
        canonical_name_vi="Sao la",
        english_name="Saola",
        scientific_name="Pseudoryx nghetinhensis",
    )

    assert len(result.images) == 1
    assert result.images[0].source_name == "inaturalist"
    assert result.audio_clips == []

    get_settings.cache_clear()
