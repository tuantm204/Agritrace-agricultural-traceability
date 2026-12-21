"""Chạy: pytest -q   (không cần API key, không cần model thật – LLM được giả lập)."""
from __future__ import annotations

import io
import json

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import diary, router
from app.llm import llm
from app.main import app
from app.phi import check_phi
from app.qc import build_result, parse_class_name
from app.schemas import KET_LUAN_DAT, KET_LUAN_KHONG_DAT, Detection, PHICheckRequest
from app.text_utils import extract_json, normalize_text

client = TestClient(app)


@pytest.fixture
def no_llm(monkeypatch):
    monkeypatch.setattr(type(llm), "enabled", property(lambda self: False))


# ------------------------------------------------------------------ CHẾ ĐỘ 1
@pytest.mark.parametrize("text, expect", [
    ("Sáng nay phun 2 bình thuốc sâu sinh học cho luống cà chua số 1",
     {"hanh_dong": "Phun thuốc", "loai_vat_tu": "thuốc sâu sinh học", "lieu_luong": "2 bình",
      "vi_tri": "luống cà chua số 1", "thoi_gian": "Sáng nay"}),
    ("Chiều nay fun thuốc sâu cho luốn số 2",
     {"hanh_dong": "Phun thuốc", "loai_vat_tu": "thuốc sâu", "vi_tri": "luống số 2", "thoi_gian": "Chiều nay"}),
    ("Bón 5 kg phân NPK 16-16-8 cho lô B sáng hôm qua",
     {"hanh_dong": "Bón phân", "loai_vat_tu": "phân NPK 16-16-8", "lieu_luong": "5 kg", "vi_tri": "lô B"}),
    ("tưới nước 30 phút cho vườn rau cải lúc 5 giờ chiều",
     {"hanh_dong": "Tưới nước", "lieu_luong": "30 phút", "thoi_gian": "5 giờ chiều"}),
    ("hôm nay hái cà chua luống 3", {"hanh_dong": "Thu hoạch", "vi_tri": "luống 3"}),
    ("nhổ cỏ luống số ba", {"hanh_dong": "Làm cỏ"}),
    ("Ngày 15/12/2026, tôi làm đất, cày xới và phơi đất trong nhà kính 1 rồi rắc vôi khử khuẩn nền đất.",
     {"hanh_dong": "Làm đất", "vi_tri": "nhà kính 1", "thoi_gian": "Ngày 15/12/2026"}),
    ("Sáng nay gieo hạt cà chua ở luống 2", {"hanh_dong": "Gieo trồng", "vi_tri": "luống 2"}),
])
def test_rule_based_extraction(text, expect):
    out = diary.extract_rule_based(text)
    assert out["mode"] == "DIARY_EXTRACTION"
    for k, v in expect.items():
        assert out[k] == v, (k, out)
    assert out["tom_tat"]


def test_sanitize_llm_output():
    raw = {"hanh_dong": "phun thuoc tru sau", "loai_vat_tu": "null", "lieu_luong": "", "vi_tri": "Luống 1"}
    out = diary.sanitize(raw)
    assert out["hanh_dong"] == "Phun thuốc" and out["loai_vat_tu"] is None and out["lieu_luong"] is None
    assert out["tom_tat"]


def test_diary_uses_llm(monkeypatch):
    monkeypatch.setattr(type(llm), "enabled", property(lambda self: True))
    monkeypatch.setattr(llm, "generate", lambda *a, **k: '```json\n{"mode":"DIARY_EXTRACTION","hanh_dong":"Bón phân",'
                        '"loai_vat_tu":"Phân hữu cơ","lieu_luong":"3 bao","vi_tri":"Lô A","thoi_gian":null,'
                        '"tom_tat":"Bón 3 bao phân hữu cơ cho lô A"}\n```')
    r = client.post("/ai/diary/text", json={"text": "bón 3 bao phân hữu cơ lô A"})
    assert r.status_code == 200
    assert r.json()["nguon_phan_tich"] == "llm" and r.json()["lieu_luong"] == "3 bao"


def test_diary_endpoint_fallback(no_llm):
    r = client.post("/ai/diary/text", json={"text": "Sáng nay phun 2 bình thuốc sâu sinh học cho luống 1"})
    assert r.status_code == 200
    body = r.json()
    assert body["hanh_dong"] == "Phun thuốc" and body["nguon_phan_tich"] == "rule"


