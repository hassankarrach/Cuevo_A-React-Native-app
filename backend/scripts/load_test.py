import argparse
import asyncio
from collections import Counter
import json
from math import ceil
import os
import platform
import re
import statistics
import subprocess
import time
from urllib.parse import urlparse
from uuid import uuid4

import httpx
import websockets


def _read_cpu_times() -> tuple[int, int]:
    with open("/proc/stat", encoding="ascii") as stat_file:
        values = [int(value) for value in stat_file.readline().split()[1:]]
    idle = values[3] + (values[4] if len(values) > 4 else 0)
    return sum(values), idle


def _read_memory() -> tuple[int, int]:
    values: dict[str, int] = {}
    with open("/proc/meminfo", encoding="ascii") as memory_file:
        for line in memory_file:
            key, raw_value = line.split(":", maxsplit=1)
            if key in {"MemTotal", "MemAvailable"}:
                values[key] = int(raw_value.split()[0])
    total = values["MemTotal"]
    return total - values["MemAvailable"], total


def _percentile(samples: list[float], percentile: float) -> float | None:
    if not samples:
        return None
    ordered = sorted(samples)
    index = max(0, ceil(percentile * len(ordered)) - 1)
    return ordered[index]


class Metrics:
    def __init__(self) -> None:
        self.started_at = 0.0
        self.request_attempts = 0
        self.latencies_ms: list[float] = []
        self.statuses: Counter[str] = Counter()
        self.successful_operations = 0
        self.expected_conflicts = 0
        self.websocket_events = 0
        self.websocket_connections = 0
        self.cpu_samples: list[float] = []
        self.memory_samples_mib: list[float] = []
        self.memory_samples_percent: list[float] = []
        self.db_cpu_samples: list[float] = []
        self.db_memory_samples_mib: list[float] = []
        self.stop = asyncio.Event()
        self.reconnect_generation = 0

    def begin(self) -> None:
        self.started_at = time.perf_counter()
        self.request_attempts = 0
        self.latencies_ms.clear()
        self.statuses.clear()
        self.successful_operations = 0
        self.expected_conflicts = 0
        self.websocket_events = 0
        self.websocket_connections = 0
        self.cpu_samples.clear()
        self.memory_samples_mib.clear()
        self.memory_samples_percent.clear()
        self.db_cpu_samples.clear()
        self.db_memory_samples_mib.clear()


