"""The shared HTTP client: timeouts, one retry, an identifying User-Agent and error mapping."""

from __future__ import annotations

import threading
import time
from collections.abc import Mapping
from typing import Any, ClassVar

import httpx

from .base import ProviderBusy, ProviderError

TIMEOUT = httpx.Timeout(20.0, connect=5.0)
RETRY_DELAY_SECONDS = 0.5
# For lookups made while the driver types. The browser gives up soon, so a slow provider must not
# keep one of the server's few threads busy for longer.
QUICK_TIMEOUT = httpx.Timeout(3.0, connect=2.0)


def build_client(user_agent: str, transport: httpx.BaseTransport | None = None) -> httpx.Client:
    """One client per process. httpx clients are thread-safe and pool their connections."""
    return httpx.Client(
        timeout=TIMEOUT,
        headers={"User-Agent": user_agent, "Accept": "application/json"},
        transport=transport,
    )


class Pacer:
    """
    Spaces calls to one service at least `interval` seconds apart across every thread of the
    process. Callers queue on the lock, so each waits for its own turn.
    """

    _shared: ClassVar[dict[str, Pacer]] = {}
    _shared_lock: ClassVar[threading.Lock] = threading.Lock()

    def __init__(self, interval: float) -> None:
        self._interval = interval
        self._lock = threading.Lock()
        self._next_allowed = 0.0

    @classmethod
    def shared(cls, name: str, interval: float) -> Pacer:
        with cls._shared_lock:
            return cls._shared.setdefault(name, cls(interval))

    def wait(self) -> None:
        with self._lock:
            now = time.monotonic()
            if self._next_allowed > now:
                time.sleep(self._next_allowed - now)
                now = self._next_allowed
            self._next_allowed = now + self._interval


class JsonService:
    """Sends GET requests to one provider and turns transport failures into provider errors."""

    def __init__(
        self,
        client: httpx.Client,
        service: str,
        *,
        min_interval: float = 0.0,
        retry_delay: float = RETRY_DELAY_SECONDS,
    ) -> None:
        self.service = service
        self._client = client
        self._pacer = Pacer.shared(service, min_interval) if min_interval > 0 else None
        self._retry_delay = retry_delay

    def get(
        self,
        url: str,
        params: Mapping[str, Any],
        *,
        timeout: httpx.Timeout | None = None,
        retry: bool = True,
    ) -> httpx.Response:
        """
        Retries once after a timeout, a connection error or an HTTP 5xx. HTTP 429 raises
        `ProviderBusy` at once. Every other response is returned for the adapter to interpret.
        Optional data can pass a shorter `timeout` and `retry=False`, so it holds nothing up.
        """
        failure = ""
        attempts = 2 if retry else 1
        for attempt in range(attempts):
            if attempt:
                time.sleep(self._retry_delay)
            if self._pacer:
                self._pacer.wait()
            try:
                response = self._client.get(url, params=params, timeout=timeout or TIMEOUT)
            except httpx.TransportError as exc:
                failure = type(exc).__name__  # the message may contain the URL and its key
                continue
            if response.status_code == 429:
                raise ProviderBusy(self.service)
            if response.status_code < 500:
                return response
            failure = f"HTTP {response.status_code}"
        raise ProviderError(self.service, f"{failure} after one retry" if retry else failure)

    def json(self, response: httpx.Response) -> Any:
        try:
            return response.json()
        except ValueError as exc:
            raise ProviderError(
                self.service, f"HTTP {response.status_code} with a body that is not JSON"
            ) from exc
