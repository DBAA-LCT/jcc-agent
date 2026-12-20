"""core：横切基础设施（框架层）。

计划放的文件：
- errors.py   统一异常体系 AppError/NotFoundError + register_error_handlers
              （把 agents 层抛出的 LLMError 翻译成 502）
- events.py   AgentEvent 数据类 + SSE 帧编码——流式接口的"协议定义"
- logging.py  setup_logging()：格式、级别、httpx 噪音压制
- llm.py      build_provider() 工厂：读 config，把 settings 里的
              api_key/base_url/model_id 喂给具体 provider（core 是唯一
              同时"知道配置"和"知道厂商实现"的装配点）
- config.py 的实例在这里被消费，agents/ 层不直接碰它

这里的文件可以 import fastapi（仅 errors.py 需要），其他层各自遵守规矩。
"""
