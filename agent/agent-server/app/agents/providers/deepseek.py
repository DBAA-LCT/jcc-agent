"""
auth: DBAA-LCT
date: 2026-12-21
desc: agent-server DeepSeek供应商：
    1. 从配置读取密钥、地址和模型名
    2. 创建一个OpenAI兼容客户端
    3. 发送用户问题
    4. 提取模型回复
    5. 将回答作为普通字符串返回给上层
   """

import logging
from openai import OpenAI
from app.config import get_settings

logger = logging.getLogger(__name__)



def create_client():

    # 1. 调用 get_settings()，得到配置对象，比如命名为 settings。
    settings = get_settings()

    # 2. 创建 OpenAI 对象。它需要两个关键字参数：api_key 和 base_url。
    client = OpenAI(
        api_key=settings.api_key,
        base_url=settings.base_url,
    )

    # 4. 返回创建好的客户端对象。
    return client


def ask_deepseek(question: str) -> str:

    # 调用 get_settings()，得到配置对象，比如命名为 settings。
    settings = get_settings()

    # 调用 create_client()，得到客户端对象。
    client = create_client()
    
    # 调用 client.chat.completions.create()，得到回复。
    response = client.chat.completions.create(
        model=settings.model_id,
        messages=[
            {"role": "user", "content": question},
        ],
    )

    # 取回复内容
    content = response.choices[0].message.content

    # 判空
    if not content:
        raise ValueError("deepseek 回复为空，请检查模型是否可用或配置是否正确。")

    # 5. 返回回复。
    logger.info("deepseek 回复: %s", content)
    return content
