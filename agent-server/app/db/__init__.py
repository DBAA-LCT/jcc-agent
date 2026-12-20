"""db：持久层（SQLAlchemy 2.x async + SQLite，换 PG 只改 DB_URL）。

计划放的文件：
- session.py  engine 懒初始化、session_scope()、init_db()/dispose_db()
              （lifespan 里建表，退出时关连接池）

子包：
- models/         表定义（ORM）
- repositories/   数据访问，SQL 只写在这两层里

agents/ 层不知道这个包存在：会话历史是 service 取好 list[dict]
再传进去的。
"""
