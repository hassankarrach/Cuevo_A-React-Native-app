from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


AUTH_SECRET_KEY = "test-only-auth-secret-key-not-for-production"
DEVELOPMENT_DATABASE_URL = (
    "postgresql+psycopg://cuevo:cuevo_dev_password@localhost:5432/cuevo_dev"
)


def _client(http_allowed_origins: str = "") -> TestClient:
    settings = Settings(
        database_url=DEVELOPMENT_DATABASE_URL,
        auth_secret_key=AUTH_SECRET_KEY,
        http_allowed_origins=http_allowed_origins,
        _env_file=None,
    )
    return TestClient(create_app(settings))


def test_http_origin_allowlist_and_preflight() -> None:
    with _client("https://web.example") as client:
        allowed = client.get(
            "/openapi.json",
            headers={"Origin": "https://web.example"},
        )
        assert allowed.status_code == 200
        assert allowed.headers["Access-Control-Allow-Origin"] == "https://web.example"
        assert "Access-Control-Allow-Credentials" not in allowed.headers

        preflight = client.options(
            "/api/v1/auth/login",
            headers={
                "Origin": "https://web.example",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": (
                    "authorization,content-type,x-client-platform"
                ),
            },
        )
        assert preflight.status_code == 200
        assert preflight.headers["Access-Control-Allow-Origin"] == "https://web.example"
        assert "POST" in preflight.headers["Access-Control-Allow-Methods"]
        allowed_headers = preflight.headers["Access-Control-Allow-Headers"].lower()
        assert "authorization" in allowed_headers
        assert "content-type" in allowed_headers
        assert "x-client-platform" in allowed_headers


def test_disallowed_http_origin_and_preflight_receive_no_cors_access() -> None:
    with _client("https://web.example") as client:
        response = client.get(
            "/openapi.json",
            headers={"Origin": "https://other.example"},
        )
        assert response.status_code == 200
        assert "Access-Control-Allow-Origin" not in response.headers

        preflight = client.options(
            "/api/v1/auth/login",
            headers={
                "Origin": "https://other.example",
                "Access-Control-Request-Method": "POST",
            },
        )
        assert preflight.status_code == 400
        assert "Access-Control-Allow-Origin" not in preflight.headers


def test_unconfigured_origins_deny_browser_access_but_keep_native_http() -> None:
    with _client() as client:
        native_response = client.get("/openapi.json")
        browser_response = client.get(
            "/openapi.json",
            headers={"Origin": "http://localhost:3000"},
        )

    assert native_response.status_code == 200
    assert "Access-Control-Allow-Origin" not in native_response.headers
    assert browser_response.status_code == 200
    assert "Access-Control-Allow-Origin" not in browser_response.headers
