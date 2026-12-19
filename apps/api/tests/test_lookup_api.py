import uuid
from types import SimpleNamespace
from typing import Any

from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.api.v1.animals import get_lookup_service
from app.api.v1.animals import router as animals_router
from app.core.config import get_settings
from app.core.exceptions import AppException, app_exception_handler
from app.db.session import get_db
from app.providers.ai.base import AIProvider
from app.providers.media.storage import CollectedMediaItem
from app.schemas.ai import AnimalResolutionSchema, RegionalAlias, TranscriptionResult
from app.services.lookup_service import AnimalLookupService
from app.services.media_service import AggregatedMedia
from tests.test_rate_limit import FakeRedisForCore


class FakeAIProvider(AIProvider):
    """Fake AIProvider giả lập đủ 5 entity_type mà không gọi Gemini API thật."""

    def __init__(self) -> None:
        self.resolve_calls = 0

    async def resolve_animal(
        self,
        query: str,
        source_lang: str = "auto",
    ) -> AnimalResolutionSchema:
        self.resolve_calls += 1
        q_low = query.lower().strip()
        if "bàn" in q_low or "table" in q_low:
            return AnimalResolutionSchema(
                entity_type="non_animal",
                detected_lang="vi",
                rejection_message_vi='"Cái bàn" không phải là tên một loài vật.',
            )
        if "rồng" in q_low:
            return AnimalResolutionSchema(
                entity_type="mythical_creature",
                detected_lang="vi",
                canonical_name_vi="Con rồng",
                slug="con-rong",
                english_name="Dragon",
                conservation_status="MYTHICAL",
                short_description_vi=(
                    "Rồng là sinh vật thần thoại trong văn hóa dân gian, "
                    "không tồn tại ngoài tự nhiên."
                ),
                fun_fact_vi="Rồng Việt Nam uốn lượn không cánh.",
                wikimedia_search_terms=["Vietnamese dragon"],
            )
        if "khủng long" in q_low:
            return AnimalResolutionSchema(
                entity_type="extinct_animal",
                detected_lang="vi",
                canonical_name_vi="Khủng long bạo chúa",
                slug="khung-long-bao-chua",
                english_name="Tyrannosaurus rex",
                scientific_name="Tyrannosaurus rex",
                conservation_status="EX",
                short_description_vi=(
                    "Khủng long bạo chúa đã tuyệt chủng cách đây khoảng 66 triệu năm."
                ),
                fun_fact_vi="Răng khủng long bạo chúa dài như quả chuối.",
            )
        return AnimalResolutionSchema(
            entity_type="extant_animal",
            detected_lang="en" if q_low == "capybara" else "vi",
            canonical_name_vi="Chuột lang nước Capybara",
            slug="chuot-lang-nuoc",
            english_name="Capybara",
            scientific_name="Hydrochoerus hydrochaeris",
            regional_aliases=[RegionalAlias(text="Chuột lang nước", region="standard")],
            taxonomy_class_vi="Động vật có vú",
            habitat_vi="Đầm lầy Nam Mỹ",
            diet_vi="Ăn cỏ",
            conservation_status="LC",
            short_description_vi="Capybara là loài gặm nhấm lớn nhất thế giới và rất hiền lành.",
            fun_fact_vi="Capybara bơi lội rất giỏi.",
            wikimedia_search_terms=["Hydrochoerus hydrochaeris"],
        )

    async def transcribe_audio(
        self,
        audio_bytes: bytes,
        mime_type: str,
        hint_lang: str = "auto",
    ) -> TranscriptionResult:
        return TranscriptionResult(text="con sao la", detected_lang="vi", confidence=0.95)


class FakeMediaService:
    async def collect_for_animal(self, **_kwargs: Any) -> AggregatedMedia:
        return AggregatedMedia(
            images=[
                CollectedMediaItem(
                    media_type="image",
                    url="https://upload.wikimedia.org/fake-animal.jpg",
                    thumbnail_url="https://upload.wikimedia.org/fake-animal-thumb.jpg",
                    caption_vi="Ảnh minh họa",
                    author="Test Photographer",
                    license="CC BY-SA 4.0",
                    source_name="wikimedia",
                    source_page_url="https://commons.wikimedia.org/wiki/File:Fake.jpg",
                    width=1200,
                    height=800,
                    sort_order=0,
                )
            ],
            audio_clips=[],
        )


