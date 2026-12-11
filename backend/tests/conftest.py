import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


@pytest.fixture
def config(tmp_path) -> Settings:
    # Isolated temp data folder, unreachable Ollama port and no UI — tests never touch real data.
    return Settings(data_dir=tmp_path / "data", frontend_dist=tmp_path / "no-ui",
                    ollama_url="http://127.0.0.1:9")


@pytest.fixture
def client(config) -> TestClient:
    return TestClient(create_app(config))
