"""agents.tools：agent 的"手"。

计划放的文件：
- registry.py    ToolRegistry 类 + @tool 装饰器 + 全局 default 实例
                 （schema 与实现绑定；execute 返回 (文本, ok) 二元组，
                 失败也回文本让模型自己改参数重试；结果要截断防爆上下文）
- datasource.py  jcc-hezou/data/s19_*.json 的唯一读取入口（懒加载+缓存），
                 以后换数据库只动这个文件
- champions.py   search_champion 工具
- lineups.py     list_lineups 工具
- traits.py      get_trait 工具

约定：新增一个工具 = 新文件 + @default.tool 装饰器，
然后在本 __init__ 里 import 一下触发注册（import 即注册）。
"""
