import ipaddress
import re
from urllib.parse import urlsplit


_HOST_LABEL_PATTERN = re.compile(
    r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$"
)


def normalize_origin(value: str) -> str:
    if not value or value != value.strip():
        raise ValueError("Origin must be an HTTP(S) origin.")

    try:
        parsed = urlsplit(value)
        scheme = parsed.scheme.lower()
        hostname = parsed.hostname
        port = parsed.port
    except ValueError as exc:
        raise ValueError("Origin must be an HTTP(S) origin.") from exc

    if (
        scheme not in {"http", "https"}
        or hostname is None
        or parsed.username is not None
        or parsed.password is not None
        or parsed.path not in {"", "/"}
        or parsed.query
        or parsed.fragment
        or any(character.isspace() for character in parsed.netloc)
        or port == 0
    ):
        raise ValueError("Origin must be an HTTP(S) origin.")

    hostname = hostname.lower()
    try:
        address = ipaddress.ip_address(hostname)
    except ValueError:
        try:
            hostname = hostname.encode("idna").decode("ascii")
        except UnicodeError as exc:
            raise ValueError("Origin must be an HTTP(S) origin.") from exc
        if (
            len(hostname) > 253
            or any(
                not _HOST_LABEL_PATTERN.fullmatch(label)
                for label in hostname.rstrip(".").split(".")
            )
        ):
            raise ValueError("Origin must be an HTTP(S) origin.")
    else:
        if address.version == 6:
            hostname = f"[{hostname}]"

    default_port = 80 if scheme == "http" else 443
    port_suffix = f":{port}" if port is not None and port != default_port else ""
    return f"{scheme}://{hostname}{port_suffix}"


def parse_origin_allowlist(value: str) -> tuple[str, ...]:
    if not value.strip():
        return ()

    origins = []
    for raw_origin in value.split(","):
        origin = raw_origin.strip()
        if not origin:
            raise ValueError("Origin allowlists must contain valid HTTP(S) origins.")
        origins.append(normalize_origin(origin))
    return tuple(dict.fromkeys(origins))


def websocket_origin_allowed(origin: str | None, allowed_origins: tuple[str, ...]) -> bool:
    if origin is None:
        return True
    try:
        return normalize_origin(origin) in allowed_origins
    except ValueError:
        return False
