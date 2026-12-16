"""Kiểm tra thời gian cách ly an toàn (PHI – Pre-Harvest Interval) cho lô hàng.

Dùng ở trang truy xuất cho người tiêu dùng ("đã cách ly đủ ngày an toàn chưa") và để cảnh báo
nông dân trước khi báo thu hoạch.
"""
from __future__ import annotations

import json
import re
from datetime import date, datetime
from functools import lru_cache
from typing import Optional

from .config import settings
from .schemas import PHICheckRequest, PHICheckResponse, PHIItem
from .text_utils import strip_accents


@lru_cache
def load_phi_table() -> dict:
    with open(settings.phi_file, encoding="utf-8") as f:
        return json.load(f)


def _key(s: str) -> str:
    return re.sub(r"\s+", " ", strip_accents(s).lower()).strip()


def lookup(name: str) -> tuple[Optional[int], bool, Optional[str]]:
    """Trả về (phi_ngay, cam_su_dung, ten_hoat_chat_khop)."""
    table = load_phi_table()
    k = _key(name)
    for item in table.get("cam_su_dung", []):
        for a in [item["ten"], *item.get("alias", [])]:
            if re.search(rf"(?<![a-z0-9]){re.escape(_key(a))}(?![a-z0-9])", k):
                return None, True, item["ten"]
    for item in table.get("hoat_chat", []):
        for a in [item["ten"], *item.get("alias", [])]:
            if re.search(rf"(?<![a-z0-9]){re.escape(_key(a))}(?![a-z0-9])", k):
                return int(item["phi_ngay"]), False, item["ten"]
    return None, False, None


def _parse_date(s: str) -> date:
    s = s.strip()
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return datetime.strptime(s[:10], fmt).date()
        except ValueError:
            continue
    return datetime.fromisoformat(s.replace("Z", "+00:00")).date()


def check_phi(req: PHICheckRequest) -> PHICheckResponse:
    table = load_phi_table()
    default_phi = int(table.get("mac_dinh_khi_khong_ro", 14))
    harvest = _parse_date(req.ngay_thu_hoach)
    items: list[PHIItem] = []
    for rec in req.danh_sach_phun:
        sprayed = _parse_date(rec.ngay)
        days = (harvest - sprayed).days
        phi, banned, matched = lookup(rec.loai_vat_tu)
        note = ""
        if rec.phi_ngay is not None:
            phi, note = rec.phi_ngay, "PHI theo nhãn do hệ thống cung cấp."
        elif banned:
            note = f"Hoạt chất {matched} đã bị loại khỏi danh mục thuốc BVTV được phép sử dụng tại Việt Nam."
        elif phi is not None:
            note = f"Khớp hoạt chất {matched}, PHI tham khảo {phi} ngày (cần đối chiếu nhãn)."
        elif re.search(r"\bphan\b", _key(rec.loai_vat_tu)):
            phi, note = 0, "Phân bón – không áp dụng thời gian cách ly thuốc BVTV."
        else:
            phi, note = default_phi, f"Chưa có trong bảng tham khảo, áp dụng mặc định thận trọng {default_phi} ngày."
        ok = (not banned) and phi is not None and days >= phi
        if days < 0:
            ok, note = False, note + " Ngày phun sau ngày thu hoạch – dữ liệu cần kiểm tra lại."
        items.append(PHIItem(loai_vat_tu=rec.loai_vat_tu, ngay_phun=sprayed.isoformat(), phi_ngay=phi,
                             so_ngay_thuc_te=days, dat=ok, cam_su_dung=banned, ghi_chu=note.strip()))
    all_ok = all(i.dat for i in items)
    if not items:
        msg = "Không có lần phun thuốc nào được ghi nhận trước thu hoạch."
    elif all_ok:
        msg = "Tất cả các lần phun thuốc đều đã đủ thời gian cách ly trước khi thu hoạch."
    else:
        bad = [i for i in items if not i.dat]
        if any(i.cam_su_dung for i in bad):
            msg = "CẢNH BÁO: phát hiện vật tư thuộc danh mục cấm sử dụng."
        else:
            msg = f"CHƯA ĐỦ thời gian cách ly với {len(bad)} lần phun – không nên thu hoạch/xuất bán."
    return PHICheckResponse(dat_tat_ca=all_ok, chi_tiet=items, ket_luan=msg)
