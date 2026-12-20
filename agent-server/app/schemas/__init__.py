"""schemas：对外契约（DTO），FastAPI 校验和 /docs 的数据来源。

计划放的文件：
- chat.py    ChatIn / ChatOut / ChatMessage / ToolTrace / MessageOut
- common.py  OkResponse / ErrorDetail（统一错误形状）

原则：
- 入参约束写在 Field 里（min_length/enum），校验不过 422，不进业务代码；
- 和 db/models（表结构）、agents/state（运行态）是三份不同的类型，
  刻意不共用——数据库加字段不该泄漏进 API；
- response_model 顺带起"字段过滤"作用，内部对象多带的字段发不出去。
"""
