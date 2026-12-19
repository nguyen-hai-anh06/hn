from httpx import ASGITransport, AsyncClient

from app.api.v1.stt import get_stt_service
from app.core.config import get_settings
from app.main import create_app
from app.providers.ai.base import AIProvider
from app.schemas.ai import AnimalResolutionSchema, TranscriptionResult
from app.services.stt_service import MAX_AUDIO_BYTES, STTService
from tests.test_rate_limit import FakeRedisForCore

VALID_WAV_HEADER = b"RIFF$\x00\x00\x00WAVEfmt \x10\x00\x00\x00"
VALID_WEBM_HEADER = b"\x1a\x45\xdf\xa3\x9f\x42\x86\x81\x01\x42\xf7\x81\x01webm"
VALID_OGG_HEADER = b"OggS\x00\x02\x00\x00\x00\x00\x00\x00\x00\x00"
VALID_MP4_HEADER = b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00"


class _FakeSTTProvider(AIProvider):
    def __init__(self, result_text: str = "con sao la.", confidence: float = 0.94) -> None:
        self.result_text = result_text
        self.confidence = confidence
        self.calls: list[tuple[str, str, int]] = []

    async def resolve_animal(
        self,
        query: str,
        source_lang: str = "auto",
    ) -> AnimalResolutionSchema:
        raise NotImplementedError

    async def transcribe_audio(
        self,
        audio_bytes: bytes,
        mime_type: str,
        hint_lang: str = "auto",
    ) -> TranscriptionResult:
        self.calls.append((mime_type, hint_lang, len(audio_bytes)))
        return TranscriptionResult(
            text=self.result_text,
            detected_lang="vi",
            confidence=self.confidence,
            provider="gemini",
        )


async def test_stt_transcribe_accepts_valid_containers_and_handles_silence(monkeypatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "false")
    get_settings.cache_clear()

    provider = _FakeSTTProvider(result_text="  con sao la! ")
    app = create_app()
    app.state.redis = FakeRedisForCore()
    app.dependency_overrides[get_stt_service] = lambda: STTService(ai_provider=provider)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        for fname, payload, mime, expected_norm in [
            ("voice.wav", VALID_WAV_HEADER, "audio/wav", "audio/wav"),
            ("voice.webm", VALID_WEBM_HEADER, "audio/webm;codecs=opus", "audio/webm"),
            ("voice.ogg", VALID_OGG_HEADER, "audio/ogg", "audio/ogg"),
            ("voice.mp4", VALID_MP4_HEADER, "audio/mp4", "audio/mp4"),
        ]:
            resp = await client.post(
                "/api/v1/stt/transcribe",
                files={"file": (fname, payload, mime)},
                data={"hint_lang": "vi"},
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["text"] == "con sao la"
            assert data["provider"] == "gemini"
            assert provider.calls[-1][0] == expected_norm

        # Kiểm tra trường hợp im lặng -> trả chuỗi rỗng, confidence = 0.0
        provider.result_text = " ... "
        silent_resp = await client.post(
            "/api/v1/stt/transcribe",
            files={"file": ("silent.webm", VALID_WEBM_HEADER, "audio/webm")},
        )
        assert silent_resp.status_code == 200
        assert silent_resp.json()["text"] == ""
        assert silent_resp.json()["confidence"] == 0.0

    get_settings.cache_clear()


async def test_stt_rejects_oversized_and_spoofed_files_and_enforces_rate_limit(
    monkeypatch,
) -> None:
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    get_settings.cache_clear()

    provider = _FakeSTTProvider()
    app = create_app()
    app.state.redis = FakeRedisForCore()
    app.dependency_overrides[get_stt_service] = lambda: STTService(ai_provider=provider)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # 1. File vượt > 5MB -> 413 PAYLOAD_TOO_LARGE
        oversized = VALID_WAV_HEADER + (b"\x00" * (MAX_AUDIO_BYTES + 10))
        r_big = await client.post(
            "/api/v1/stt/transcribe",
            files={"file": ("big.wav", oversized, "audio/wav")},
        )
        assert r_big.status_code == 413
        assert r_big.json()["error"]["code"] == "PAYLOAD_TOO_LARGE"

        # 2. Sai MIME -> 400 UNSUPPORTED_AUDIO_FORMAT
        r_mime = await client.post(
            "/api/v1/stt/transcribe",
            files={"file": ("pic.png", b"\x89PNG\r\n\x1a\n" + b"\x00" * 20, "image/png")},
        )
        assert r_mime.status_code == 400
        assert r_mime.json()["error"]["code"] == "UNSUPPORTED_AUDIO_FORMAT"

        # 3. Giả mạo MIME audio/wav nhưng magic bytes là văn bản -> 400 INVALID_AUDIO_SIGNATURE
        r_spoof = await client.post(
            "/api/v1/stt/transcribe",
            files={"file": ("fake.wav", b"not-a-real-wave-file-payload", "audio/wav")},
        )
        assert r_spoof.status_code == 400
        assert r_spoof.json()["error"]["code"] == "INVALID_AUDIO_SIGNATURE"

        # 4. Rate limit 10 req/phút/IP (tính cả 3 request lỗi ở trên là đủ 10 lượt được phép)
        for _ in range(7):
            ok_r = await client.post(
                "/api/v1/stt/transcribe",
                files={"file": ("ok.webm", VALID_WEBM_HEADER, "audio/webm")},
            )
            assert ok_r.status_code == 200

        r_429 = await client.post(
            "/api/v1/stt/transcribe",
            files={"file": ("ok.webm", VALID_WEBM_HEADER, "audio/webm")},
        )
        assert r_429.status_code == 429
        assert r_429.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"
        assert "Retry-After" in r_429.headers

    get_settings.cache_clear()
