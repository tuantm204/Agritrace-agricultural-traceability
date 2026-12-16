# AgriTrace AI Service – Module AI của hệ thống truy xuất nguồn gốc nông sản

Dịch vụ AI độc lập (FastAPI). Backend chính (Node/Java/.NET… bất kỳ) gọi qua HTTP/JSON.

| Chế độ | Chức năng | Công nghệ | Endpoint |
|---|---|---|---|
| 1 | Nông dân nói → nhật ký canh tác JSON | faster-whisper (STT offline tiếng Việt) + Gemini LLM, có bộ luật regex dự phòng | `POST /ai/diary/voice`, `POST /ai/diary/text` |
| 2 | QC chụp khay quả → đếm, khoanh đỏ quả lỗi, % đạt chuẩn, ĐẠT/KHÔNG ĐẠT | YOLO11 fine-tune (2 loại quả: cà chua, táo). Dự phòng: Gemini Vision | `POST /ai/qc` |
| 3 | Người mua hỏi về lô hàng / nông dân hỏi kỹ thuật, PHI | Gemini LLM + dữ liệu lô hàng thật (RAG đơn giản) | `POST /ai/assistant` |
| + | Kiểm tra đã đủ thời gian cách ly thuốc chưa | Bảng PHI + danh mục hoạt chất cấm | `POST /ai/phi-check` |
| + | Một cổng duy nhất, tự chọn chế độ như system prompt | Router (luật + LLM) | `POST /ai/process` |

Quy tắc QC **≥ 90% → ĐẠT CHUẨN** được tính bằng code, không để LLM tự tính, nên kết quả luôn nhất quán.

**Quy trình chụp ảnh QC (phạm vi của model):** mở thùng, lấy 1 khay mẫu, quả xếp **1 lớp**, **không lưới xốp hay giấy gói che**, chụp **thẳng từ trên xuống**, đủ sáng, khay chiếm gần hết khung hình, mỗi ảnh chỉ 1 loại quả. Ảnh ngoài phạm vi này (quả trong lưới xốp, chồng nhiều lớp, quầy hàng, chụp nghiêng) model đếm thiếu. Đây là giới hạn đã kiểm chứng, ghi trong phần đánh giá.

```
ai_service/
├── app/
│   ├── main.py          # FastAPI, các endpoint
│   ├── prompts.py       # System prompt trung tâm (3 chế độ)
│   ├── diary.py         # Chế độ 1: trích xuất nhật ký (LLM + luật dự phòng)
│   ├── stt.py           # Speech-to-text tiếng Việt
│   ├── qc.py            # Chế độ 2: YOLO / Gemini Vision, vẽ khung, kết luận
│   ├── assistant.py     # Chế độ 3: trợ lý
│   ├── phi.py           # Kiểm tra thời gian cách ly
│   ├── router.py        # Tự nhận diện chế độ
│   ├── llm.py           # Gemini / OpenAI-compatible (Ollama, Groq…)
│   └── static/demo.html # Trang demo
├── configs/qc_classes.yaml   # Loại quả, loại lỗi, khuyến nghị
├── data/phi_reference.json   # Bảng PHI tham khảo + hoạt chất cấm
├── models/                   # Đặt fruit_qc.pt (sau khi train) vào đây
├── training/                 # Tải dataset, gộp nhãn, train, đánh giá, notebook Colab
└── tests/                    # 25 test tự động (pytest)
```

---

## 1. Cài đặt & chạy

**Windows:** nhấp đúp `run.bat` (tự tạo `.venv`, cài thư viện, chạy server). Hoặc làm tay:

