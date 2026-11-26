import pytest

from app.main import get_cors_origins


def test_production_cors_uses_explicit_configured_origins_only():
    origins = get_cors_origins(
        "production",
        " https://vytal.vercel.app/ , https://app.example.com ",
    )

    assert origins == ["https://vytal.vercel.app", "https://app.example.com"]


def test_development_cors_keeps_local_origins():
    origins = get_cors_origins("development", "")

    assert "http://localhost:3000" in origins
    assert "http://127.0.0.1:8010" in origins


def test_cors_rejects_wildcard_origin():
    with pytest.raises(RuntimeError, match="explicit origins"):
        get_cors_origins("production", "*")
