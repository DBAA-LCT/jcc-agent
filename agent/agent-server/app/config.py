"""
auth: DBAA-LCT
date: 2026-12-20
desc: 整个应用的配置。 密钥都从环境变量或 .env来，不写进代码。
"""

r"""
================================================================================
本文件用到的 5 个函数/类，逐个说明
================================================================================

1. lru_cache（来自 functools，标准库）—— 装饰器：给函数加返回值缓存
   用法：@lru_cache 放在函数上一行。效果：函数第一次以某组参数被调用时真正
   执行并把返回值存起来；之后相同参数的调用不再执行函数体，直接返回缓存。
   本文件用它包住 get_settings()：读 .env + 字段校验有成本，全项目几百处
   要配置，只需真正执行一次。附赠 get_settings.cache_clear() 手动清缓存，
   这是测试时"换一套假配置重新读"的开关。

2. Path（来自 pathlib，标准库）—— 类：把文件路径当成对象操作
   和字符串路径的区别：用 / 运算符拼接（base / ".env"），跨平台自动处理
   斜杠方向；自带 .exists() / .parent / .resolve() 等方法。
   配合 __file__（当前 .py 文件自己的路径）可以反推出项目根：
       Path(__file__).resolve().parent        → ...\agent-server\app
       Path(__file__).resolve().parent.parent → ...\agent-server
   用绝对路径钉死文件位置，不管从哪个目录启动程序都能找到。

3. BaseSettings（来自 pydantic_settings，第三方）—— 基类：会"自己去找配置"的模型
   普通 pydantic 模型只校验"你传进来的数据"；BaseSettings 多了一步：
   构造时自动从环境变量 / .env 文件里找与字段同名的键来填充字段（大小写
   不敏感，.env 写 API_KEY，字段 api_key 即可），填完照样走类型校验。
   本文件的 Settings 继承它，所以 Settings() 一执行就完成"读配置+校验"。

4. SettingsConfigDict（来自 pydantic_settings，第三方）—— 工厂函数：生成类的行为配置
   赋值给 model_config 类属性，控制 BaseSettings 子类怎么找数据：
     env_file=".env"  —— 去哪个文件找键值（注意：相对路径是相对"运行命令
                         时所在的目录"，不是相对本文件）
     extra="ignore"   —— .env 里多出来的、没声明过的键直接忽略不报错
   另一个常用值 extra="allow"：未声明的键不丢弃，收进 settings.model_extra
   字典——.env 加新配置不用改本文件，这是"配置层解耦"的开关。

5. Field（来自 pydantic，第三方）—— 函数：给单个字段加校验规则和元信息
   用法：字段名: 类型 = Field(...)。本文件用 Field(min_length=1) 表示
   "该字段必填且非空串"：.env 缺这个键或给空值，Settings() 构造时当场报
   ValidationError——这正是"配置契约"：错误在启动第一秒暴露，而不是拖到
   用到那一刻才炸。Field 还能设 default（默认值）、ge/le（数值范围）等。
================================================================================
"""

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # 从环境变量或 .env 来读取配置内容
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    api_key: str = Field(min_length=1)
    base_url: str = Field(min_length=1)
    model_id: str = Field(min_length=1)
    auth_secret: str = Field(min_length=1)



#lru_cache 它等于是给函数加了一层代理模式：对函数的返回值做一次缓存，重复调用get_settings时只有第一次是正儿八经的去执行Settings，后续都直接返回缓存的值
@lru_cache
def get_settings() -> Settings:
    #  @lru_cache 装饰 + return 一个 Settings() 实例
    return Settings()








# ============================================================
# 通关验证（写完后跑，四行全对即过站）：
#   cd D:\code\jcc-agent\agent-server
#   uv run python -c "from app.config import get_settings; s = get_settings(); \
#     print('model:', s.model_id); print('base_url:', s.base_url); \
#     print('key set:', bool(s.api_key)); print('data_dir exists:', s.data_dir.exists())"
# ============================================================
