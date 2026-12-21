"""
auth: DBAA-LCT
date: 2026-12-21
desc: agent-server DeepSeek供应商
"""

from openai import OpenAI

from app.config import get_settings

# 1. 调用 get_settings()，得到配置对象，比如命名为 settings。
settings = get_settings()

def create_client():


    # 2. 创建 OpenAI 对象。它需要两个关键字参数：api_key 和 base_url。
    client = OpenAI(
        api_key=settings.api_key,
        base_url=settings.base_url,
    )

    # 4. 返回创建好的客户端对象。
    return client


def ask_deepseek(client: OpenAI, question: str) -> str:
    # 调用 create_client()，得到客户端对象。
    client = create_client()
    
    # 调用 client.chat.completions.create()，得到回复。
    reponse = client.chat.completions.create(
        model=settings.model_id,
        messages=[
            {"role": "user", "content": question},
        ],
    )

    # 5. 返回回复。
    print(reponse.choices[0].message.content)
    return reponse.choices[0].message.content
