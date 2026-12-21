"""db.models：表结构。

计划放的文件：
- base.py           DeclarativeBase 基类
- conversation.py   Conversation（uuid 主键 + title）、
                    MessageRow（role/content/steps JSON/时间）

约定：
- 新增表 -> 建文件 + 在本 __init__ import 它，否则 create_all 看不见；
- 对外暴露的 id 用 uuid 不用自增数字（防枚举爬库）；
- 这里的字段随便演进，schemas/ 那份对外契约保持稳定。
"""
