"""app 包：应用根。

依赖方向铁律（只允许从上往下 import，回头 = 循环导入）：

    api/routes  ->  services  ->  agents  ->  (不依赖任何上层)
        |              |            |
     schemas         db         core/(errors, events, logging)

各子包职责见各自 __init__.py 的文档字符串。

唯一例外：core/ 可以认识所有人（它是框架层），
但 agents/ 从始至终禁止出现 `import fastapi`。
"""