```bash
python -m venv .venv
.venv\Scripts\activate            # Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env            # rồi điền GEMINI_API_KEY
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

- Demo: http://localhost:8000 · Tài liệu API (Swagger): http://localhost:8000/docs
- **GEMINI_API_KEY** miễn phí tại https://aistudio.google.com/apikey. Chưa có key thì chế độ 1 và 3 vẫn chạy bằng luật dự phòng, nhưng kém thông minh hơn.
- Lần đầu gọi `/ai/diary/voice`, Whisper sẽ tự tải model `small` (~500MB). Cần ffmpeg để đọc webm/m4a (Windows: `winget install ffmpeg`).
- **Dùng 9router / API OpenAI-compatible:** điền `OPENAI_BASE_URL`, `OPENAI_API_KEY` trong `.env`, rồi nhấp đúp `check_llm.bat`. Script sẽ liệt kê model được phép, gọi thử và tự điền `OPENAI_MODEL`.
- Chạy test: `pytest -q`

## 2. Train model QC (YOLO)

Chưa có `models/fruit_qc.pt` thì QC tự chuyển sang Gemini Vision (cần key). Để có model riêng (offline, nhanh, có số liệu đánh giá cho báo cáo):

1. Nén thư mục `ai_service` thành `ai_service.zip`, upload lên Google Drive: `MyDrive/grad/`
2. Mở `training/train_colab.ipynb` bằng Google Colab, chọn GPU T4, chạy lần lượt các ô.
3. Tải `fruit_qc.pt` về, đặt vào `ai_service/models/`. Khởi động lại server, `/health` sẽ báo `qc.backend = yolo`.

Chạy trên máy (nếu có GPU NVIDIA):
```bash
set ROBOFLOW_API_KEY=...
python training/download_roboflow.py         # tải các dataset khai báo trong training/datasets.yaml
python training/merge_datasets.py --inspect  # kiểm tra map class gốc -> class đích
python training/merge_datasets.py            # gộp vào training/merged/
python training/train.py --model yolo11s.pt --epochs 80 --device 0
python training/evaluate_qc.py               # MAE đếm quả, sai lệch %, độ chính xác ĐẠT/KHÔNG ĐẠT
```

**Về dataset:** `training/datasets.yaml` khai báo 3 dataset công khai trên Roboflow Universe (đã kiểm tra còn tồn tại): 2 bộ cà chua tươi/hỏng (~4.100 ảnh) và 1 bộ táo tươi/hỏng (lấy phần táo trong bộ 2.428 ảnh), giấy phép CC BY 4.0, nhớ trích dẫn trong báo cáo. Script gộp tự đoán class theo từ khoá (tomato/orange/apple + fresh/rotten/bruised…), nên phần lớn không cần map tay.

Muốn đổi loại quả (ví dụ dưa chuột, xoài) thì sửa `target_classes` trong `training/datasets.yaml` và `fruits` trong `configs/qc_classes.yaml` (tên class dạng `<ma_qua>__<trang_thai>`).

**Nên làm cho đồ án:** tự chụp thêm 100–200 ảnh khay quả thật, gán nhãn trên Roboflow (miễn phí), thêm vào `datasets.yaml` như một nguồn. Model sẽ chính xác hơn hẳn với ảnh thực tế ở điểm tập kết, và bạn có phần "thu thập dữ liệu" để viết trong báo cáo.

Kiểm tra nhanh pipeline không cần dữ liệu thật: `python training/make_synthetic.py` sinh ảnh quả giả lập (chỉ để test code, không dùng làm model demo).

---

## 3. Tích hợp với backend (theo 5 bước nghiệp vụ)

### Bước 1 – Nông dân ghi nhật ký bằng giọng nói
```http
POST /ai/diary/voice      (multipart: audio=<file wav/mp3/m4a/webm>)
POST /ai/diary/text       {"text": "Sáng nay phun 2 bình thuốc sâu sinh học cho luống cà chua số 1"}
```
```json
{
  "mode": "DIARY_EXTRACTION",
  "hanh_dong": "Phun thuốc",
  "loai_vat_tu": "thuốc sâu sinh học",
  "lieu_luong": "2 bình",
  "vi_tri": "luống cà chua số 1",
  "thoi_gian": "Sáng nay",
  "tom_tat": "Phun thuốc sâu sinh học (2 bình) tại luống cà chua số 1 vào sáng nay.",
  "transcript": "Sáng nay phun 2 bình thuốc sâu sinh học cho luống cà chua số 1",
  "van_ban_da_chuan_hoa": "...",
  "nguon_phan_tich": "llm"
}
```
App hiển thị bản tóm tắt → nông dân bấm **Xác nhận** → backend lưu vào bảng nhật ký, kèm `created_at` và `farmer_id`. AI **không** tự lưu DB.

### Bước 2 – QC kiểm định
```http
POST /ai/qc     (multipart: image=<ảnh khay quả>, return_image=true)
```
```json
{
  "mode": "QC_INSPECTION",
  "tong_so_qua": 25, "so_qua_dat_chuan": 23, "so_qua_loi": 2,
  "ty_le_dat_chuan_phan_tram": 92.0,
  "danh_sach_loi_phat_hien": ["Dập nát"],
  "ket_luan_qc": "ĐẠT CHUẨN (Duyệt xuất bán)",
  "ghi_chu_qc": "Đạt 92.0% (≥90%). Loại bỏ 2 quả lỗi trước khi đóng gói. ...",
  "nguon_phan_tich": "yolo",
  "thong_ke_loi": {"Dập nát": 2},
  "chi_tiet": [{"loai_qua": "Cà chua", "trang_thai": "dap_nat", "loi": "Dập nát", "do_tin_cay": 0.87, "bbox_xyxy": [..]}],
  "anh_kiem_dinh_base64": "<JPEG đã khoanh khung xanh/đỏ>"
}
```
Backend lưu ảnh gốc và ảnh đã khoanh (`anh_kiem_dinh_base64`) làm **bằng chứng**, lưu JSON thành biên bản kiểm định. QC xem lại rồi bấm **Duyệt**. AI chỉ đề xuất, người chịu trách nhiệm vẫn là QC.

### Bước 3 – Tạo lô hàng
Trước khi cho tạo lô, nên gọi kiểm tra cách ly:
```http
POST /ai/phi-check
{"ngay_thu_hoach": "2026-11-20",
 "danh_sach_phun": [{"loai_vat_tu": "Abamectin 1.8EC", "ngay": "2026-11-10"},
                    {"loai_vat_tu": "Regent 800WG", "ngay": "2026-10-01"}]}
