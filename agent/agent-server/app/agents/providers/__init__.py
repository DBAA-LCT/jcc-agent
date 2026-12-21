"""agents.providers：模型厂商适配层。换模型是最高频操作，全关在这里。

计划放的文件：
- base.py               LLMError 定义处（放这而不是 core，
                        是为了 agents 层不反向依赖带 fastapi 的模块）
- openai_compatible.py  httpx 裸调 /chat/completions 的实现
                        （Qwen/DeepSeek/网关都是这套协议）

契约：实现 agents/base.py 的 ChatProvider——
complete(messages, tools) -> assistant 消息 dict。
runtime 只认这个契约，认不出你用的是什么 SDK。
"""