class _ScalarResult:
    def __init__(self, items: list[Any]) -> None:
        self._items = items

    def scalar_one_or_none(self) -> Any | None:
        return self._items[0] if self._items else None

    def scalars(self) -> "_ScalarResult":
        return self

    def all(self) -> list[Any]:
        return self._items


class _InMemoryDB:
    """Fake AsyncSession lưu danh sách Animal trong bộ nhớ để test Cold/Fast path."""

    def __init__(self, initial_animals: list[Any] | None = None) -> None:
        self.animals: list[Any] = list(initial_animals or [])
        self._pending: list[Any] = []

    def add(self, obj: Any) -> None:
        self._pending.append(obj)

    async def flush(self) -> None:
        from app.db.models import Animal, AnimalAlias, AnimalMedia, AnimalRelation

        for obj in list(self._pending):
            if isinstance(obj, Animal):
                if getattr(obj, "id", None) is None:
                    obj.id = uuid.uuid4()
                if not hasattr(obj, "aliases") or obj.aliases is None:
                    obj.aliases = []
                if not hasattr(obj, "media") or obj.media is None:
                    obj.media = []
                if not hasattr(obj, "relations") or obj.relations is None:
                    obj.relations = []
                if obj not in self.animals:
                    self.animals.append(obj)
            elif isinstance(obj, AnimalAlias):
                for a in self.animals:
                    if a.id == obj.animal_id:
                        a.aliases.append(obj)
            elif isinstance(obj, AnimalMedia):
                for a in self.animals:
                    if a.id == obj.animal_id:
                        a.media.append(obj)
            elif isinstance(obj, AnimalRelation):
                for a in self.animals:
                    if a.id == obj.animal_id:
                        a.relations.append(obj)
        self._pending.clear()

    async def commit(self) -> None:
        await self.flush()

    async def refresh(self, _obj: Any) -> None:
        return None

    async def execute(self, stmt: Any) -> _ScalarResult:
        sql_str = str(stmt)
        params = stmt.compile().params

        # Random / Featured queries
        if "ORDER BY" in sql_str and "random()" in sql_str:
            candidates = [
                a for a in self.animals if a.entity_type not in ("generic_group", "non_animal")
            ]
            return _ScalarResult(candidates[:1])
        if "is_vietnam_endemic DESC" in sql_str and "JOIN" not in sql_str:
            candidates = sorted(
                [
                    a
                    for a in self.animals
                    if a.entity_type != "generic_group" and a.primary_image_url
                ],
                key=lambda a: (a.is_vietnam_endemic, a.is_curated, a.search_count),
                reverse=True,
            )
            return _ScalarResult(candidates)

        # Lookup by id
        if "animals.id =" in sql_str and "JOIN" not in sql_str:
            id_val = next((v for k, v in params.items() if "id" in k), None)
            matches = [a for a in self.animals if a.id == id_val]
            return _ScalarResult(matches)

        # Lookup by slug
        if "animals.slug =" in sql_str and "JOIN" not in sql_str:
            slug_val = next((v for k, v in params.items() if "slug" in k), None)
            matches = [a for a in self.animals if a.slug == slug_val]
            return _ScalarResult(matches)

        # Exact alias lookup
        if "JOIN animal_aliases" in sql_str and "similarity" not in sql_str:
            for val in params.values():
                targets = val if isinstance(val, list | tuple) else [val]
                for a in self.animals:
                    for al in a.aliases:
                        if al.alias_normalized in targets:
                            return _ScalarResult([a])
            return _ScalarResult([])

        # Fuzzy / duplicate checks
        if "lower(animals.scientific_name)" in sql_str or "animals.slug =" in sql_str:
            slug_val = next((v for k, v in params.items() if "slug" in k), None)
            sci_val = next(
                (v for k, v in params.items() if "lower" in k or "scientific" in k), None
            )
            for a in self.animals:
                if slug_val and a.slug == slug_val:
                    return _ScalarResult([a])
                if (
                    sci_val
                    and a.scientific_name
                    and a.scientific_name.lower() == str(sci_val).lower()
                ):
                    return _ScalarResult([a])
            return _ScalarResult([])

        return _ScalarResult([])


