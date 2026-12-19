"""Print request headers for the DataTFT public API (one "Key: Value" per line).

Usage: python -I datatft_headers.py   (consume from a shell script that runs curl)
"""
import hashlib
import time
import uuid

ts = str(int(time.time() * 1000))
did = "did_" + uuid.uuid4().hex[:8] + "_" + ts
nonce = (uuid.uuid4().hex + uuid.uuid4().hex + "0" * 16)[:16]
sign = hashlib.md5((ts + nonce + did + "koTefnFEdaYDuLFmXyzt").encode()).hexdigest()

headers = [
    ("Content-Type", "application/json"),
    ("t", ts),
    ("did", did),
    ("nonce", nonce),
    ("signature", sign),
    ("Browser-Language", "ZH-CN"),
    ("Accept-Language", "CN"),
    ("App-Platform", "jcc"),
    ("Origin", "https://jcc.datatft.com"),
    ("Referer", "https://jcc.datatft.com/"),
]
for k, v in headers:
    print(f"{k}: {v}")
