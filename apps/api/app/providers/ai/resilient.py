import logging
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

import httpx

from app.core.exceptions import UpstreamServiceError
from app.providers.ai.base import AIProvider
from app.schemas.ai import AnimalResolutionSchema, TranscriptionResult

logger = logging.getLogger("hn.ai.resilient")


@dataclass
class _CircuitState:
    failures: int = 0
    open_until: float = 0.0


class ResilientAIProvider(AIProvider):
    """Bộ điều phối AI đa nhà cung cấp kèm Circuit Breaker & Auto-Failover."""

    def __init__(
        self,
        providers: list[tuple[str, AIProvider]],
        *,
        failure_threshold: int = 2,
        cooldown_seconds: int = 60,
        clock: Callable[[], float] | None = None,
    ) -> None:
        if not providers:
            raise ValueError("ResilientAIProvider requires at least one provider")
        self._providers = providers
        self._failure_threshold = max(1, failure_threshold)
        self._cooldown_seconds = max(1, cooldown_seconds)
        self._clock = clock or time.monotonic
        self._states: dict[str, _CircuitState] = {name: _CircuitState() for name, _ in providers}

    def is_circuit_open(self, provider_name: str) -> bool:
        state = self._states.get(provider_name)
        if state is None:
            return False
        return self._clock() < state.open_until

    async def _run_with_failover[T](
        self,
        operation: str,
        fn: Callable[[AIProvider], Awaitable[T]],
    ) -> T:
        now = self._clock()
        available = [
            (name, provider)
            for name, provider in self._providers
            if now >= self._states[name].open_until
        ]
        # Nếu mọi provider đều đang mở circuit, thử lại từ provider đầu (half-open)
        candidates = available or self._providers
        last_exc: Exception | None = None

        for idx, (name, provider) in enumerate(candidates):
            try:
                result = await fn(provider)
                state = self._states[name]
                state.failures = 0
                state.open_until = 0.0
                return result
            except (
                UpstreamServiceError,
                TimeoutError,
                httpx.HTTPError,
                NotImplementedError,
            ) as exc:
                last_exc = exc
                state = self._states[name]
                state.failures += 1
                if state.failures >= self._failure_threshold:
                    state.open_until = self._clock() + self._cooldown_seconds
                    logger.warning(
                        "Circuit opened for AI provider=%s (%s failures=%d, cooldown=%ds)",
                        name,
                        operation,
                        state.failures,
                        self._cooldown_seconds,
                    )
                if idx + 1 < len(candidates):
                    next_name = candidates[idx + 1][0]
                    logger.warning(
                        "AI %s failed on provider=%s -> failover to provider=%s: %s",
                        operation,
                        name,
                        next_name,
                        exc,
                    )

        if isinstance(last_exc, UpstreamServiceError):
            raise last_exc
        raise UpstreamServiceError(
            message_vi="Hệ thống AI đang quá tải, vui lòng thử lại sau vài giây nhé.",
            details={"reason": str(last_exc)} if last_exc else None,
        )

    async def resolve_animal(
        self,
        query: str,
        source_lang: str = "auto",
    ) -> AnimalResolutionSchema:
        return await self._run_with_failover(
            "resolve_animal",
            lambda p: p.resolve_animal(query, source_lang=source_lang),
        )

    async def transcribe_audio(
        self,
        audio_bytes: bytes,
        mime_type: str,
        hint_lang: str = "auto",
    ) -> TranscriptionResult:
        return await self._run_with_failover(
            "transcribe_audio",
            lambda p: p.transcribe_audio(audio_bytes, mime_type=mime_type, hint_lang=hint_lang),
        )