def _make_sample_pig() -> Any:
    pig_id = uuid.uuid4()
    return SimpleNamespace(
        id=pig_id,
        slug="lon-nha",
        canonical_name_vi="Lợn nhà",
        english_name="Domestic pig",
        scientific_name="Sus scrofa domesticus",
        entity_type="extant_animal",
        taxonomy_class_vi="Động vật có vú",
        habitat_vi="Trang trại & làng quê",
        diet_vi="Ăn tạp",
        conservation_status="DOMESTIC",
        is_vietnam_endemic=False,
        short_description_vi="Lợn nhà là vật nuôi quen thuộc tại Việt Nam.",
        fun_fact_vi="Lợn có trí nhớ rất tốt.",
        primary_image_url="https://upload.wikimedia.org/pig.jpg",
        is_curated=True,
        search_count=5,
        aliases=[
            SimpleNamespace(
                alias_text="Lợn",
                alias_normalized="lon",
                lang="vi",
                region="north",
                is_primary=False,
            ),
            SimpleNamespace(
                alias_text="Heo",
                alias_normalized="heo",
                lang="vi",
                region="south",
                is_primary=False,
            ),
            SimpleNamespace(
                alias_text="Lợn nhà",
                alias_normalized="lon nha",
                lang="vi",
                region="standard",
                is_primary=True,
            ),
        ],
        media=[
            SimpleNamespace(
                media_type="image",
                url="https://upload.wikimedia.org/pig.jpg",
                thumbnail_url="https://upload.wikimedia.org/pig-thumb.jpg",
                caption_vi="Lợn nhà",
                author="Photographer",
                license="CC BY-SA 4.0",
                source_name="wikimedia",
                source_page_url="https://commons.wikimedia.org/wiki/File:Pig.jpg",
                sort_order=0,
                is_verified=True,
            )
        ],
        relations=[],
    )


def _create_test_app(
    fake_db: _InMemoryDB,
    fake_redis: FakeRedisForCore,
    fake_ai: FakeAIProvider,
) -> FastAPI:
    app = FastAPI()
    app.state.redis = fake_redis
    app.add_exception_handler(AppException, app_exception_handler)  # type: ignore[arg-type]
    app.include_router(animals_router, prefix="/api/v1")
    app.dependency_overrides[get_db] = lambda: fake_db
    service = AnimalLookupService(ai_provider=fake_ai, media_service=FakeMediaService())  # type: ignore[arg-type]
    app.dependency_overrides[get_lookup_service] = lambda: service
    return app


async def test_lookup_dialect_hits_db_without_calling_ai_then_hits_redis(monkeypatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "false")
    get_settings.cache_clear()

    fake_db = _InMemoryDB([_make_sample_pig()])
    fake_redis = FakeRedisForCore()
    fake_ai = FakeAIProvider()
    app = _create_test_app(fake_db, fake_redis, fake_ai)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        r1 = await client.post("/api/v1/animals/lookup", json={"query": "con heo"})
        r2 = await client.post("/api/v1/animals/lookup", json={"query": "  Heo "})

    assert r1.status_code == 200
    body1 = r1.json()
    assert body1["result_type"] == "extant_animal"
    assert body1["cache_hit"] is False
    assert body1["animal"]["slug"] == "lon-nha"
    assert {a["region"] for a in body1["animal"]["regional_aliases"]} == {"north", "south"}
    assert fake_ai.resolve_calls == 0  # Không gọi Gemini cho loài có trong DB

    assert r2.status_code == 200
    assert r2.json()["cache_hit"] is True

    get_settings.cache_clear()


async def test_lookup_cold_path_calls_ai_saves_db_and_caches_subsequent_calls(monkeypatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "false")
    get_settings.cache_clear()

    fake_db = _InMemoryDB([_make_sample_pig()])
    fake_redis = FakeRedisForCore()
    fake_ai = FakeAIProvider()
    app = _create_test_app(fake_db, fake_redis, fake_ai)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        r1 = await client.post("/api/v1/animals/lookup", json={"query": "capybara"})
        r2 = await client.post("/api/v1/animals/lookup", json={"query": "capybara"})
        r_slug = await client.get("/api/v1/animals/chuot-lang-nuoc")

    assert r1.status_code == 200
    b1 = r1.json()
    assert b1["cache_hit"] is False
    assert b1["animal"]["slug"] == "chuot-lang-nuoc"
    assert len(b1["animal"]["images"]) == 1
    assert fake_ai.resolve_calls == 1

    assert r2.status_code == 200
    assert r2.json()["cache_hit"] is True
    assert fake_ai.resolve_calls == 1  # Lần 2 không gọi lại AI

    assert r_slug.status_code == 200
    assert r_slug.json()["canonical_name_vi"] == "Chuột lang nước Capybara"

    get_settings.cache_clear()


