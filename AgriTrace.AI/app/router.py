"""Bộ định tuyến chế độ: ảnh -> QC, văn bản kể việc -> Nhật ký, câu hỏi -> Trợ lý."""
from __future__ import annotations

import logging
import re

from .llm import LLMUnavailable, llm
from .prompts import CLASSIFY_HINT
from .text_utils import extract_json, normalize_text

log = logging.getLogger(__name__)

QUESTION_PATTERNS = [
    r"\?\s*$", r"\bcó\b.+\bkhông\s*$", r"\bbao (lâu|nhiêu|giờ)\b", r"\blà gì\b", r"\b(như )?thế nào\b",
    r"\bra sao\b", r"\b(tại|vì) sao\b", r"\bkhi nào\b", r"\bở đâu\b", r"\bđược (không|chưa)\b",
    r"\bchưa\s*$", r"\bnên\b.+\b(không|gì|nào)\b", r"\bmấy ngày\b", r"\bcách ly\b", r"\bhỏi\b",
    r"^(ai|gì|sao|tại sao|làm sao|làm thế nào|cho (tôi|em|mình) hỏi)\b", r"\bnguồn gốc\b", r"\bxuất xứ\b",
    r"\ban toàn\b.*\b(không|chưa)\b",
]
DIARY_PATTERNS = [
    r"\b(vừa|đã|mới) (phun|xịt|bón|tưới|hái|thu hoạch|làm cỏ|nhổ cỏ)\b",
    r"^(sáng|trưa|chiều|tối|hôm) (nay|qua)\b",
    r"\b(phun|xịt|bón|tưới|thu hoạch|làm cỏ|nhổ cỏ)\b.*\b(luống|lô|ruộng|vườn|bình|kg|lít)\b",
]


def heuristic_mode(text: str) -> tuple[str, float]:
    t = normalize_text(text).lower()
    q = sum(1 for p in QUESTION_PATTERNS if re.search(p, t))
    d = sum(1 for p in DIARY_PATTERNS if re.search(p, t))
    if q > d:
        return "QUESTION", min(1.0, 0.5 + 0.2 * (q - d))
    if d > q:
        return "DIARY", min(1.0, 0.5 + 0.2 * (d - q))
    return "DIARY" if d else "QUESTION", 0.4


def classify_text(text: str) -> str:
    label, conf = heuristic_mode(text)
    if conf >= 0.7 or not llm.enabled:
        return label
    try:
        out = extract_json(llm.generate(CLASSIFY_HINT + text, json_mode=True, temperature=0))
        lab = str(out.get("label", "")).upper()
        return lab if lab in ("DIARY", "QUESTION") else label
    except (LLMUnavailable, ValueError) as e:
        log.warning("Phân loại bằng LLM lỗi: %s", e)
        return label
