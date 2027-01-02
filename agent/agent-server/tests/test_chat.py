"""
auth: DBAA-LCT
date: 2027-1-2
desc: agent-server 聊天服务测试
"""

from app.services import chat


def test_response_calls_provider(monkeypatch):
    questions = []

    def fake_ask_deepseek(question: str) -> str:
        questions.append(question)
        return "deepseek 回复"

    monkeypatch.setattr(chat, "ask_deepseek", fake_ask_deepseek)

    result = chat.response("测试问题")

    assert result == "deepseek 回复"
    assert questions == ["测试问题"]
