"""
auth: DBAA-LCT
date: 2026-12-21
desc: agent-server 聊天路由
"""

from fastapi import APIRouter
from app.schemas.chat import QuestionRequest
from app.services.chat import response


chat_router = APIRouter()


@chat_router.post("/chat")
def chat(request: QuestionRequest) -> dict:
    return {"message": response(request.question)}




