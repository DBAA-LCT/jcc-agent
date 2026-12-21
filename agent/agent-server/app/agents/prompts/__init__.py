"""agents.prompts：提示词目录。

约定：
- 提示词一律 .md 文件（例如 jcc_system.md），不硬编码进 .py——
  改提示词应该像改文档，可 diff、可直接发给同事看；
- 本 __init__.py 里以后只写一个加载函数：load_prompt(name) -> str，
  读同目录下的 <name>.md；
- 提示词开始频繁改动/出现多角色时，这里就是 git 提交最密的地方。
"""
