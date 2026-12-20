"""api：HTTP 接入层。只认识 schema 和 service，不认识 agent 细节。

计划放的文件：
- router.py  api_router = APIRouter(prefix="/api/v1")，汇总 routes/ 下
             所有子路由；以后出 v2 就是新文件，旧客户端不受影响
- routes/    每个资源一个文件的端点定义
"""
