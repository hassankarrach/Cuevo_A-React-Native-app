import re
from collections.abc import Mapping


_DEVICE_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,63}$")
_APP_VERSION_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 .()+_-]{0,47}$")


def client_metadata(headers: Mapping[str, str]) -> tuple[str, str, str]:
    platform = headers.get("X-Client-Platform", "").lower()
    platform = platform if platform in {"ios", "android"} else "unknown"

    device = headers.get("X-Client-Device", "")
    device = device if _DEVICE_PATTERN.fullmatch(device) else "unknown"

    app_version = headers.get("X-Client-App-Version", "")
    app_version = (
        app_version if _APP_VERSION_PATTERN.fullmatch(app_version) else "unknown"
    )
    return platform, device, app_version
