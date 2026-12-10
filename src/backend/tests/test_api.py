import os

os.environ["DATABASE_URL"] = "sqlite:///:memory:"
os.environ["JWT_SECRET_KEY"] = "test-only-signing-secret-for-resq"
os.environ.pop("GEMINI_API_KEY", None)
os.environ["APP_ENV"] = "development"

import pytest
from fastapi.testclient import TestClient

from app.main import app


def login(client: TestClient, email: str = "admin@resq.ai", password: str = "ResqAdmin!2026") -> str:
    response = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200
    return response.json()["access_token"]


def test_approval_is_required_before_inventory_changes():
    with TestClient(app) as client:
        token = login(client)
        headers = {"Authorization": f"Bearer {token}"}
        warehouses = client.get("/api/v1/warehouses", headers=headers).json()
        stock_before = next(item["quantity"] for item in warehouses[0]["inventory"] if item["category"] == "food")

        incident = client.post(
            "/api/v1/emergencies",
            headers=headers,
            json={
                "title": "Test water and food incident",
                "disaster_type": "flood",
                "location": "Bengaluru Central",
                "latitude": 12.9716,
                "longitude": 77.5946,
                "affected_people": 100,
                "food_needed": 12,
                "water_needed": 20,
                "medicine_needed": 4,
                "details": "Automated approval-gate test.",
            },
        )
        assert incident.status_code == 201
        execution = client.post(
            "/api/v1/agents/analyze",
            headers=headers,
            json={"emergency_id": incident.json()["id"]},
        )
        assert execution.status_code == 200
        assert execution.json()["status"] == "pending_approval"

        stock_pending = client.get("/api/v1/warehouses", headers=headers).json()
        assert next(item["quantity"] for item in stock_pending[0]["inventory"] if item["category"] == "food") == stock_before

        approved = client.post(
            f"/api/v1/agents/executions/{execution.json()['execution_id']}/approve",
            headers=headers,
        )
        assert approved.status_code == 200
        assert approved.json()["allocations"]["food"] == 12

        stock_after = client.get("/api/v1/warehouses", headers=headers).json()
        assert next(item["quantity"] for item in stock_after[0]["inventory"] if item["category"] == "food") == stock_before - 12


def test_viewer_cannot_create_or_approve_operations():
    with TestClient(app) as client:
        registered = client.post(
            "/api/v1/auth/register",
            json={"email": "viewer-test@resq.ai", "password": "ViewerPass!2026", "full_name": "Viewer Test"},
        )
        assert registered.status_code == 201
        token = login(client, "viewer-test@resq.ai", "ViewerPass!2026")
        response = client.post(
            "/api/v1/emergencies",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "title": "Unauthorized incident",
                "disaster_type": "flood",
                "location": "Bengaluru",
                "latitude": 12.9716,
                "longitude": 77.5946,
                "affected_people": 3,
                "food_needed": 1,
                "water_needed": 1,
                "medicine_needed": 0,
            },
        )
        assert response.status_code == 403


def test_single_service_serves_frontend_and_keeps_api_errors_as_json(tmp_path, monkeypatch):
    from app import main

    (tmp_path / "index.html").write_text("<html>RESQ deployment</html>", encoding="utf-8")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "app.js").write_text("console.log('resq');", encoding="utf-8")
    monkeypatch.setattr(main, "FRONTEND_DIST", tmp_path)

    with TestClient(app) as client:
        root = client.get("/")
        asset = client.get("/assets/app.js")
        unknown_api = client.get("/api/not-a-route")

    assert root.status_code == 200
    assert "RESQ deployment" in root.text
    assert asset.status_code == 200
    assert "console.log" in asset.text
    assert unknown_api.status_code == 404
    assert unknown_api.json()["detail"] == "API endpoint not found."


def test_production_requires_persistent_database_and_strong_jwt(tmp_path, monkeypatch):
    from app import main

    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setattr(main, "DATABASE_URL", "sqlite:///./not-for-production.db")
    monkeypatch.setenv("JWT_SECRET_KEY", "a" * 48)
    with pytest.raises(RuntimeError, match="persistent PostgreSQL"):
        with TestClient(app):
            pass

    monkeypatch.setattr(main, "DATABASE_URL", "postgresql+psycopg://user:pass@localhost/db")
    monkeypatch.setenv("JWT_SECRET_KEY", "too-short")
    with pytest.raises(RuntimeError, match="at least 32 characters"):
        with TestClient(app):
            pass