async def test_lookup_handles_non_animal_extinct_mythical_featured_random_and_404(
    monkeypatch,
) -> None:
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "false")
    get_settings.cache_clear()

    fake_db = _InMemoryDB([_make_sample_pig()])
    fake_redis = FakeRedisForCore()
    fake_ai = FakeAIProvider()
    app = _create_test_app(fake_db, fake_redis, fake_ai)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        r_non = await client.post("/api/v1/animals/lookup", json={"query": "cái bàn"})
        r_extinct = await client.post(
            "/api/v1/animals/lookup", json={"query": "khủng long bạo chúa"}
        )
        r_myth = await client.post("/api/v1/animals/lookup", json={"query": "con rồng"})
        r_feat = await client.get("/api/v1/animals/featured")
        r_rand = await client.get("/api/v1/animals/random")
        r_404 = await client.get("/api/v1/animals/khong-ton-tai")

    assert r_non.status_code == 200
    assert r_non.json()["result_type"] == "non_animal"
    assert r_non.json()["animal"] is None
    assert len(r_non.json()["suggestions"]) >= 1

    assert r_extinct.status_code == 200
    assert r_extinct.json()["result_type"] == "extinct_animal"
    assert r_extinct.json()["animal"]["badges"]["conservation_status"] == "EX"

    assert r_myth.status_code == 200
    assert r_myth.json()["result_type"] == "mythical_creature"
    assert r_myth.json()["animal"]["badges"]["conservation_status"] == "MYTHICAL"

    assert r_feat.status_code == 200
    assert len(r_feat.json()["items"]) >= 1

    assert r_rand.status_code == 200
    assert r_rand.json()["animal"] is not None

    assert r_404.status_code == 404
    assert r_404.json()["error"]["code"] == "NOT_FOUND"

    get_settings.cache_clear()


async def test_lookup_generic_group_returns_disambiguation_chips(monkeypatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "false")
    get_settings.cache_clear()

    pig = _make_sample_pig()
    generic_id = uuid.uuid4()
    generic_animal = SimpleNamespace(
        id=generic_id,
        slug="thu-nuoi",
        canonical_name_vi="Thú nuôi (Nhóm loài chung)",
        english_name="Livestock",
        scientific_name=None,
        entity_type="generic_group",
        taxonomy_class_vi="Động vật có vú",
        habitat_vi="Trang trại",
        diet_vi="Đa dạng",
        conservation_status="UNKNOWN",
        is_vietnam_endemic=False,
        short_description_vi="Nhóm các loài thú nuôi phổ biến.",
        fun_fact_vi="Vật nuôi gắn bó lâu đời với nông nghiệp.",
        primary_image_url="https://upload.wikimedia.org/pig.jpg",
        is_curated=True,
        search_count=1,
        aliases=[
            SimpleNamespace(
                alias_text="Thú nuôi",
                alias_normalized="thu nuoi",
                lang="vi",
                region="standard",
                is_primary=True,
            )
        ],
        media=[],
        relations=[SimpleNamespace(related_animal=pig, relation_type="example_species")],
    )

    fake_db = _InMemoryDB([pig, generic_animal])
    fake_redis = FakeRedisForCore()
    fake_ai = FakeAIProvider()
    app = _create_test_app(fake_db, fake_redis, fake_ai)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        resp = await client.post("/api/v1/animals/lookup", json={"query": "Thú nuôi"})

    assert resp.status_code == 200
    data = resp.json()
    assert data["result_type"] == "generic_group"
    assert len(data["animal"]["disambiguation_chips"]) == 1
    assert data["animal"]["disambiguation_chips"][0]["slug"] == "lon-nha"

    get_settings.cache_clear()
