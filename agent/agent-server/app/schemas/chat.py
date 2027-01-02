"""
auth: DBAA-LCT
date: 2026-12-21
desc: agent-server 聊天请求模型
"""

from typing import Annotated
from pydantic import BaseModel, StringConstraints

class QuestionRequest(BaseModel):
    question: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=1000),
    ]