import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from httpx import ASGITransport, AsyncClient
from sqlalchemy import Delete

from app.core.config import get_settings
from app.db.models import (
    Animal,
    AnimalAlias,
    AnimalMedia,
    AnimalReport,
    MagicLinkToken,
    User,
    UserFavorite,
    UserHistory,
)
from app.db.session import get_db
from app.main import app
from tests.test_rate_limit import FakeRedisForCore


class _FakeResult:
    def __init__(self, rows: list[Any]) -> None:
        self._rows = rows

    def scalar_one_or_none(self) -> Any | None:
        return self._rows[0] if self._rows else None

    def scalar_one(self) -> Any:
        return self._rows[0]

    def scalars(self) -> "_FakeResult":
        return self

    def all(self) -> list[Any]:
        return self._rows


class _Phase6InMemoryDB:
    """Fake AsyncSession mô phỏng đủ các bảng User/Vault/Report/Animal cho test API v2."""

    def __init__(self, animals: list[Animal] | None = None) -> None:
        self.users: list[User] = []
        self.tokens: list[MagicLinkToken] = []
        self.animals: list[Animal] = list(animals or [])
        self.favorites: list[UserFavorite] = []
        self.history: list[UserHistory] = []
        self.reports: list[AnimalReport] = []
        self._pending: list[Any] = []

    def add(self, obj: Any) -> None:
        self._pending.append(obj)

    def _hydrate(self, obj: Any) -> None:
        now = datetime.now(UTC)
        if getattr(obj, "id", None) is None and hasattr(obj, "id"):
            obj.id = uuid.uuid4()
        if hasattr(obj, "created_at") and getattr(obj, "created_at", None) is None:
            obj.created_at = now

        if isinstance(obj, User):
            if obj.role is None:
                obj.role = "user"
            if obj.auth_provider is None:
                obj.auth_provider = "magic_link"
            if obj.is_active is None:
                obj.is_active = True
            if obj not in self.users:
                self.users.append(obj)
        elif isinstance(obj, MagicLinkToken):
            if obj not in self.tokens:
                self.tokens.append(obj)
        elif isinstance(obj, Animal):
            if obj.aliases is None:
                obj.aliases = []
            if obj.media is None:
                obj.media = []
            if obj.relations is None:
                obj.relations = []
            for m in obj.media:
                if getattr(m, "id", None) is None:
                    m.id = uuid.uuid4()
                m.animal_id = obj.id
            if obj not in self.animals:
                self.animals.append(obj)
        elif isinstance(obj, UserFavorite):
            if getattr(obj, "saved_at", None) is None:
                obj.saved_at = now
            obj.animal = next((a for a in self.animals if a.id == obj.animal_id), None)  # type: ignore[assignment]
            if obj not in self.favorites:
                self.favorites.append(obj)
        elif isinstance(obj, UserHistory):
            if getattr(obj, "viewed_at", None) is None:
                obj.viewed_at = now
            obj.animal = next((a for a in self.animals if a.id == obj.animal_id), None)  # type: ignore[assignment]
            if obj not in self.history:
                self.history.append(obj)
        elif isinstance(obj, AnimalReport):
            if getattr(obj, "status", None) is None:
                obj.status = "open"
            obj.animal = next((a for a in self.animals if a.id == obj.animal_id), None)  # type: ignore[assignment]
            if obj not in self.reports:
                self.reports.append(obj)

    async def flush(self) -> None:
        for obj in list(self._pending):
            self._hydrate(obj)
        self._pending.clear()

    async def commit(self) -> None:
        await self.flush()

    async def refresh(self, obj: Any) -> None:
        self._hydrate(obj)

    async def execute(self, stmt: Any) -> _FakeResult:
        await self.flush()
        sql = str(stmt)
        params = stmt.compile().params

        if isinstance(stmt, Delete):
            if "user_favorites" in sql:
                uid = next((v for k, v in params.items() if "user_id" in k), None)
                aid = next((v for k, v in params.items() if "animal_id" in k), None)
                if isinstance(aid, (list, tuple, set)):
                    self.favorites = [
                        f for f in self.favorites if not (f.user_id == uid and f.animal_id in aid)
                    ]
                elif aid is not None:
                    self.favorites = [
                        f for f in self.favorites if not (f.user_id == uid and f.animal_id == aid)
                    ]
                else:
                    self.favorites = [f for f in self.favorites if f.user_id != uid]
            elif "user_history" in sql:
                uid = next((v for k, v in params.items() if "user_id" in k), None)
                aid = next((v for k, v in params.items() if "animal_id" in k), None)
                if isinstance(aid, (list, tuple, set)):
                    self.history = [
                        h for h in self.history if not (h.user_id == uid and h.animal_id in aid)
                    ]
                elif aid is not None:
                    self.history = [
                        h for h in self.history if not (h.user_id == uid and h.animal_id == aid)
                    ]
                else:
                    self.history = [h for h in self.history if h.user_id != uid]
            return _FakeResult([])

        if "SELECT magic_link_tokens" in sql:
            thash = next((v for k, v in params.items() if "token_hash" in k), None)
            return _FakeResult([t for t in self.tokens if t.token_hash == thash])

        if "SELECT users.id, users.email" in sql and "users.display_name" not in sql:
            ids = next((v for v in params.values() if isinstance(v, (list, tuple, set))), [])
            return _FakeResult([(u.id, u.email) for u in self.users if u.id in ids])

        if "SELECT users." in sql:
            uid = next((v for k, v in params.items() if "id" in k), None)
            if uid is not None:
                return _FakeResult([u for u in self.users if u.id == uid])
            email = next((v for k, v in params.items() if "email" in k), None)
            gsub = next((v for k, v in params.items() if "google_sub" in k), None)
            return _FakeResult(
                [u for u in self.users if u.email == email or (gsub and u.google_sub == gsub)]
            )

        if "SELECT count(animal_reports.id)" in sql:
            status_val = next((v for k, v in params.items() if "status" in k), None)
            items = [
                r for r in self.reports if (status_val is None or r.status == status_val)
            ]
            return _FakeResult([len(items)])

        if "SELECT animal_reports.animal_id, count(animal_reports.id)" in sql:
            counts: dict[uuid.UUID, int] = {}
            for r in self.reports:
                if r.status == "open":
                    counts[r.animal_id] = counts.get(r.animal_id, 0) + 1
            return _FakeResult(list(counts.items()))

        if "SELECT animal_reports." in sql:
            rid = next((v for k, v in params.items() if "id" in k), None)
            if rid is not None:
                return _FakeResult([r for r in self.reports if r.id == rid])
            status_val = next((v for k, v in params.items() if "status" in k), None)
            items = sorted(
                [r for r in self.reports if (status_val is None or r.status == status_val)],
                key=lambda r: r.created_at,
                reverse=True,
            )
            return _FakeResult(items)

        if "SELECT user_favorites.animal_id" in sql:
            uid = next((v for k, v in params.items() if "user_id" in k), None)
            sorted_fav = sorted(
                [f for f in self.favorites if f.user_id == uid],
                key=lambda f: f.saved_at,
                reverse=True,
            )
            offset_val = int(next((v for k, v in params.items() if "param" in k), 0))
            return _FakeResult([f.animal_id for f in sorted_fav[offset_val:]])

        if "SELECT user_favorites." in sql:
            uid = next((v for k, v in params.items() if "user_id" in k), None)
            aid = next((v for k, v in params.items() if "animal_id" in k), None)
            rows = [
                f
                for f in self.favorites
                if f.user_id == uid and (aid is None or f.animal_id == aid)
            ]
            rows.sort(key=lambda f: f.saved_at, reverse=True)
            return _FakeResult(rows)

        if "SELECT user_history.animal_id" in sql:
            uid = next((v for k, v in params.items() if "user_id" in k), None)
            sorted_hist = sorted(
                [h for h in self.history if h.user_id == uid],
                key=lambda h: h.viewed_at,
                reverse=True,
            )
            offset_val = int(next((v for k, v in params.items() if "param" in k), 0))
            return _FakeResult([h.animal_id for h in sorted_hist[offset_val:]])

        if "SELECT user_history." in sql:
            uid = next((v for k, v in params.items() if "user_id" in k), None)
            aid = next((v for k, v in params.items() if "animal_id" in k), None)
            rows = [
                h
                for h in self.history
                if h.user_id == uid and (aid is None or h.animal_id == aid)
            ]
            rows.sort(key=lambda h: h.viewed_at, reverse=True)
            return _FakeResult(rows)

        if "SELECT count(animals.id)" in sql:
            q_pat = next((v for v in params.values() if isinstance(v, str) and "%" in v), None)
            if q_pat:
                needle = q_pat.strip("%").lower()
                matches = [
                    a
                    for a in self.animals
                    if needle in a.canonical_name_vi.lower()
                    or needle in a.slug.lower()
                    or (a.english_name and needle in a.english_name.lower())
                    or (a.scientific_name and needle in a.scientific_name.lower())
                ]
                return _FakeResult([len(matches)])
            return _FakeResult([len(self.animals)])

        if "SELECT animals." in sql:
            slug_val = next((v for k, v in params.items() if "slug" in k), None)
            if isinstance(slug_val, (list, tuple, set)):
                return _FakeResult([a for a in self.animals if a.slug in slug_val])
            if slug_val is not None:
                return _FakeResult([a for a in self.animals if a.slug == slug_val])
            q_pat = next((v for v in params.values() if isinstance(v, str) and "%" in v), None)
            if q_pat:
                needle = q_pat.strip("%").lower()
                return _FakeResult(
                    [
                        a
                        for a in self.animals
                        if needle in a.canonical_name_vi.lower()
                        or needle in a.slug.lower()
                        or (a.english_name and needle in a.english_name.lower())
                        or (a.scientific_name and needle in a.scientific_name.lower())
                    ]
                )
            return _FakeResult(self.animals)

        return _FakeResult([])