class LoadScenario:
    def __init__(
        self,
        client: httpx.AsyncClient,
        tokens: list[str],
        room_id: str,
        playlist_id: str,
        song_ids: list[str],
        clients: int,
        think_time_ms: int,
        db_container: str | None,
    ) -> None:
        self.client = client
        self.tokens = tokens
        self.room_id = room_id
        self.playlist_id = playlist_id
        self.song_ids = song_ids
        self.clients = clients
        self.think_time_seconds = think_time_ms / 1000
        self.db_container = db_container
        self.metrics = Metrics()

    def headers(self, worker_id: int, token: str) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {token}",
            "X-Client-Platform": "ios",
            "X-Client-Device": f"load-client-{worker_id}",
            "X-Client-App-Version": "load-1.0",
        }

    async def request(
        self,
        method: str,
        path: str,
        *,
        worker_id: int,
        token: str,
        json_body: dict[str, object] | None = None,
    ) -> httpx.Response:
        started = time.perf_counter()
        self.metrics.request_attempts += 1
        try:
            response = await self.client.request(
                method,
                path,
                headers=self.headers(worker_id, token),
                json=json_body,
            )
        except httpx.HTTPError:
            self.metrics.statuses["transport_error"] += 1
            raise
        self.metrics.latencies_ms.append((time.perf_counter() - started) * 1000)
        self.metrics.statuses[str(response.status_code)] += 1
        return response

    async def snapshot_queue(self, worker_id: int, token: str) -> dict:
        response = await self.request(
            "GET",
            f"/api/v1/rooms/{self.room_id}/queue",
            worker_id=worker_id,
            token=token,
        )
        response.raise_for_status()
        return response.json()

    async def snapshot_playlist(self, worker_id: int, token: str) -> dict:
        response = await self.request(
            "GET",
            f"/api/v1/playlists/{self.playlist_id}",
            worker_id=worker_id,
            token=token,
        )
        response.raise_for_status()
        return response.json()

    async def ensure_queue_data(self) -> None:
        token = self.tokens[0]
        for song_id in self.song_ids:
            for attempt in range(5):
                snapshot = await self.snapshot_queue(0, token)
                active_song_ids = {
                    item["songId"] for item in snapshot["items"]
                }
                current = snapshot.get("currentEntry")
                if current is not None:
                    active_song_ids.add(current["songId"])
                if song_id in active_song_ids:
                    break
                response = await self.request(
                    "POST",
                    f"/api/v1/rooms/{self.room_id}/queue/suggestions",
                    worker_id=0,
                    token=token,
                    json_body={
                        "songId": song_id,
                        "expectedRevision": snapshot["revision"],
                        "operationId": str(uuid4()),
                    },
                )
                if response.status_code == 200:
                    break
                if (
                    response.status_code == 409
                    and response.json().get("error", {}).get("code")
                    in {"REVISION_CONFLICT", "DUPLICATE_SONG"}
                ):
                    continue
                response.raise_for_status()
            else:
                raise RuntimeError("Could not prepare an active demo queue.")

    async def vote_once(self, worker_id: int, token: str) -> bool:
        for attempt in range(5):
            snapshot = await self.snapshot_queue(worker_id, token)
            if not snapshot["items"]:
                return False
            entry = snapshot["items"][worker_id % len(snapshot["items"])]
            response = await self.request(
                "PUT",
                f"/api/v1/rooms/{self.room_id}/queue/{entry['id']}/vote",
                worker_id=worker_id,
                token=token,
                json_body={
                    "value": 1 if worker_id % 2 == 0 else -1,
                    "expectedRevision": snapshot["revision"],
                    "operationId": str(uuid4()),
                },
            )
            if response.status_code == 200:
                return True
            if response.status_code == 409:
                code = response.json().get("error", {}).get("code")
                if code == "REVISION_CONFLICT":
                    self.metrics.expected_conflicts += 1
                    continue
            response.raise_for_status()
        return False

    async def edit_playlist_once(self, worker_id: int, token: str) -> bool:
        for attempt in range(5):
            snapshot = await self.snapshot_playlist(worker_id, token)
            entries = snapshot["entries"]
            if len(entries) < 2:
                return False
            entry_ids = [entry["id"] for entry in entries]
            rotation = (worker_id + attempt + 1) % len(entry_ids)
            entry_ids = entry_ids[rotation:] + entry_ids[:rotation]
            response = await self.request(
                "PUT",
                f"/api/v1/playlists/{self.playlist_id}/entries/order",
                worker_id=worker_id,
                token=token,
                json_body={
                    "entryIds": entry_ids,
                    "expectedRevision": snapshot["revision"],
                    "operationId": str(uuid4()),
                },
            )
            if response.status_code == 200:
                return True
            if response.status_code == 409:
                code = response.json().get("error", {}).get("code")
                if code == "REVISION_CONFLICT":
                    self.metrics.expected_conflicts += 1
                    continue
            response.raise_for_status()
        return False

    async def record_action(self, worker_id: int, token: str) -> None:
        response = await self.request(
            "POST",
            "/api/v1/actions",
            worker_id=worker_id,
            token=token,
            json_body={
                "actionName": "queue.set_vote",
                "platform": "ios",
                "deviceModel": f"load-client-{worker_id}",
                "appVersion": "load-1.0",
            },
        )
        response.raise_for_status()

    async def worker(self, worker_id: int) -> None:
        token = self.tokens[worker_id % len(self.tokens)]
        while not self.metrics.stop.is_set():
            try:
                await self.record_action(worker_id, token)
            except httpx.HTTPError:
                pass
            try:
                vote_ok, edit_ok = await asyncio.gather(
                    self.vote_once(worker_id, token),
                    self.edit_playlist_once(worker_id, token),
                )
                if vote_ok and edit_ok:
                    self.metrics.successful_operations += 1
            except (httpx.HTTPError, RuntimeError):
                if not self.metrics.stop.is_set():
                    self.metrics.statuses["operation_error"] += 1
            await asyncio.sleep(self.think_time_seconds)

    async def websocket_watcher(
        self,
        worker_id: int,
        token: str,
        resource_type: str,
        resource_id: str,
    ) -> None:
        ws_scheme = "wss" if self.client.base_url.scheme == "https" else "ws"
        host = self.client.base_url.netloc.decode("ascii")
        path = f"/api/v1/{resource_type}s/{resource_id}/events"
        generation = 0
        while not self.metrics.stop.is_set():
            try:
                snapshot_path = (
                    f"/api/v1/{resource_type}s/{resource_id}/queue"
                    if resource_type == "room"
                    else f"/api/v1/playlists/{resource_id}"
                )
                snapshot_response = await self.request(
                    "GET",
                    snapshot_path,
                    worker_id=worker_id,
                    token=token,
                )
                if snapshot_response.status_code != 200:
                    await asyncio.sleep(0.1)
                    continue
                revision = snapshot_response.json()["revision"]
                uri = f"{ws_scheme}://{host}{path}?afterRevision={revision}"
                async with websockets.connect(
                    uri,
                    additional_headers=self.headers(worker_id, token),
                    open_timeout=5,
                    close_timeout=1,
                    max_size=4096,
                ) as websocket:
                    self.metrics.websocket_connections += 1
                    while not self.metrics.stop.is_set():
                        if generation != self.metrics.reconnect_generation:
                            generation = self.metrics.reconnect_generation
                            break
                        try:
                            message = await asyncio.wait_for(websocket.recv(), timeout=0.25)
                        except TimeoutError:
                            continue
                        if message != '{"type":"heartbeat"}':
                            self.metrics.websocket_events += 1
            except (
                OSError,
                TimeoutError,
                httpx.HTTPError,
                websockets.WebSocketException,
            ):
                if not self.metrics.stop.is_set():
                    self.metrics.statuses["websocket_error"] += 1
                    await asyncio.sleep(0.1)

    async def resource_sampler(self) -> None:
        previous_total, previous_idle = _read_cpu_times()
        while not self.metrics.stop.is_set():
            await asyncio.sleep(1)
            total, idle = _read_cpu_times()
            delta_total = total - previous_total
            delta_idle = idle - previous_idle
            previous_total, previous_idle = total, idle
            if delta_total:
                self.metrics.cpu_samples.append(
                    100 * (1 - delta_idle / delta_total)
                )
            used, total_memory = _read_memory()
            self.metrics.memory_samples_mib.append(used / 1024)
            self.metrics.memory_samples_percent.append(100 * used / total_memory)
            if self.db_container:
                result = await asyncio.to_thread(
                    subprocess.run,
                    [
                        "docker",
                        "stats",
                        "--no-stream",
                        "--format",
                        "{{.CPUPerc}} {{.MemUsage}}",
                        self.db_container,
                    ],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                if result.returncode == 0:
                    try:
                        cpu_value, memory_value = result.stdout.strip().split(maxsplit=1)
                        self.metrics.db_cpu_samples.append(
                            float(cpu_value.rstrip("%"))
                        )
                        used_memory = memory_value.split("/", maxsplit=1)[0].strip()
                        match = re.fullmatch(r"([\d.]+)(KiB|MiB|GiB)", used_memory)
                        if match is None:
                            raise ValueError("Unexpected Docker memory unit.")
                        value, unit = match.groups()
                        multiplier = {"KiB": 1 / 1024, "MiB": 1, "GiB": 1024}
                        self.metrics.db_memory_samples_mib.append(
                            float(value) * multiplier[unit]
                        )
                    except (ValueError, KeyError):
                        self.metrics.statuses["db_metrics_parse_error"] += 1


async def _login(
    client: httpx.AsyncClient,
    email: str,
    password: str,
) -> str:
    response = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    response.raise_for_status()
    return response.json()["accessToken"]


async def _find_resources(
    client: httpx.AsyncClient,
    token: str,
) -> tuple[str, str, list[str]]:
    headers = {"Authorization": f"Bearer {token}"}
    room_response, playlist_response, songs_response = await asyncio.gather(
        client.get("/api/v1/rooms?limit=50", headers=headers),
        client.get("/api/v1/playlists?q=Cuevo%20Demo%20Mix", headers=headers),
        client.get("/api/v1/songs?limit=20"),
    )
    for response in (room_response, playlist_response, songs_response):
        response.raise_for_status()
    rooms = room_response.json()["items"]
    playlists = playlist_response.json()["items"]
    songs = songs_response.json()["items"]
    room = next(
        (
            item
            for item in rooms
            if item["name"] == "Cuevo Demo Public Room"
            and item["visibility"] == "public"
        ),
        None,
    )
    playlist = next((item for item in playlists if item["name"] == "Cuevo Demo Mix"), None)
    if room is None or playlist is None or len(songs) < 3:
        raise RuntimeError(
            "Run migrations, app.catalog.importer and app.dev_seed on a local "
            "development database before load testing."
        )
    return str(room["id"]), str(playlist["id"]), [str(item["id"]) for item in songs[:3]]


async def run(args: argparse.Namespace) -> dict[str, object]:
    parsed_url = urlparse(args.base_url)
    if parsed_url.hostname not in {"127.0.0.1", "localhost", "::1"}:
        raise ValueError("The demo-account load test is restricted to loopback hosts.")
    if args.clients < 1 or args.duration_seconds < 1:
        raise ValueError("Client count and duration must be positive.")
    if args.duration_seconds > 3600:
        raise ValueError("Duration is capped at one hour.")

    user_a = (os.environ.get("CUEVO_LOAD_USER_A_EMAIL"), os.environ.get("CUEVO_LOAD_USER_A_PASSWORD"))
    user_b = (os.environ.get("CUEVO_LOAD_USER_B_EMAIL"), os.environ.get("CUEVO_LOAD_USER_B_PASSWORD"))
    if not all(user_a) or not all(user_b):
        raise ValueError(
            "Set CUEVO_LOAD_USER_A_EMAIL/PASSWORD and CUEVO_LOAD_USER_B_EMAIL/PASSWORD."
        )

    limits = httpx.Limits(
        max_connections=max(args.clients * 3, 10),
        max_keepalive_connections=max(args.clients * 2, 10),
    )
    async with httpx.AsyncClient(
        base_url=args.base_url,
        timeout=httpx.Timeout(10),
        limits=limits,
    ) as client:
        tokens = [
            await _login(client, user_a[0], user_a[1]),
            await _login(client, user_b[0], user_b[1]),
        ]
        room_id, playlist_id, song_ids = await _find_resources(client, tokens[0])
        scenario = LoadScenario(
            client,
            tokens,
            room_id,
            playlist_id,
            song_ids,
            args.clients,
            args.think_time_ms,
            args.db_container,
        )
        await scenario.ensure_queue_data()
        await scenario.snapshot_playlist(0, tokens[0])
        scenario.metrics.begin()

        sampler = asyncio.create_task(scenario.resource_sampler())
        watchers = [
            asyncio.create_task(
                scenario.websocket_watcher(
                    index,
                    tokens[index % len(tokens)],
                    resource_type,
                    resource_id,
                )
            )
            for index in range(args.clients)
            for resource_type, resource_id in (
                ("room", room_id),
                ("playlist", playlist_id),
            )
        ]
        workers = [
            asyncio.create_task(scenario.worker(index))
            for index in range(args.clients)
        ]
        await asyncio.sleep(args.duration_seconds / 2)
        scenario.metrics.reconnect_generation += 1
        await asyncio.sleep(args.duration_seconds - args.duration_seconds / 2)
        scenario.metrics.stop.set()
        task_results = await asyncio.gather(
            *workers,
            *watchers,
            sampler,
            return_exceptions=True,
        )
        task_errors = [
            result
            for result in task_results
            if isinstance(result, BaseException)
            and not isinstance(result, asyncio.CancelledError)
        ]
        if task_errors:
            raise RuntimeError(
                "A load-test task failed: "
                + ", ".join(type(error).__name__ for error in task_errors)
            )

    duration = time.perf_counter() - scenario.metrics.started_at
    latencies = scenario.metrics.latencies_ms
    statuses = scenario.metrics.statuses
    results: dict[str, object] = {
        "scope": ["Music Track Vote", "Music Playlist Editor"],
        "excluded_service": "Music Control Delegation (not implemented)",
        "topology": "one Uvicorn worker and PostgreSQL on the same local host",
        "database": "PostgreSQL 16 (postgres:16 Compose image)",
        "dataset": "2 persistent demo accounts, 3 catalog songs, 1 public room, 1 collaborative playlist",
        "duration_seconds": round(duration, 2),
        "concurrent_clients": args.clients,
        "websocket_connections": scenario.metrics.websocket_connections,
        "websocket_events_received": scenario.metrics.websocket_events,
        "successful_vote_and_edit_cycles": scenario.metrics.successful_operations,
        "expected_revision_conflicts_retried": scenario.metrics.expected_conflicts,
        "http_request_attempts": scenario.metrics.request_attempts,
        "http_responses": len(latencies),
        "http_attempts_per_second": round(
            scenario.metrics.request_attempts / duration, 2
        ),
        "http_responses_per_second": round(len(latencies) / duration, 2),
        "non_2xx_http_responses": sum(
            count
            for status, count in statuses.items()
            if status.isdecimal() and not 200 <= int(status) < 300
        ),
        "http_errors_excluding_retried_revision_conflicts": sum(
            count
            for status, count in statuses.items()
            if status.isdecimal() and int(status) >= 400 and int(status) != 409
        ),
        "http_transport_errors": statuses["transport_error"],
        "websocket_errors": statuses["websocket_error"],
        "operation_errors": statuses["operation_error"],
        "successful_cycles_per_second": round(
            scenario.metrics.successful_operations / duration, 2
        ),
        "latency_ms": {
            "p50": round(_percentile(latencies, 0.50), 2)
            if latencies
            else None,
            "p95": round(_percentile(latencies, 0.95), 2)
            if latencies
            else None,
            "p99": round(_percentile(latencies, 0.99), 2)
            if latencies
            else None,
            "max": round(max(latencies), 2) if latencies else None,
        },
        "http_status_counts": dict(statuses),
        "host_cpu_percent_avg": round(statistics.mean(scenario.metrics.cpu_samples), 2)
        if scenario.metrics.cpu_samples
        else None,
        "host_cpu_percent_peak": round(max(scenario.metrics.cpu_samples), 2)
        if scenario.metrics.cpu_samples
        else None,
        "host_ram_used_mib_peak": round(max(scenario.metrics.memory_samples_mib), 2)
        if scenario.metrics.memory_samples_mib
        else None,
        "host_ram_used_percent_peak": round(
            max(scenario.metrics.memory_samples_percent), 2
        )
        if scenario.metrics.memory_samples_percent
        else None,
        "db_container_cpu_percent_peak": round(max(scenario.metrics.db_cpu_samples), 2)
        if scenario.metrics.db_cpu_samples
        else None,
        "db_container_ram_mib_peak": round(max(scenario.metrics.db_memory_samples_mib), 2)
        if scenario.metrics.db_memory_samples_mib
        else None,
        "os": platform.platform(),
        "logical_cpu_count": os.cpu_count(),
    }
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description="Repeatable local Cuevo backend load test")
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--clients", type=int, default=10)
    parser.add_argument("--duration-seconds", type=int, default=30)
    parser.add_argument("--think-time-ms", type=int, default=250)
    parser.add_argument(
        "--db-container",
        default="cuevo-f11-postgres-1",
        help="Docker PostgreSQL container to sample, or empty to disable.",
    )
    args = parser.parse_args()
    if not args.db_container:
        args.db_container = None
    results = asyncio.run(run(args))
    print(json.dumps(results, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