def test_normalize_and_json():
    assert "phun thuốc sâu" in normalize_text("fun thuốc xâu")
    assert extract_json('Kết quả: {"a": {"b": 1}} xong') == {"a": {"b": 1}}


# ------------------------------------------------------------------ CHẾ ĐỘ 2
def _det(loi=None):
    return Detection(loai_qua="Cà chua", trang_thai="tot" if loi is None else "hong", loi=loi,
                     do_tin_cay=0.9, bbox_xyxy=[0, 0, 10, 10])


def test_qc_threshold_pass():
    r = build_result([_det()] * 9 + [_det("Dập nát")], "yolo")
    assert r.ty_le_dat_chuan_phan_tram == 90.0 and r.ket_luan_qc == KET_LUAN_DAT
    assert r.danh_sach_loi_phat_hien == ["Dập nát"]


def test_qc_threshold_fail():
    r = build_result([_det()] * 8 + [_det("Nấm mốc"), _det("Sâu hại")], "yolo")
    assert r.ty_le_dat_chuan_phan_tram == 80.0 and r.ket_luan_qc == KET_LUAN_KHONG_DAT
    assert r.danh_sach_loi_phat_hien == ["Sâu hại", "Nấm mốc"]  # theo thứ tự chuẩn
    assert r.so_qua_loi == 2


def test_qc_empty():
    r = build_result([], "yolo")
    assert r.tong_so_qua == 0 and r.ket_luan_qc == KET_LUAN_KHONG_DAT


@pytest.mark.parametrize("name, fruit, status", [
    ("ca_chua__tot", "Cà chua", "tot"), ("tao__nam_moc", "Táo", "nam_moc"),
    ("rotten", "Không rõ", "hong"), ("fresh_apple", "Không rõ", "tot"),
])
def test_parse_class(name, fruit, status):
    assert parse_class_name(name) == (fruit, status)


def test_qc_endpoint_rejects_non_image():
    r = client.post("/ai/qc", files={"image": ("a.txt", b"hello", "text/plain")})
    assert r.status_code == 415


def test_qc_endpoint_vlm_fallback(monkeypatch, tmp_path):
    from app import qc as qcmod
    from app.config import settings

    monkeypatch.setattr(settings, "yolo_weights", tmp_path / "missing.pt")
    monkeypatch.setattr(settings, "qc_output_dir", tmp_path)
    monkeypatch.setattr(type(llm), "enabled", property(lambda self: True))
    fake = {"mode": "QC_INSPECTION", "tong_so_qua": 2, "chi_tiet": [
        {"box_2d": [100, 100, 300, 300], "loai_qua": "Cà chua", "loi": None},
        {"box_2d": [400, 400, 600, 600], "loai_qua": "Cà chua", "loi": "Dập nát"}]}
    monkeypatch.setattr(qcmod.llm, "generate", lambda *a, **k: json.dumps(fake))
    buf = io.BytesIO()
    Image.new("RGB", (200, 200), (200, 50, 50)).save(buf, "JPEG")
    r = client.post("/ai/qc", files={"image": ("tray.jpg", buf.getvalue(), "image/jpeg")})
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["tong_so_qua"] == 2 and b["so_qua_loi"] == 1 and b["ty_le_dat_chuan_phan_tram"] == 50.0
    assert b["anh_kiem_dinh_base64"]


# ------------------------------------------------------------------ CHẾ ĐỘ 3 + PHI + router
def test_router():
    assert router.heuristic_mode("Sáng nay phun thuốc sâu cho luống 1")[0] == "DIARY"
    assert router.heuristic_mode("Thuốc Abamectin cách ly mấy ngày?")[0] == "QUESTION"
    assert router.heuristic_mode("Rau này có an toàn không")[0] == "QUESTION"


def test_phi_check():
    req = PHICheckRequest(ngay_thu_hoach="2026-11-20", danh_sach_phun=[
        {"loai_vat_tu": "Abamectin 1.8EC", "ngay": "2026-11-10"},
        {"loai_vat_tu": "thuốc sinh học Bt", "ngay": "2026-11-16"},
    ])
    r = check_phi(req)
    assert r.dat_tat_ca and r.chi_tiet[0].phi_ngay == 7 and r.chi_tiet[0].so_ngay_thuc_te == 10