def _build_seed_animal() -> Animal:
    animal_id = uuid.uuid4()
    m1 = AnimalMedia(
        id=uuid.uuid4(),
        animal_id=animal_id,
        media_type="image",
        url="https://upload.wikimedia.org/sao-la-1.jpg",
        thumbnail_url="https://upload.wikimedia.org/sao-la-1-thumb.jpg",
        caption_vi="Ảnh Sao la 1",
        source_name="wikimedia",
        sort_order=0,
        is_verified=True,
    )
    m2 = AnimalMedia(
        id=uuid.uuid4(),
        animal_id=animal_id,
        media_type="image",
        url="https://upload.wikimedia.org/sao-la-2.jpg",
        thumbnail_url="https://upload.wikimedia.org/sao-la-2-thumb.jpg",
        caption_vi="Ảnh Sao la 2",
        source_name="wikimedia",
        sort_order=1,
        is_verified=True,
    )
    alias1 = AnimalAlias(
        id=uuid.uuid4(),
        animal_id=animal_id,
        alias_text="Kỳ lân châu Á",
        alias_normalized="ky lan chau a",
        lang="vi",
        region="standard",
        is_primary=False,
    )
    return Animal(
        id=animal_id,
        slug="sao-la",
        canonical_name_vi="Sao la",
        english_name="Saola",
        scientific_name="Pseudoryx nghetinhensis",
        entity_type="extant_animal",
        taxonomy_class_vi="Thú (Mammalia)",
        habitat_vi="Rừng rậm Trường Sơn",
        diet_vi="Ăn lá",
        conservation_status="CR",
        is_vietnam_endemic=True,
        is_curated=True,
        short_description_vi="Mô tả cũ",
        fun_fact_vi="Thú quý hiếm",
        primary_image_url=m1.url,
        search_count=5,
        aliases=[alias1],
        media=[m1, m2],
        relations=[],
    )


