"""
auth: DBAA-LCT
date: 2026-12-21
desc: agent-server 聊天请求模型
"""


from pydantic import BaseModel

class QuestionRequest(BaseModel):
    question: str
