"""db.repositories：数据访问对象（DAO）。

计划放的文件：
- conversation_repo.py  ConversationRepo(session)：
    ensure()   有 id 查不到 -> NotFoundError；没 id -> uuid4 新建
    history()  取最近 N 条，返回模型消息格式 list[{"role","content"}]
    add() / list_recent() / messages() / delete()

约定：
- 只 flush 不 commit——commit 是事务边界，归 service 层管；
- 查不到数据 raise NotFoundError，不返回 None 让调用方猜。
"""