async def test_magic_link_auth_google_oauth_and_vault_sync_flow(monkeypatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "false")
    monkeypatch.setenv("ADMIN_EMAILS", "admin@hn.app")
    monkeypatch.setenv("GOOGLE_OAUTH_CLIENT_ID", "test-google-client-id")
    monkeypatch.setenv("AUTH_DEV_EXPOSE_MAGIC_LINK", "true")
    monkeypatch.setenv("SMTP_HOST", "")
    get_settings.cache_clear()

    sao_la = _build_seed_animal()
    fake_db = _Phase6InMemoryDB(animals=[sao_la])
    fake_redis = FakeRedisForCore()

    # Google ID token verifier mock
    monkeypatch.setattr(
        "app.services.auth_service.google_id_token.verify_oauth2_token",
        lambda token, _req, _aud: {
            "email": "googleuser@hn.app",
            "sub": "google-sub-123",
            "email_verified": True,
            "name": "Google User",
            "picture": "https://lh3.googleusercontent.com/avatar.png",
        }
        if token == "valid-google-id-token-payload-long-enough"
        else (_ for _ in ()).throw(ValueError("bad token")),
    )

    prev_redis = getattr(app.state, "redis", None)
    app.state.redis = fake_redis
    app.dependency_overrides[get_db] = lambda: fake_db

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # 1. Unauthenticated /auth/me & /vault -> 401
            r_unauth = await client.get("/api/v1/auth/me")
            assert r_unauth.status_code == 401

            # 2. Request Magic Link for normal user
            r_magic = await client.post(
                "/api/v1/auth/magic-link",
                json={"email": "user@hn.app", "next_path": "/"},
            )
            assert r_magic.status_code == 200
            magic_body = r_magic.json()
            assert magic_body["sent"] is True
            token = magic_body["dev_magic_token"]
            assert token and len(token) >= 16

            # 3. Verify Magic Link -> gets Bearer JWT & user
            r_verify = await client.post("/api/v1/auth/verify", json={"token": token})
            assert r_verify.status_code == 200
            auth_data = r_verify.json()
            jwt_token = auth_data["access_token"]
            assert auth_data["user"]["email"] == "user@hn.app"
            assert auth_data["user"]["role"] == "user"

            # Reuse same single-use Magic Link token -> 401
            r_reuse = await client.post("/api/v1/auth/verify", json={"token": token})
            assert r_reuse.status_code == 401

            headers = {"Authorization": f"Bearer {jwt_token}"}
            r_me = await client.get("/api/v1/auth/me", headers=headers)
            assert r_me.status_code == 200
            assert r_me.json()["email"] == "user@hn.app"

            # 4. Sync localStorage history & favorites to cloud vault
            now_ms = int(datetime.now(UTC).timestamp() * 1000)
            r_sync = await client.post(
                "/api/v1/vault/sync",
                headers=headers,
                json={
                    "history": [{"slug": "sao-la", "saved_at": now_ms}],
                    "favorites": [{"slug": "sao-la", "saved_at": now_ms}],
                },
            )
            assert r_sync.status_code == 200
            vault = r_sync.json()
            assert len(vault["history"]) == 1
            assert len(vault["favorites"]) == 1
            assert vault["favorites"][0]["slug"] == "sao-la"

            # Single-item upsert & delete favorite/history endpoints
            r_add_fav = await client.post("/api/v1/vault/favorites/sao-la", headers=headers)
            assert r_add_fav.status_code == 200
            assert r_add_fav.json()["slug"] == "sao-la"

            r_add_hist = await client.post("/api/v1/vault/history/sao-la", headers=headers)
            assert r_add_hist.status_code == 200
            assert r_add_hist.json()["slug"] == "sao-la"

            # Delete favorite & history via endpoints
            r_del_fav = await client.delete("/api/v1/vault/favorites/sao-la", headers=headers)
            assert r_del_fav.status_code == 200
            r_get_vault = await client.get("/api/v1/vault", headers=headers)
            assert r_get_vault.json()["favorites"] == []

            r_del_hist = await client.delete("/api/v1/vault/history/sao-la", headers=headers)
            assert r_del_hist.status_code == 200

            r_clear_hist = await client.delete("/api/v1/vault/history", headers=headers)
            assert r_clear_hist.status_code == 200
            assert (await client.get("/api/v1/vault", headers=headers)).json()["history"] == []

            # 5. Normal user accessing Admin route -> 403 Forbidden
            r_forbidden = await client.get("/api/v1/admin/reports", headers=headers)
            assert r_forbidden.status_code == 403

            # 6. Google OAuth sign-in creates Google user
            r_google = await client.post(
                "/api/v1/auth/google",
                json={"id_token": "valid-google-id-token-payload-long-enough"},
            )
            assert r_google.status_code == 200
            assert r_google.json()["user"]["auth_provider"] == "google"
            assert r_google.json()["user"]["display_name"] == "Google User"
    finally:
        app.dependency_overrides.clear()
        app.state.redis = prev_redis
        get_settings.cache_clear()


