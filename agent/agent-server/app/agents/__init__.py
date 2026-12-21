"""agents：业务核心层——★ 整层零 fastapi 依赖，可以整体搬进 CLI。

计划放的文件：
- base.py     ChatProvider Protocol（"能对话的模型"的最小契约）
- state.py    运行态类型：AgentResult / StepTrace（内部结构，和对外
              schemas 分开，随便演进不影响 API）
- runtime.py  AgentRunner：agent 循环本体
              （问模型 -> 有 tool_calls 就执行并回填 role="tool" -> 再问，
              直到给出正文或触到 max_steps）
- prompts/    提示词 .md 文件 + 加载函数
- tools/      工具注册表和实现
- providers/  模型厂商适配

外部通过构造函数把 provider/tools/config 注入 AgentRunner，
本层绝不自己去 import config 或读数据库。
"""
