# Tài liệu API – AI Service (AgriTrace)

Dec 9, 2026 · @huong

## 1. Chạy service

**Cách A – dùng chung máy hoặc cùng mạng wifi với người làm AI (khuyên dùng khi demo):**

- Người làm AI mở `run.bat` trong thư mục `ai_service`.
- Cùng máy: gọi `http://localhost:8000`.
- Cùng wifi: gọi `http://<IP máy chạy AI>:8000` (xem IP bằng lệnh `ipconfig`, mục IPv4). Service đã mở cho mạng LAN (`--host 0.0.0.0`); nếu không gọi được, cho phép Python qua Windows Firewall.

**Cách B – tự chạy trên máy bạn:**

1. Giải nén `ai_service.zip` (đã có sẵn model `models/fruit_qc.pt`). Cần Python 3.10+.
2. Đổi tên `.env.example` thành `.env`, điền API key LLM của bạn (OpenAI / tương thích OpenAI, hoặc Gemini). Không có key thì nhật ký vẫn chạy bằng luật dự phòng, QC vẫn chạy bằng YOLO, chỉ phần trợ lý hỏi đáp bị hạn chế.
3. Chạy `run.bat` (lần đầu tự cài thư viện, mất 5–15 phút).

**Tài liệu tương tác:** mở `http://<host>:8000/docs` (Swagger) để xem đủ các endpoint và bấm **Try it out** gọi thử. Trang demo: `http://<host>:8000/demo`.

**Kiểm tra sống:** `GET /health` → `{"status": "ok", "llm": {...}, "qc": {"backend": "yolo", ...}}`.

## 2. Danh sách endpoint

| Endpoint | Dùng ở màn hình | Kiểu gửi | Trả về |
| --- | --- | --- | --- |
| `POST /ai/diary/voice` | Nông dân ghi nhật ký bằng giọng nói | multipart: `audio` (wav/mp3/m4a/webm/ogg) | JSON nhật ký + `transcript` |
| `POST /ai/diary/text` | Ghi nhật ký bằng chữ | JSON `{"text": ...}` | JSON nhật ký |
| `POST /ai/qc` | QC chụp khay quả mẫu | multipart: `image`, `return_image` | Kết quả QC + ảnh đã khoanh |
| `POST /ai/phi-check` | Kiểm tra thời gian cách ly thuốc trước thu hoạch | JSON | Đạt/không từng lần phun |
| `POST /ai/assistant` | Trợ lý hỏi đáp (người tiêu dùng / nông dân) | JSON | Câu trả lời |
| `POST /ai/process` | (Tuỳ chọn) 1 endpoint tự chọn chế độ | multipart: `text` và/hoặc `file`, `role` | Tuỳ đầu vào |

Lỗi: `400` (thiếu/sai dữ liệu), `503` (LLM chưa cấu hình hoặc lỗi), body dạng `{"detail": "..."}`.

## 3. Chế độ 1 – Nhật ký canh tác

**Bằng giọng nói** (app ghi âm rồi gửi file):

```bash
curl -X POST http://localhost:8000/ai/diary/voice -F "audio=@ghi_am.m4a"
```

**Bằng chữ:**

```bash
curl -X POST http://localhost:8000/ai/diary/text -H "Content-Type: application/json" \
  -d '{"text": "Sáng nay phun 2 bình thuốc sâu sinh học cho luống cà chua số 1"}'
```

**Kết quả:**

```json
{
  "mode": "DIARY_EXTRACTION",
  "hanh_dong": "Phun thuốc",
  "loai_vat_tu": "thuốc sâu sinh học",
  "lieu_luong": "2 bình",
  "vi_tri": "luống cà chua số 1",
  "thoi_gian": "sáng nay",
  "tom_tat": "Phun 2 bình thuốc sâu sinh học cho luống cà chua số 1",
  "transcript": "sáng nay phun hai bình thuốc sâu sinh học ...",
  "nguon_phan_tich": "llm"
}
```

- `hanh_dong` luôn là một trong: Phun thuốc, Bón phân, Tưới nước, Thu hoạch, Làm cỏ, Khác.
- Trường không nói tới thì là `null`.
- Nên cho nông dân xem và sửa lại trước khi lưu vào nhật ký của lô.

## 4. Chế độ 2 – Kiểm định chất lượng (QC)

```bash
curl -X POST http://localhost:8000/ai/qc -F "image=@khay.jpg" -F "return_image=true"
```

**Kết quả:**

```json
{
  "mode": "QC_INSPECTION",
  "tong_so_qua": 16,
  "so_qua_dat_chuan": 14,
  "so_qua_loi": 2,
  "ty_le_dat_chuan_phan_tram": 87.5,
  "danh_sach_loi_phat_hien": ["Hỏng"],
  "ket_luan_qc": "KHÔNG ĐẠT (Yêu cầu phân loại lại)",
  "ghi_chu_qc": "Chỉ đạt 87.5% (<90%). Cần phân loại lại toàn bộ mẻ. ...",
  "nguon_phan_tich": "yolo",
  "thong_ke_loi": {"Hỏng": 2},
  "thong_ke_loai_qua": {"Cà chua": 16},
  "chi_tiet": [
    {"loai_qua": "Cà chua", "trang_thai": "hong", "loi": "Hỏng", "do_tin_cay": 0.81, "bbox_xyxy": [412.0, 230.5, 610.2, 431.0]}
  ],
  "anh_kiem_dinh_base64": "/9j/4AAQSkZJRg..."
}
```