async def test_report_issue_and_admin_cms_workflow_clears_redis(monkeypatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "false")
    monkeypatch.setenv("ADMIN_EMAILS", "admin@hn.app")
    monkeypatch.setenv("AUTH_DEV_EXPOSE_MAGIC_LINK", "true")
    monkeypatch.setenv("SMTP_HOST", "")
    get_settings.cache_clear()

    sao_la = _build_seed_animal()
    second_media_id = str(sao_la.media[1].id)
    fake_db = _Phase6InMemoryDB(animals=[sao_la])
    fake_redis = FakeRedisForCore()
    await fake_redis.set("hn:animal:sao-la", '{"cached": true}')
    await fake_redis.set("hn:lookup:vi:sao la", '{"cached": true}')
    await fake_redis.set("hn:featured:vn:8", '{"cached": true}')

    prev_redis = getattr(app.state, "redis", None)
    app.state.redis = fake_redis
    app.dependency_overrides[get_db] = lambda: fake_db

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # Anonymous user reports broken image on /animals/sao-la/report
            r_report = await client.post(
                "/api/v1/animals/sao-la/report",
                json={"reason": "wrong_image", "note": "Ảnh chưa rõ sừng Sao la"},
            )
            assert r_report.status_code == 200
            report_id = r_report.json()["id"]
            assert r_report.json()["status"] == "open"

            # Admin login via Magic Link (promoted via ADMIN_EMAILS)
            r_magic = await client.post(
                "/api/v1/auth/magic-link",
                json={"email": "admin@hn.app"},
            )
            admin_token = r_magic.json()["dev_magic_token"]
            r_verify = await client.post("/api/v1/auth/verify", json={"token": admin_token})
            assert r_verify.json()["user"]["role"] == "admin"
            admin_headers = {"Authorization": f"Bearer {r_verify.json()['access_token']}"}

            # List reports
            r_list_rep = await client.get(
                "/api/v1/admin/reports?status=open",
                headers=admin_headers,
            )
            assert r_list_rep.status_code == 200
            assert r_list_rep.json()["total"] == 1
            assert r_list_rep.json()["items"][0]["animal_slug"] == "sao-la"

            # Resolve report
            r_patch_rep = await client.patch(
                f"/api/v1/admin/reports/{report_id}",
                headers=admin_headers,
                json={"status": "resolved"},
            )
            assert r_patch_rep.status_code == 200

            # Edit description + pin second media as primary image
            r_patch_animal = await client.patch(
                "/api/v1/admin/animals/sao-la",
                headers=admin_headers,
                json={
                    "short_description_vi": "Mô tả chuẩn đã cập nhật bởi Admin.",
                    "pinned_media_id": second_media_id,
                    "regional_aliases": [{"text": "Kỳ lân châu Á", "region": "standard"}],
                },
            )
            assert r_patch_animal.status_code == 200
            updated = r_patch_animal.json()
            assert updated["short_description_vi"] == "Mô tả chuẩn đã cập nhật bởi Admin."
            assert updated["primary_image_url"] == "https://upload.wikimedia.org/sao-la-2.jpg"

            # Redis cache must be invalidated automatically after PATCH
            assert await fake_redis.get("hn:animal:sao-la") is None
            assert await fake_redis.get("hn:lookup:vi:sao la") is None
            assert await fake_redis.get("hn:featured:vn:8") is None

            # Quick-create a new Vietnam endemic animal via Admin CMS
            r_create = await client.post(
                "/api/v1/admin/animals",
                headers=admin_headers,
                json={
                    "canonical_name_vi": "Voọc Cát Bà",
                    "english_name": "Cat Ba langur",
                    "scientific_name": "Trachypithecus poliocephalus",
                    "conservation_status": "CR",
                    "is_vietnam_endemic": True,
                    "primary_image_url": "https://upload.wikimedia.org/vooc-cat-ba.jpg",
                },
            )
            assert r_create.status_code == 200
            created = r_create.json()
            assert created["slug"] == "vooc-cat-ba"
            assert created["is_vietnam_endemic"] is True

            # Search admin animals list & inspect single animal detail
            r_search = await client.get("/api/v1/admin/animals?q=Voọc", headers=admin_headers)
            assert r_search.status_code == 200
            assert r_search.json()["total"] == 1

            r_detail = await client.get("/api/v1/admin/animals/vooc-cat-ba", headers=admin_headers)
            assert r_detail.status_code == 200
            assert r_detail.json()["canonical_name_vi"] == "Voọc Cát Bà"

            # Explicit cache invalidate endpoint
            await fake_redis.set("hn:animal:sao-la", '{"stale": true}')
            r_inv = await client.post(
                "/api/v1/admin/cache/invalidate/sao-la", headers=admin_headers
            )
            assert r_inv.status_code == 200
            assert r_inv.json()["invalidated_keys"] >= 1
            assert await fake_redis.get("hn:animal:sao-la") is None
    finally:
        app.dependency_overrides.clear()
        app.state.redis = prev_redis
        get_settings.cache_clear()


async def test_expired_magic_link_token_rejected(monkeypatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "false")
    get_settings.cache_clear()

    fake_db = _Phase6InMemoryDB()
    from app.services.auth_service import _hash_token

    fake_db.tokens.append(
        MagicLinkToken(
            id=uuid.uuid4(),
            email="expired@hn.app",
            token_hash=_hash_token("expired-token-1234567890"),
            expires_at=datetime.now(UTC) - timedelta(minutes=1),
        )
    )
    app.dependency_overrides[get_db] = lambda: fake_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.post(
                "/api/v1/auth/verify",
                json={"token": "expired-token-1234567890"},
            )
            assert res.status_code == 401
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()