def test_phi_banned_and_short():
    r = check_phi(PHICheckRequest(ngay_thu_hoach="2026-11-20", danh_sach_phun=[
        {"loai_vat_tu": "Regent 800WG", "ngay": "2026-10-01"},
        {"loai_vat_tu": "Mancozeb", "ngay": "2026-11-17"},
    ]))
    assert not r.dat_tat_ca and r.chi_tiet[0].cam_su_dung and not r.chi_tiet[1].dat


def test_assistant_template(no_llm):
    ctx = {"ma_lo": "LO-01", "san_pham": "Cà chua", "nong_trai": "HTX Đà Lạt", "tieu_chuan": "VietGAP",
           "qc": {"ty_le_dat_chuan_phan_tram": 94, "ket_luan_qc": KET_LUAN_DAT},
           "van_chuyen": [{"thoi_gian": "2026-11-21 08:00", "trang_thai": "Đã lên kệ"}]}
    r = client.post("/ai/assistant", json={"question": "Rau này từ đâu?", "role": "consumer", "lot_context": ctx})
    assert r.status_code == 200 and "HTX Đà Lạt" in r.json()["answer"]


def test_process_routes_text(no_llm):
    r = client.post("/ai/process", data={"text": "Chiều nay bón 2 kg phân urê cho luống 3"})
    assert r.json()["mode"] == "DIARY_EXTRACTION"
    r = client.post("/ai/process", data={"text": "Abamectin cách ly mấy ngày?", "role": "farmer"})
    assert r.json()["mode"] == "ASSISTANT" and "7" in r.json()["answer"]


def test_health():
    assert client.get("/health").json()["status"] == "ok"


def test_qc_fallback_when_yolo_weak(monkeypatch, tmp_path):
    """YOLO không thấy quả nào -> tự chuyển sang LLM thị giác (ảnh khác dữ liệu train)."""
    from app import qc as qcmod
    from app.config import settings

    weights = tmp_path / "fake.pt"
    weights.write_bytes(b"x")
    monkeypatch.setattr(settings, "yolo_weights", weights)
    monkeypatch.setattr(settings, "qc_backend", "auto")
    monkeypatch.setattr(settings, "qc_output_dir", tmp_path)
    monkeypatch.setattr(type(llm), "enabled", property(lambda self: True))
    monkeypatch.setattr(qcmod.inspector, "_detect_yolo", lambda img: [])
    fake = {"chi_tiet": [{"box_2d": [0, 0, 500, 500], "loai_qua": "Táo", "loi": None}]}
    monkeypatch.setattr(qcmod.llm, "generate", lambda *a, **k: json.dumps(fake))
    buf = io.BytesIO()
    Image.new("RGB", (100, 100), (200, 50, 50)).save(buf, "JPEG")
    r = qcmod.inspector.inspect(buf.getvalue(), return_image=False)
    assert r.tong_so_qua == 1 and "YOLO không chắc chắn" in r.nguon_phan_tich


def test_qc_keeps_yolo_if_llm_fails(monkeypatch, tmp_path):
    from app import qc as qcmod
    from app.config import settings
    from app.llm import LLMUnavailable

    weights = tmp_path / "fake.pt"
    weights.write_bytes(b"x")
    monkeypatch.setattr(settings, "yolo_weights", weights)
    monkeypatch.setattr(settings, "qc_backend", "auto")
    monkeypatch.setattr(settings, "qc_output_dir", tmp_path)
    monkeypatch.setattr(type(llm), "enabled", property(lambda self: True))
    weak = [Detection(loai_qua="Táo", trang_thai="tot", loi=None, do_tin_cay=0.2, bbox_xyxy=[0, 0, 5, 5])]
    monkeypatch.setattr(qcmod.inspector, "_detect_yolo", lambda img: weak)

    def boom(*a, **k):
        raise LLMUnavailable("offline")
    monkeypatch.setattr(qcmod.llm, "generate", boom)
    buf = io.BytesIO()
    Image.new("RGB", (100, 100)).save(buf, "JPEG")
    r = qcmod.inspector.inspect(buf.getvalue(), return_image=False)
    assert r.nguon_phan_tich == "yolo" and "Độ tin cậy thấp" in r.ghi_chu_qc
