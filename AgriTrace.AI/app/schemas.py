"""Pydantic schema cho input/output. Khớp đúng định dạng JSON trong system prompt."""
from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

HANH_DONG = ["Làm đất", "Gieo trồng", "Phun thuốc", "Bón phân", "Tưới nước", "Làm cỏ", "Thu hoạch", "Khác"]
LOI_CHUAN = ["Dập nát", "Sâu hại", "Nấm mốc", "Méo vẹo"]
KET_LUAN_DAT = "ĐẠT CHUẨN (Đủ điều kiện chuyển sơ chế)"
KET_LUAN_KHONG_DAT = "KHÔNG ĐẠT (Yêu cầu phân loại lại)"


# ----------------------------- CHẾ ĐỘ 1 -----------------------------
class DiaryEntry(BaseModel):
    mode: Literal["DIARY_EXTRACTION"] = "DIARY_EXTRACTION"
    hanh_dong: str = "Khác"
    loai_vat_tu: Optional[str] = None
    lieu_luong: Optional[str] = None
    vi_tri: Optional[str] = None
    thoi_gian: Optional[str] = None
    tom_tat: str = ""


class DiaryTextRequest(BaseModel):
    text: str = Field(..., min_length=1, examples=["Sáng nay phun 2 bình thuốc sâu sinh học cho luống cà chua số 1"])


class DiaryResponse(DiaryEntry):
    transcript: Optional[str] = Field(None, description="Văn bản gốc (sau STT nếu gửi audio)")
    van_ban_da_chuan_hoa: Optional[str] = None
    nguon_phan_tich: str = Field("llm", description="llm | rule")


# ----------------------------- CHẾ ĐỘ 2 -----------------------------
class Detection(BaseModel):
    loai_qua: str
    trang_thai: str  # tot | dap_nat | sau_hai | nam_moc | meo_veo
    loi: Optional[str] = None  # nhãn lỗi tiếng Việt, None nếu quả tốt
    do_tin_cay: float
    bbox_xyxy: list[float]


class QCResult(BaseModel):
    mode: Literal["QC_INSPECTION"] = "QC_INSPECTION"
    tong_so_qua: int
    so_qua_dat_chuan: int
    so_qua_loi: int
    ty_le_dat_chuan_phan_tram: float
    danh_sach_loi_phat_hien: list[str]
    ket_luan_qc: str
    ghi_chu_qc: str


class QCResponse(QCResult):
    nguon_phan_tich: str = Field("yolo", description="yolo | gemini | openai")
    thong_ke_loi: dict[str, int] = Field(default_factory=dict)
    thong_ke_loai_qua: dict[str, int] = Field(default_factory=dict)
    chi_tiet: list[Detection] = Field(default_factory=list)
    anh_kiem_dinh_base64: Optional[str] = Field(None, description="Ảnh JPEG đã khoanh vùng (base64)")
    anh_kiem_dinh_path: Optional[str] = None


# ----------------------------- CHẾ ĐỘ 3 -----------------------------
class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class AssistantRequest(BaseModel):
    question: str = Field(..., min_length=1)
    role: Literal["consumer", "farmer"] = "consumer"
    lot_context: Optional[dict[str, Any]] = Field(
        None, description="Dữ liệu lô hàng do backend gửi (nông trại, nhật ký, QC, vận chuyển)"
    )
    history: list[ChatMessage] = Field(default_factory=list)


class AssistantResponse(BaseModel):
    mode: Literal["ASSISTANT"] = "ASSISTANT"
    answer: str
    nguon_phan_tich: str = "llm"


# ----------------------------- PHI -----------------------------
class SprayRecord(BaseModel):
    loai_vat_tu: str
    ngay: str = Field(..., description="YYYY-MM-DD hoặc ISO datetime")
    phi_ngay: Optional[int] = Field(None, description="Nếu backend đã biết PHI theo nhãn đăng ký thì truyền vào")


class PHICheckRequest(BaseModel):
    ngay_thu_hoach: str
    danh_sach_phun: list[SprayRecord]


class PHIItem(BaseModel):
    loai_vat_tu: str
    ngay_phun: str
    phi_ngay: Optional[int]
    so_ngay_thuc_te: int
    dat: bool
    cam_su_dung: bool = False
    ghi_chu: str = ""


class PHICheckResponse(BaseModel):
    dat_tat_ca: bool
    chi_tiet: list[PHIItem]
    ket_luan: str
