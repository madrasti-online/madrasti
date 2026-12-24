from fastapi.testclient import TestClient

from app.main import app, openapi_mobile


def test_openapi_schema_builds():
    schema = app.openapi()
    assert schema["openapi"].startswith("3.")
    assert "/api/v1/auth/login" in schema["paths"]
    assert "/api/v1/auth/me" in schema["paths"]


def test_mobile_openapi_is_account_scoped():
    schema = openapi_mobile()
    paths = schema["paths"]
    assert "/api/v1/auth/login" in paths
    assert "/api/v1/auth/me" in paths
    assert "/api/v1/modules/academic/parent/children" in paths
    assert "/api/v1/modules/learning/mobile/agenda" in paths
    assert not any(path.startswith("/api/v1/admin") for path in paths)
    assert not any("/modules/ops/admin" in path for path in paths)


def test_lovable_preview_cors_preflight():
    client = TestClient(app)
    response = client.options(
        "/api/v1/auth/login",
        headers={
            "Origin": "https://id-preview--demo.lovable.app",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,authorization",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "https://id-preview--demo.lovable.app"
