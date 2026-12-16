"""CHẾ ĐỘ 1 – Trích xuất nhật ký canh tác từ lời nói của nông dân.

Luồng: văn bản (từ STT) -> chuẩn hoá/sửa chính tả -> LLM trích xuất JSON -> kiểm tra & chuẩn hoá schema.
Nếu chưa có LLM (hoặc LLM lỗi) thì dùng bộ trích xuất theo luật (regex) để hệ thống vẫn chạy được offline.
"""
from __future__ import annotations

import logging
import re
from typing import Optional

from .llm import LLMUnavailable, llm
from .prompts import DIARY_HINT
from .schemas import HANH_DONG, DiaryResponse
from .text_utils import NUMBER_WORDS, extract_json, normalize_text, strip_accents

log = logging.getLogger(__name__)

# ---------------------------------------------------------------- luật nhận diện hành động
ACTION_PATTERNS: list[tuple[str, str]] = [
    ("Phun thuốc", r"\b(phun|xịt|rải thuốc|tiêm thuốc)\b"),
    ("Bón phân", r"\b(bón|rải phân|vãi phân|tưới phân|bổ sung phân)\b"),
    ("Tưới nước", r"\b(tưới)\b"),
    ("Thu hoạch", r"\b(thu hoạch|hái|cắt rau|nhổ rau|thu hái)\b"),
    ("Làm cỏ", r"\b(làm cỏ|nhổ cỏ|dọn cỏ|phát cỏ|xới cỏ|cắt cỏ)\b"),
]

UNITS = (
    r"bình|lít|lit|l|ml|cc|kg|ký|kí|cân|gam|gram|g|lạng|tạ|bao|gói|chai|xô|thùng|khối|m3|"
    r"phút|tiếng|gáo|ca|lon|muỗng|thìa|nắp"
)
NUM_WORD_RE = "|".join(sorted((re.escape(w) for w in NUMBER_WORDS), key=len, reverse=True))
NUMBER = rf"(?:\d+(?:[.,]\d+)?|(?:{NUM_WORD_RE})(?:\s+(?:{NUM_WORD_RE}))*)"
DOSE_RE = re.compile(
    rf"\b{NUMBER}\s*(?:{UNITS})\b(?:\s*(?:rưỡi))?"
    rf"(?:\s*(?:/|một|mỗi|cho mỗi|trên)\s*(?:sào|ha|héc ta|công|gốc|cây|luống|bình|m2|mét vuông))?",
    re.IGNORECASE,
)
LOCATION_RE = re.compile(
    r"\b(luống|lô|ruộng|thửa|vườn|nhà màng|nhà lưới|nhà kính|khu|hàng|dãy|khoảnh)"
    r"(?:\s+(?!lúc\b|vào\b|khoảng\b|cho\b|sáng\b|chiều\b|tối\b|trưa\b|được\b)[^\s,.\d]+){0,3}?\s*(?:số\s+)?(\d+|[A-Z]\d*\b|" + NUM_WORD_RE + r")\b",
    re.IGNORECASE,
)
LOCATION_SIMPLE_RE = re.compile(r"\b(vườn|ruộng|nhà màng|nhà lưới|nhà kính)(?:\s+[^\s,.]+){0,2}", re.IGNORECASE)
TIME_RES = [
    re.compile(r"\b\d{1,2}\s*(?:giờ|h|g)(?:\s*\d{1,2})?(?:\s*(?:phút|kém\s*\d+))?(?:\s*(?:sáng|trưa|chiều|tối|đêm))?(?:\s*(?:nay|qua|mai))?", re.I),
    re.compile(r"\b(?:sáng|trưa|chiều|tối|đêm|sáng sớm|chiều tối|sớm)\s+(?:nay|qua|hôm qua|hôm nay|mai|hôm kia)\b", re.I),
    re.compile(r"\bhôm\s+(?:nay|qua|kia)\b", re.I),
    re.compile(r"\bngày\s+\d{1,2}(?:\s*(?:/|-|tháng)\s*\d{1,2})?(?:\s*(?:/|-|năm)\s*\d{2,4})?", re.I),
    re.compile(r"\b(?:vừa xong|vừa mới|mới xong|lúc nãy|ban nãy|sáng nay|chiều nay|tối nay|trưa nay)\b", re.I),
]
STOP_WORDS = {
    "cho", "ở", "tại", "trên", "vào", "lúc", "khoảng", "với", "luống", "lô", "ruộng", "vườn", "thửa",
    "sáng", "trưa", "chiều", "tối", "đêm", "hôm", "ngày", "xong", "rồi", "nhé", "nha", "khu", "hàng",
    "dãy", "nhà", "mỗi", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín", "mười", "và",
    "để", "cả", "hết", "toàn", "bộ", "đã", "đều", "quanh", "gốc",
}


def _detect_action(text: str) -> tuple[str, int]:
    best = ("Khác", 10**9, -1)
    for name, pat in ACTION_PATTERNS:
        m = re.search(pat, text, re.IGNORECASE)
        if m and m.start() < best[1]:
            best = (name, m.start(), m.end())
    if best[0] == "Khác" and re.search(r"\bthuốc\b", text, re.I):
        m = re.search(r"\bthuốc\b", text, re.I)
        return "Phun thuốc", m.start()
    if best[0] == "Khác" and re.search(r"\bphân\b", text, re.I):
        m = re.search(r"\bphân\b", text, re.I)
        return "Bón phân", m.start()
    return best[0], best[2]


