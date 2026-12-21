"""api.routes：端点定义。每个文件模板都一样——

    router = APIRouter(prefix="/xxx", tags=["xxx"])
    @router.post(...)  # 参数进(schema) -> service 调用 -> DTO 出

计划放的文件：
- chat.py     POST /api/v1/chat、GET /api/v1/chat/stream(SSE)
- session.py  GET/DELETE /api/v1/sessions...
- health.py   GET /health（不带版本前缀，给负载均衡探活用）

禁止：在这里写任何编排/SQL/提示词逻辑；禁止 raise HTTPException
（raise 业务异常，由 core/errors 的 handler 统一翻译状态码）。
"""