- `ket_luan_qc` chỉ có 2 giá trị: `ĐẠT CHUẨN (Duyệt xuất bán)` (tỷ lệ đạt ≥ 90%) hoặc `KHÔNG ĐẠT (Yêu cầu phân loại lại)`. Ngưỡng do code tính, không phải AI tự quyết.
- `anh_kiem_dinh_base64`: ảnh JPEG đã khoanh khung (xanh = đạt, đỏ = hỏng). Hiển thị bằng `<img src="data:image/jpeg;base64,...">`. Nên lưu lại làm bằng chứng của biên bản QC.
- `chi_tiet[].bbox_xyxy`: toạ độ khung theo pixel ảnh gốc (x1, y1, x2, y2), nếu muốn tự vẽ.
- `nguon_phan_tich`: `yolo` (model riêng) hoặc tên LLM khi model không chắc chắn và phải nhờ LLM thị giác.
- Kết quả AI chỉ là **đề xuất**: giao diện nên có nút **Duyệt / Từ chối** cho nhân viên QC, lưu tên người duyệt và thời gian.

## 5. Kiểm tra thời gian cách ly thuốc (PHI)

```bash
curl -X POST http://localhost:8000/ai/phi-check -H "Content-Type: application/json" -d '{
  "ngay_thu_hoach": "2026-12-20",
  "danh_sach_phun": [
    {"loai_vat_tu": "Abamectin", "ngay": "2026-12-10"},
    {"loai_vat_tu": "Regent 800WG", "ngay": "2026-12-01"}
  ]
}'
```

**Kết quả:**

```json
{
  "dat_tat_ca": false,
  "chi_tiet": [
    {"loai_vat_tu": "Abamectin", "ngay_phun": "2026-12-10", "phi_ngay": 7, "so_ngay_thuc_te": 10, "dat": true, "cam_su_dung": false, "ghi_chu": ""},
    {"loai_vat_tu": "Regent 800WG", "ngay_phun": "2026-12-01", "phi_ngay": null, "so_ngay_thuc_te": 19, "dat": false, "cam_su_dung": true, "ghi_chu": "Hoạt chất Fipronil bị cấm ..."}
  ],
  "ket_luan": "KHÔNG ĐẠT: ..."
}
```

- Backend lấy `danh_sach_phun` từ các bản ghi nhật ký có `hanh_dong = "Phun thuốc"` của lô.
- Nếu backend đã biết PHI theo nhãn thuốc đăng ký thì truyền thêm `phi_ngay` cho từng lần phun; nếu không, service dùng bảng tham khảo có sẵn.
- Số liệu PHI trong service chỉ để tham khảo; trong báo cáo ghi rõ cần đối chiếu nhãn thuốc.

## 6. Chế độ 3 – Trợ lý truy xuất & nông nghiệp

```bash
curl -X POST http://localhost:8000/ai/assistant -H "Content-Type: application/json" -d '{
  "question": "Lô cà chua này có an toàn không?",
  "role": "consumer",
  "lot_context": {
    "ma_lo": "LO-2026-001",
    "nong_trai": "HTX ...",
    "nhat_ky": [...],
    "phi": {...},
    "qc": {"ty_le_dat_chuan_phan_tram": 94, "ket_luan_qc": "ĐẠT CHUẨN (Duyệt xuất bán)"},
    "van_chuyen": [...]
  },
  "history": []
}'
```

**Kết quả:** `{"mode": "ASSISTANT", "answer": "...", "nguon_phan_tich": "llm"}`

- `role`: `consumer` (người tiêu dùng quét QR) hoặc `farmer` (nông dân hỏi kỹ thuật).
- `lot_context`: backend gửi dữ liệu thật của lô (nhật ký, QC, PHI, vận chuyển). Trợ lý chỉ trả lời dựa trên dữ liệu này, không bịa.
- `history`: các lượt chat trước, dạng `[{"role": "user", "content": "..."}, {"role": "assistant", "content": "..."}]`.

## 7. Gợi ý luồng ghép vào hệ thống

1. **Nông dân** ghi nhật ký (voice/text) → `/ai/diary/*` → hiện form đã điền sẵn → nông dân sửa, bấm lưu → backend lưu vào nhật ký của lô.
2. **Trước thu hoạch** → backend gom các lần phun thuốc → `/ai/phi-check` → chặn thu hoạch nếu `dat_tat_ca = false`.
3. **Tại điểm tập kết** → QC chụp khay mẫu → `/ai/qc` → hiện ảnh khoanh + kết luận → QC bấm Duyệt → lưu biên bản (JSON + ảnh) vào lô.
4. **Người tiêu dùng** quét QR → trang truy xuất hiển thị dữ liệu lô; ô chat gọi `/ai/assistant` với `lot_context` của lô đó.

**Gợi ý lưu DB:** bảng `nhat_ky` (các trường của chế độ 1 + mã lô + người ghi), bảng `bien_ban_qc` (các trường của chế độ 2 + đường dẫn ảnh + người duyệt + thời gian), kết quả PHI lưu kèm lô.

## 8. Lưu ý

- **Không** gửi file `.env` (chứa API key) cho người khác; chỉ gửi `.env.example`.
- Ảnh QC nên < 10 MB; app có thể nén về cạnh dài khoảng 1600 px trước khi gửi.
- Lần gọi đầu tiên sau khi bật service chậm hơn (nạp model YOLO và Whisper).
