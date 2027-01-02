"""
auth: DBAA-LCT
date: 2026-12-21
desc: agent-server 聊天服务
"""
import logging
from app.agents.providers.deepseek import ask_deepseek

logger = logging.getLogger(__name__)

def response(question: str) -> str:
   logger.info(f"收到问题: {question}")
   return ask_deepseek(question)
