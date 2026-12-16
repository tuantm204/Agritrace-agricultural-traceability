"""Tiện ích xử lý tiếng Việt: chuẩn hoá, sửa lỗi chính tả/phương ngữ nông nghiệp, đọc JSON từ LLM."""
from __future__ import annotations

import json
import re
import unicodedata

# Lỗi hay gặp khi STT / nông dân nói giọng địa phương (lỗi -> đúng). So khớp theo từ, không phân biệt hoa thường.
CORRECTIONS: dict[str, str] = {
    r"\bfun\b": "phun",
    r"\bphung thuốc\b": "phun thuốc",
    r"\bsịt\b": "xịt",
    r"\bthuốc xâu\b": "thuốc sâu",
    r"\bthuốc sầu\b": "thuốc sâu",
    r"\bthúc sâu\b": "thuốc sâu",
    r"\bbón fân\b": "bón phân",
    r"\bbón phâng\b": "bón phân",
    r"\bphân đạm u rê\b": "phân đạm urê",
    r"\bu rê\b": "urê",
    r"\bure\b": "urê",
    r"\bnpk\b": "NPK",
    r"\bluốn\b": "luống",
    r"\blướng\b": "luống",
    r"\bluốn số\b": "luống số",
    r"\btưới nướt\b": "tưới nước",
    r"\btưới nướn\b": "tưới nước",
    r"\bthu hoạc\b": "thu hoạch",
    r"\bthu hoặch\b": "thu hoạch",
    r"\bnàm cỏ\b": "làm cỏ",
    r"\bnhổ cổ\b": "nhổ cỏ",
    r"\bcà chu\b": "cà chua",
    r"\bsinh hộc\b": "sinh học",
}

NUMBER_WORDS = {
    "không": 0, "một": 1, "mốt": 1, "hai": 2, "ba": 3, "bốn": 4, "tư": 4, "năm": 5, "lăm": 5,
    "sáu": 6, "bảy": 7, "bẩy": 7, "tám": 8, "chín": 9, "mười": 10, "chục": 10, "rưỡi": 0.5, "nửa": 0.5,
}


def nfc(text: str) -> str:
    return unicodedata.normalize("NFC", text or "")


def strip_accents(text: str) -> str:
    text = unicodedata.normalize("NFD", nfc(text).replace("đ", "d").replace("Đ", "D"))
    return "".join(c for c in text if unicodedata.category(c) != "Mn")


def normalize_text(text: str) -> str:
    """Chuẩn hoá unicode, khoảng trắng và sửa lỗi chính tả nông nghiệp phổ biến."""
    t = nfc(text).strip()
    t = re.sub(r"\s+", " ", t)
    for pattern, repl in CORRECTIONS.items():
        t = re.sub(pattern, repl, t, flags=re.IGNORECASE)
    return t


def extract_json(text: str) -> dict:
    """Lấy object JSON đầu tiên từ output của LLM (chịu được ```json ...``` hoặc text thừa)."""
    if not text:
        raise ValueError("LLM trả về rỗng")
    s = text.strip()
    s = re.sub(r"^```(?:json)?\s*|\s*```$", "", s, flags=re.IGNORECASE)
    try:
        obj = json.loads(s)
        if isinstance(obj, dict):
            return obj
    except json.JSONDecodeError:
        pass
    # quét tìm {...} cân bằng ngoặc
    start = s.find("{")
    while start != -1:
        depth, in_str, esc = 0, False, False
        for i in range(start, len(s)):
            ch = s[i]
            if in_str:
                if esc:
                    esc = False
                elif ch == "\\":
                    esc = True
                elif ch == '"':
                    in_str = False
                continue
            if ch == '"':
                in_str = True
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    try:
                        return json.loads(s[start : i + 1])
                    except json.JSONDecodeError:
                        break
        start = s.find("{", start + 1)
    raise ValueError(f"Không đọc được JSON từ LLM: {text[:200]}")
