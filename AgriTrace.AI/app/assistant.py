"""CHẾ ĐỘ 3 – Trợ lý truy xuất (người tiêu dùng) & tư vấn nông nghiệp (nông dân).

Backend truyền `lot_context` (dữ liệu thật của lô hàng lấy từ DB) để LLM chỉ giải thích dựa trên dữ liệu
thật, không bịa. Nếu chưa có LLM, trả lời bằng mẫu soạn sẵn từ dữ liệu lô hàng.
"""
from __future__ import annotations

import json
import logging
from typing import Any

from .llm import LLMUnavailable, llm
from .phi import lookup
from .prompts import ASSISTANT_HINT_CONSUMER, ASSISTANT_HINT_FARMER
from .schemas import AssistantRequest, AssistantResponse

log = logging.getLogger(__name__)


def summarize_lot(ctx: dict[str, Any]) -> str:
    """Tóm tắt dòng thời gian lô hàng thành văn bản (không cần LLM).

    Định dạng lot_context gợi ý (backend có thể gửi thiếu trường):
    {
      "ma_lo": "LO-2026-0012", "san_pham": "Cà chua", "nong_trai": "HTX X", "dia_chi": "...",
      "tieu_chuan": "VietGAP", "ngay_gieo": "2026-08-01", "ngay_thu_hoach": "2026-11-20",
      "nhat_ky": [{"ngay": "...", "hanh_dong": "...", "loai_vat_tu": "...", "lieu_luong": "...", "vi_tri": "..."}],
      "qc": {"ty_le_dat_chuan_phan_tram": 94, "ket_luan_qc": "...", "nguoi_duyet": "...", "thoi_gian": "..."},
      "phi": {"dat_tat_ca": true, "ket_luan": "..."},
      "van_chuyen": [{"thoi_gian": "...", "trang_thai": "...", "nguoi_quet": "...", "vi_tri": "..."}]
    }
    """
    lines: list[str] = []
    sp = ctx.get("san_pham", "Sản phẩm")
    head = f"{sp} thuộc lô {ctx.get('ma_lo', '(không rõ mã)')}"
    if ctx.get("nong_trai"):
        head += f", trồng tại {ctx['nong_trai']}"
        if ctx.get("dia_chi"):
            head += f" ({ctx['dia_chi']})"
    if ctx.get("tieu_chuan"):
        head += f", canh tác theo tiêu chuẩn {ctx['tieu_chuan']}"
    lines.append(head + ".")
    if ctx.get("ngay_gieo") or ctx.get("ngay_thu_hoach"):
        lines.append(f"Gieo trồng: {ctx.get('ngay_gieo', '?')} – Thu hoạch: {ctx.get('ngay_thu_hoach', '?')}.")
    nk = ctx.get("nhat_ky") or []
    if nk:
        lines.append(f"Nhật ký chăm sóc ghi nhận {len(nk)} hoạt động:")
        for e in nk[:15]:
            seg = f"- {e.get('ngay', '')}: {e.get('hanh_dong', '')}"
            if e.get("loai_vat_tu"):
                seg += f" {e['loai_vat_tu']}"
            if e.get("lieu_luong"):
                seg += f" ({e['lieu_luong']})"
            lines.append(seg)
    phi = ctx.get("phi")
    if phi:
        lines.append(("✅ " if phi.get("dat_tat_ca") else "⚠️ ") + str(phi.get("ket_luan", "")))
    qc = ctx.get("qc")
    if qc:
        lines.append(
            f"Kiểm định AI: đạt {qc.get('ty_le_dat_chuan_phan_tram', '?')}% – {qc.get('ket_luan_qc', '')}"
            + (f", duyệt bởi {qc['nguoi_duyet']}" if qc.get("nguoi_duyet") else "")
            + (f" lúc {qc['thoi_gian']}" if qc.get("thoi_gian") else "") + "."
        )
    vc = ctx.get("van_chuyen") or []
    if vc:
        lines.append("Hành trình vận chuyển:")
        for v in vc:
            lines.append(f"- {v.get('thoi_gian', '')}: {v.get('trang_thai', '')}"
                         + (f" ({v['vi_tri']})" if v.get("vi_tri") else ""))
    return "\n".join(lines)


def _farmer_fallback(question: str) -> str:
    phi, banned, matched = lookup(question)
    if banned:
        return (f"{matched} đã bị loại khỏi danh mục thuốc BVTV được phép sử dụng tại Việt Nam, bác không nên dùng. "
                "Hãy hỏi cán bộ khuyến nông hoặc cửa hàng vật tư để chọn thuốc thay thế phù hợp.")
    if phi is not None:
        return (f"Với hoạt chất {matched}, thời gian cách ly tham khảo khoảng {phi} ngày kể từ lần phun cuối đến khi "
                "thu hoạch. Bác nhớ đối chiếu số ngày ghi trên nhãn chai thuốc đang dùng nhé.")
    return ("Hiện trợ lý chưa kết nối mô hình ngôn ngữ nên chỉ tra cứu được thời gian cách ly theo tên hoạt chất. "
            "Bác thử hỏi kèm tên thuốc (ví dụ: 'Abamectin cách ly mấy ngày?').")


def answer(req: AssistantRequest) -> AssistantResponse:
    hint = ASSISTANT_HINT_CONSUMER if req.role == "consumer" else ASSISTANT_HINT_FARMER
    prompt = hint
    if req.lot_context:
        prompt += "\n\nDỮ LIỆU LÔ HÀNG (JSON từ hệ thống):\n" + json.dumps(req.lot_context, ensure_ascii=False, default=str)
    prompt += "\n\nCÂU HỎI: " + req.question.strip()
    if llm.enabled:
        try:
            text = llm.generate(prompt, history=[m.model_dump() for m in req.history[-10:]], temperature=0.4)
            return AssistantResponse(answer=text.strip(), nguon_phan_tich="llm")
        except LLMUnavailable as e:
            log.warning("LLM lỗi, dùng trả lời mẫu: %s", e)
    if req.role == "consumer":
        if req.lot_context:
            return AssistantResponse(answer=summarize_lot(req.lot_context), nguon_phan_tich="template")
        return AssistantResponse(answer="Vui lòng quét mã QR trên bao bì để xem thông tin lô hàng.", nguon_phan_tich="template")
    return AssistantResponse(answer=_farmer_fallback(req.question), nguon_phan_tich="template")