def _collect_phrase(text: str, start: int, max_tokens: int = 7) -> Optional[str]:
    tokens = []
    for tok in re.findall(r"[^\s,.;!?]+|[,.;!?]", text[start:]):
        low = tok.lower()
        if low in ",.;!?" or low in STOP_WORDS or re.fullmatch(r"\d+([.,]\d+)?", low):
            if tokens:
                break
            if low in ",.;!?":
                break
            continue
        tokens.append(tok)
        if len(tokens) >= max_tokens:
            break
    return " ".join(tokens) or None


def _extract_material(text: str, action: str, action_end: int) -> Optional[str]:
    t = DOSE_RE.sub(" ", text)  # bỏ liều lượng để không lẫn vào tên vật tư
    t = re.sub(r"\s+", " ", t)
    if action == "Phun thuốc":
        m = re.search(r"\b(thuốc|chế phẩm|dung dịch)\b", t, re.I)
        if m:
            return _collect_phrase(t, m.start())
        # "phun Regent cho luống 2" -> lấy cụm sau động từ
        m = re.search(r"\b(phun|xịt)\b", t, re.I)
        if m:
            return _collect_phrase(t, m.end())
    if action == "Bón phân":
        m = re.search(r"\b(phân|vôi|chế phẩm)\b", t, re.I)
        if m:
            return _collect_phrase(t, m.start())
        m = re.search(r"\bbón\b", t, re.I)
        if m:
            return _collect_phrase(t, m.end())
    return None


def _extract_location(text: str) -> Optional[str]:
    m = LOCATION_RE.search(text)
    if m:
        return m.group(0).strip()
    m = LOCATION_SIMPLE_RE.search(text)
    return m.group(0).strip() if m else None


def _extract_time(text: str) -> Optional[str]:
    found: list[tuple[int, int]] = []
    for rx in TIME_RES:
        for m in rx.finditer(text):
            if not any(s <= m.start() < e for s, e in found):
                found.append((m.start(), m.end()))
    if not found:
        return None
    found.sort()
    return " ".join(text[s:e].strip() for s, e in found[:2])


def _summary(d: dict) -> str:
    action = d["hanh_dong"] if d["hanh_dong"] != "Khác" else "Hoạt động"
    mat = d.get("loai_vat_tu")
    # tránh lặp "Phun thuốc thuốc sâu", "Bón phân phân NPK"
    if mat and action in ("Phun thuốc", "Bón phân") and mat.lower().startswith(action.split()[1]):
        parts = [action.split()[0], mat]
    else:
        parts = [action] + ([mat] if mat else [])
    if d.get("lieu_luong"):
        parts.append(f"({d['lieu_luong']})")
    if d.get("vi_tri"):
        parts.append(f"tại {d['vi_tri']}")
    if d.get("thoi_gian"):
        parts.append(f"vào {d['thoi_gian'].lower()}")
    s = " ".join(parts)
    return s[0].upper() + s[1:] + "."


def extract_rule_based(text: str) -> dict:
    t = normalize_text(text)
    action, action_end = _detect_action(t)
    time_spans = [m.span() for rx in TIME_RES for m in rx.finditer(t)]
    dose = next((m for m in DOSE_RE.finditer(t)
                 if not any(a <= m.start() < b for a, b in time_spans)), None)
    d = {
        "mode": "DIARY_EXTRACTION",
        "hanh_dong": action,
        "loai_vat_tu": _extract_material(t, action, action_end),
        "lieu_luong": dose.group(0).strip() if dose else None,
        "vi_tri": _extract_location(t),
        "thoi_gian": _extract_time(t),
    }
    d["tom_tat"] = _summary(d)
    return d


# ---------------------------------------------------------------- chuẩn hoá output LLM
def _coerce_action(value: Optional[str]) -> str:
    if not value:
        return "Khác"
    v = strip_accents(str(value)).lower()
    for a in HANH_DONG:
        if strip_accents(a).lower() in v:
            return a
    aliases = {"xit": "Phun thuốc", "phun": "Phun thuốc", "bon": "Bón phân", "tuoi": "Tưới nước",
               "hai": "Thu hoạch", "co": "Làm cỏ"}
    for k, a in aliases.items():
        if re.search(rf"\b{k}\b", v):
            return a
    return "Khác"


def _clean(v) -> Optional[str]:
    if v is None:
        return None
    s = str(v).strip()
    return None if s.lower() in {"", "null", "none", "không", "không có", "n/a", "khong"} else s


def sanitize(raw: dict) -> dict:
    d = {
        "mode": "DIARY_EXTRACTION",
        "hanh_dong": _coerce_action(raw.get("hanh_dong")),
        "loai_vat_tu": _clean(raw.get("loai_vat_tu")),
        "lieu_luong": _clean(raw.get("lieu_luong")),
        "vi_tri": _clean(raw.get("vi_tri")),
        "thoi_gian": _clean(raw.get("thoi_gian")),
        "tom_tat": _clean(raw.get("tom_tat")) or "",
    }
    if not d["tom_tat"]:
        d["tom_tat"] = _summary(d)
    return d


def extract_diary(text: str, transcript: Optional[str] = None, use_llm: bool = True) -> DiaryResponse:
    normalized = normalize_text(text)
    source = "rule"
    data: dict
    if use_llm and llm.enabled:
        try:
            raw = extract_json(llm.generate(DIARY_HINT + normalized, json_mode=True))
            data = sanitize(raw)
            source = "llm"
        except (LLMUnavailable, ValueError) as e:
            log.warning("LLM trích xuất lỗi, dùng luật: %s", e)
            data = extract_rule_based(normalized)
    else:
        data = extract_rule_based(normalized)
    return DiaryResponse(
        **data, transcript=transcript if transcript is not None else text,
        van_ban_da_chuan_hoa=normalized, nguon_phan_tich=source,
    )
