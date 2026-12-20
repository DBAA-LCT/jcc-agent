"""tests：测试目录（内容计划写在各个测试文件的模块 docstring 里）。

计划放的文件：
- conftest.py      在 import app.* 之前把 DB_URL 指到独立测试库
- test_tools.py    工具层纯函数单测（不起 HTTP、不调模型）
- test_chat_api.py 假 provider + dependency_overrides 驱动全链路

跑法（从 agent-server 目录）：
    uv run pytest
提示：pyproject.toml 里已有 [tool.pytest.ini_options]
（pythonpath=["."]，让测试能 import app），不需要就自己删掉。
"""
