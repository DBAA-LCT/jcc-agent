"""services：用例层，把 agents 和 db 粘成一次完整业务动作。

计划放的文件：
- chat_service.py  ChatService(runner)：
    respond()  查历史 -> 拼 messages -> runner.run() -> 落库 -> commit
    stream()   同上但逐事件 yield SSE 帧；自己开 session（流的生命周期
               比 get_db 依赖长，塞依赖里会提前释放）
    公共私有方法 _prepare() 复用两种模式

约定：
- route 不直接碰 runtime 也不直接碰 repo，编排"一次对话"是这里的活；
- 本层是唯一同时允许 import agents 和 db 的地方。
"""
