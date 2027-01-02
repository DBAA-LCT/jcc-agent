"""
auth: DBAA-LCT
date: 2026-12-21
desc: agent-server 主程序
"""

from fastapi import FastAPI
from app.api.routes.chat import chat_router
from app.core.logging import setup_logging

setup_logging()

app = FastAPI(title="agent-server")


app.include_router(chat_router, prefix="/api")


@app.get("/api/health")
def health():
    return {"status": "healthy"}



