from fastapi.testclient import TestClient

from app.api.routes import chat as chat_route
from app.main import app


def test_chat_route_trims_question_and_returns_message(monkeypatch):
    def fake_response(question: str) -> str:
        assert question == "测试问题"
        return "模拟回答"

    monkeypatch.setattr(chat_route, "response", fake_response)

    client = TestClient(app)
    result = client.post("/api/chat", json={"question": "  测试问题  "})

    assert result.status_code == 200
    assert result.json() == {"message": "模拟回答"}

def test_chat_route_rejects_empty_question(monkeypatch):
    def fail_if_called(question: str) -> str:
        raise AssertionError("无效问题不应该进入服务层次")

    monkeypatch.setattr(chat_route, "response", fail_if_called)

    client = TestClient(app)
    result = client.post("/api/chat", json={"question": ""})

    assert result.status_code == 422
    assert "question" in result.json()["detail"][0]["loc"]

def test_chat_route_rejects_whitespace_only_question(monkeypatch):
    def fail_if_called(question: str) -> str:
        raise AssertionError("无效问题不应该进入服务层次")

    monkeypatch.setattr(chat_route, "response", fail_if_called)

    client = TestClient(app)
    result = client.post("/api/chat", json={"question": "   "})

    assert result.status_code == 422
    assert "question" in result.json()["detail"][0]["loc"]


def test_chat_route_rejects_question_over_max_length(monkeypatch):
    def fail_if_called(question: str) -> str:
        raise AssertionError("过长问题不应该进入服务层次")

    monkeypatch.setattr(chat_route, "response", fail_if_called)

    client = TestClient(app)
    result = client.post("/api/chat", json={"question": "a" * 1001})

    assert result.status_code == 422
    assert "question" in result.json()["detail"][0]["loc"]
