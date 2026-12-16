"""Kiểm tra kết nối LLM (9router / OpenAI-compatible), liệt kê model, gọi thử và tự điền OPENAI_MODEL vào .env.

    python tools/check_llm.py            # tự chọn model tốt nhất
    python tools/check_llm.py --model X  # ép dùng model X
"""
from __future__ import annotations

import argparse
import base64
import io
import re
import sys
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
ENV = ROOT / ".env"

# Ưu tiên: model nhanh, rẻ, giỏi tiếng Việt, xem được ảnh (để QC dự phòng)
PREFERENCE = [
    "gemini-2.5-flash", "gemini-3-flash", "gemini-2.0-flash", "gemini-flash", "gpt-4.1-mini", "gpt-4o-mini",
    "gpt-5-mini", "gpt-4o", "gpt-4.1", "claude-haiku", "claude-sonnet", "gemini-2.5-pro", "gemini-pro",
    "qwen", "deepseek", "kimi", "glm", "llama",
]


def read_env() -> dict:
    env = {}
    for line in ENV.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^\s*([A-Z_]+)\s*=\s*(.*?)\s*(#.*)?$", line)
        if m:
            env[m.group(1)] = m.group(2)
    return env


def set_env(key: str, value: str) -> None:
    s = ENV.read_text(encoding="utf-8")
    if re.search(rf"^{key}=.*$", s, flags=re.M):
        s = re.sub(rf"^{key}=.*$", f"{key}={value}", s, flags=re.M)
    else:
        s += f"\n{key}={value}\n"
    ENV.write_text(s, encoding="utf-8")


def rank(mid: str) -> int:
    low = mid.lower()
    for i, p in enumerate(PREFERENCE):
        if p in low and not any(x in low for x in ("embed", "tts", "image-gen", "whisper", "audio", "imagen", "veo")):
            return i
    return 999


def chat(client, base, model, content, json_mode=False):
    payload = {"model": model, "messages": [{"role": "user", "content": content}], "temperature": 0}
    if json_mode:
        payload["response_format"] = {"type": "json_object"}
    t = time.time()
    r = client.post(f"{base}/chat/completions", json=payload)
    if r.status_code == 400 and ("temperature" in r.text or "response_format" in r.text):
        payload.pop("temperature", None)
        payload.pop("response_format", None)
        r = client.post(f"{base}/chat/completions", json=payload)
    if r.status_code >= 400:
        raise RuntimeError(f"{r.status_code}: {r.text[:200]}")
    return r.json()["choices"][0]["message"]["content"], time.time() - t


def tiny_image_b64() -> str:
    try:
        from PIL import Image, ImageDraw
        img = Image.new("RGB", (128, 128), (230, 220, 200))
        ImageDraw.Draw(img).ellipse([24, 24, 104, 104], fill=(220, 30, 30))
        buf = io.BytesIO(); img.save(buf, "PNG")
        return base64.b64encode(buf.getvalue()).decode()
    except Exception:
        return ""


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model")
    ap.add_argument("--try", dest="n_try", type=int, default=6, help="Số model gọi thử")
    args = ap.parse_args()

    env = read_env()
    base = env.get("OPENAI_BASE_URL", "").rstrip("/")
    key = env.get("OPENAI_API_KEY", "")
    if not base or not key:
        sys.exit("Thiếu OPENAI_BASE_URL hoặc OPENAI_API_KEY trong .env")
    client = httpx.Client(headers={"Authorization": f"Bearer {key}"}, timeout=60)

    print(f"Server: {base}")
    r = client.get(f"{base}/models")
    if r.status_code != 200:
        sys.exit(f"Lỗi {r.status_code} khi lấy danh sách model: {r.text[:300]}")
    ids = sorted({m["id"] for m in r.json().get("data", [])})
    print(f"\n=== {len(ids)} model được phép ===")
    for i in ids:
        print("  ", i)
    (ROOT / "tools" / "models_9router.txt").write_text("\n".join(ids), encoding="utf-8")

    chat_ids = [i for i in ids if not any(x in i.lower() for x in ("embed", "tts", "whisper", "imagen", "veo", "rerank"))]
    fixed = args.model or env.get("OPENAI_MODEL", "").strip()
    if fixed and fixed not in ids:
        print(f"\n[!] Model '{fixed}' không có trong danh sách server, các model gần giống:",
              [i for i in ids if fixed.split("/")[-1].lower() in i.lower()] or "không có")
    candidates = [fixed] if fixed else sorted(chat_ids, key=rank)[: args.n_try]
    img = tiny_image_b64()
    best = None
    print("\n=== Gọi thử ===")
    for m in candidates:
        try:
            txt, dt = chat(client, base, m, 'Trả về JSON {"hanh_dong": ...} cho câu: "sáng nay phun thuốc sâu luống 2"', True)
            ok_json = "{" in txt
            vision = False
            if img:
                try:
                    vtxt, _ = chat(client, base, m, [
                        {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{img}"}},
                        {"type": "text", "text": "Ảnh có mấy hình tròn màu đỏ? Chỉ trả lời 1 con số."}])
                    vision = "1" in vtxt
                except Exception:
                    pass
            print(f"  [OK] {m:45s} {dt:5.1f}s  json={'có' if ok_json else 'không'}  xem_ảnh={'có' if vision else 'không'}")
            score = (ok_json, vision, -rank(m), -dt)
            if best is None or score > best[0]:
                best = (score, m)
        except Exception as e:
            print(f"  [LỖI] {m:45s} {str(e)[:120]}")
    if not best and fixed and not args.model:
        print(f"\nModel {fixed} gọi lỗi -> thử tự chọn model khác")
        for m in sorted(chat_ids, key=rank)[: args.n_try]:
            try:
                chat(client, base, m, "Chào", False)
                best = ((True, False, 0, 0), m)
                print(f"  [OK] {m}")
                break
            except Exception as e:
                print(f"  [LỖI] {m}: {str(e)[:100]}")
    if not best:
        sys.exit("\nKhông model nào gọi được. Kiểm tra key / quota trên dashboard 9router.")
    set_env("OPENAI_MODEL", best[1])
    print(f"\n==> Đã điền OPENAI_MODEL={best[1]} vào .env")
    print("Danh sách đầy đủ lưu ở tools/models_9router.txt. Muốn đổi: python tools/check_llm.py --model <tên>")


if __name__ == "__main__":
    main()
