"""
auth: DBAA-LCT
date: 2027-1-2
desc: 日志配置
"""

import logging


def setup_logging():
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    )