```
→ `dat_tat_ca`, chi tiết từng lần phun, cảnh báo hoạt chất cấm (ví dụ Fipronil/Regent). Lưu kết quả vào lô hàng để hiển thị ở Bước 5.

### Bước 4 – Vận chuyển
Không cần AI (quét QR, lưu thời gian/vị trí do backend xử lý).

### Bước 5 – Người mua quét QR
Trang web công khai có ô chat "Hỏi về sản phẩm này". Backend gom dữ liệu lô hàng từ DB rồi gửi kèm:
```http
POST /ai/assistant
{"question": "Rau này có phun thuốc không, đã an toàn chưa?",
 "role": "consumer",
 "lot_context": {"ma_lo": "...", "san_pham": "...", "nong_trai": "...", "tieu_chuan": "VietGAP",
                 "nhat_ky": [...], "phi": {...}, "qc": {...}, "van_chuyen": [...]},
 "history": []}
```
LLM chỉ trả lời dựa trên `lot_context`, nên không bịa thông tin. Nông dân hỏi kỹ thuật thì dùng `"role": "farmer"`, không cần `lot_context`.

### Cổng tự động
`POST /ai/process` (multipart `text` và/hoặc `file`): ảnh → QC; audio → STT → nhật ký hoặc trợ lý; văn bản → tự phân loại. Đúng tinh thần "Trợ lý AI trung tâm" trong system prompt.

---

## 4. Lưu ý khi bảo vệ đồ án
- **Tại sao YOLO mà không chỉ dùng Gemini cho QC?** YOLO trả về toạ độ chính xác, đếm ổn định, chạy offline, miễn phí và có số liệu mAP để đánh giá. LLM thị giác đếm hay sai khi khay nhiều quả. Gemini chỉ dùng làm dự phòng.
- **Tại sao có bộ luật dự phòng?** Khi mất mạng hoặc hết quota, nông dân vẫn ghi được nhật ký.
- **Bảng PHI chỉ là dữ liệu tham khảo:** PHI thật phải lấy theo nhãn sản phẩm đã đăng ký. Backend nên lưu PHI theo từng sản phẩm và truyền vào `phi_ngay`.
- Dataset công khai thường chỉ có nhãn "rotten" chung, nên mặc định được quy về "Nấm mốc". Muốn phân biệt Dập nát / Sâu hại / Méo vẹo thì cần tự gán nhãn chi tiết, model đã hỗ trợ sẵn các lớp này.
