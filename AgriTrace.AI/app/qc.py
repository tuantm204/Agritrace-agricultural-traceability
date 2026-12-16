"""CHẾ ĐỘ 2 – Kiểm định chất lượng quả bằng Computer Vision.

Mặc định dùng YOLO (Ultralytics) đã fine-tune trên ảnh quả tươi/lỗi -> có toạ độ khung, đếm chính xác,
chạy offline. Nếu chưa có file weights (chưa train) thì dự phòng bằng Gemini Vision với system prompt
chế độ 2 (Gemini cũng trả về khung toạ độ để khoanh vùng).

Tỷ lệ đạt chuẩn và kết luận ĐẠT/KHÔNG ĐẠT luôn được tính lại bằng code (không tin LLM tính toán).
"""
from __future__ import annotations

import base64
import io
import logging
import threading
import uuid
from collections import Counter
from functools import lru_cache
from pathlib import Path
from typing import Optional

import yaml
from PIL import Image, ImageDraw, ImageFont, ImageOps

from .config import settings
from .llm import LLMUnavailable, Media, llm
from .prompts import QC_HINT
from .schemas import KET_LUAN_DAT, KET_LUAN_KHONG_DAT, LOI_CHUAN, Detection, QCResponse
from .text_utils import extract_json, strip_accents

log = logging.getLogger(__name__)


# ---------------------------------------------------------------- cấu hình lớp
@lru_cache
def load_class_config(path: Optional[str] = None) -> dict:
    p = Path(path or settings.qc_classes_file)
    with open(p, encoding="utf-8") as f:
        return yaml.safe_load(f)


def parse_class_name(name: str, cfg: Optional[dict] = None) -> tuple[str, str]:
    """'ca_chua__nam_moc' -> ('Cà chua', 'nam_moc'); 'rotten' -> ('Không rõ', 'hong')."""
    cfg = cfg or load_class_config()
    fruits, statuses, aliases = cfg["fruits"], cfg["statuses"], cfg.get("status_aliases", {})
    n = name.strip().lower().replace(" ", "_").replace("-", "_")
    if "__" in n:
        fruit_code, status = n.split("__", 1)
    else:
        fruit_code, status = "", n
        # thử dạng "fresh_apple"/"rotten_tomato" hay gặp ở dataset công khai
        for a in aliases:
            if n.startswith(a + "_") or n.endswith("_" + a):
                status = a
                break
    status = aliases.get(status, status)
    if status not in statuses:
        status = "hong" if any(k in n for k in ("rot", "bad", "defect", "spoil")) else "tot"
    fruit = fruits.get(fruit_code, fruit_code.replace("_", " ").capitalize() or "Không rõ")
    return fruit, status


# ---------------------------------------------------------------- tính kết luận
def build_result(dets: list[Detection], source: str, cfg: Optional[dict] = None) -> QCResponse:
    cfg = cfg or load_class_config()
    total = len(dets)
    good = sum(1 for d in dets if d.loi is None)
    bad = total - good
    ratio = round(good / total * 100, 1) if total else 0.0
    defect_counter = Counter(d.loi for d in dets if d.loi)
    defects = [l for l in LOI_CHUAN if l in defect_counter] + [l for l in defect_counter if l not in LOI_CHUAN]
    passed = total > 0 and ratio >= settings.qc_pass_threshold

    notes: list[str] = []
    if total == 0:
        notes.append("Không nhận diện được quả nào trong ảnh. Chụp lại ảnh rõ, đủ sáng, chụp thẳng từ trên xuống khay.")
    elif passed and bad == 0:
        notes.append(f"Không phát hiện lỗi trên {total} quả mẫu. Đủ điều kiện chuyển sang cơ sở sơ chế.")
    elif passed:
        notes.append(f"Đạt {ratio}% (≥{settings.qc_pass_threshold:g}%). Loại bỏ {bad} quả lỗi trước khi đóng gói.")
    else:
        notes.append(f"Chỉ đạt {ratio}% (<{settings.qc_pass_threshold:g}%). Cần phân loại lại toàn bộ mẻ.")
    for loi in defects:
        tip = cfg.get("advice", {}).get(loi)
        if tip:
            notes.append(f"{loi} ({defect_counter[loi]} quả): {tip}.")
    if 0 < total < 10:
        notes.append("Mẫu ít hơn 10 quả, nên lấy mẫu lớn hơn để kết quả tin cậy.")

    return QCResponse(
        tong_so_qua=total,
        so_qua_dat_chuan=good,
        so_qua_loi=bad,
        ty_le_dat_chuan_phan_tram=ratio,
        danh_sach_loi_phat_hien=defects,
        ket_luan_qc=KET_LUAN_DAT if passed else KET_LUAN_KHONG_DAT,
        ghi_chu_qc=" ".join(notes),
        nguon_phan_tich=source,
        thong_ke_loi=dict(defect_counter),
        thong_ke_loai_qua=dict(Counter(d.loai_qua for d in dets)),
        chi_tiet=dets,
    )


# ---------------------------------------------------------------- vẽ khung
_FONT_CANDIDATES = [
    "C:/Windows/Fonts/arial.ttf",
    "C:/Windows/Fonts/segoeui.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/dejavu/DejaVuSans.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    str(Path(__file__).resolve().parent.parent / "assets" / "font.ttf"),
]


def _font(size: int):
    for p in _FONT_CANDIDATES:
        if Path(p).exists():
            try:
                return ImageFont.truetype(p, size), True
            except OSError:
                continue
    return ImageFont.load_default(), False


def draw_annotations(img: Image.Image, result: QCResponse, cfg: Optional[dict] = None) -> Image.Image:
    """Ảnh biên bản QC dễ đọc:
    - quả đạt: khung xanh mảnh, chỉ có số thứ tự nhỏ (không ghi chữ để khỏi rối);
    - quả hỏng: khung đỏ dày + nhãn "Hỏng" + số thứ tự;
    - thanh kết luận đặt NGOÀI ảnh (phía trên), chú thích màu ở phía dưới, không che quả nào.
    """
    cfg = cfg or load_class_config()
    colors = cfg.get("colors", {})
    c_good, c_bad = tuple(colors.get("good", (34, 197, 94))), tuple(colors.get("defect", (239, 68, 68)))

    # chuẩn hoá kích thước để chữ/khung luôn cùng tỉ lệ
    src = img.convert("RGB")
    k = 1600 / max(src.size)   # cùng 1 cỡ hiển thị cho mọi ảnh (ảnh nhỏ cũng phóng lên cho chữ rõ)
    src = src.resize((int(src.width * k), int(src.height * k)), Image.LANCZOS)
    w, h = src.size
    base = min(w, h)
    S = max(w, h)
    lw_good, lw_bad = max(2, base // 400), max(4, base // 180)
    f_small, uni = _font(max(14, S // 80))
    f_tag, _ = _font(max(16, S // 60))
    f_head, _ = _font(max(22, S // 42))
    f_sub, _ = _font(max(15, S // 68))

    def txt(s: str) -> str:
        return s if uni else strip_accents(s)

    def tsize(d, s, f):
        b = d.textbbox((0, 0), s, font=f)
        return b[2] - b[0], b[3] - b[1], b[1]

    # thứ tự đánh số: theo hàng từ trên xuống, trái sang phải
    dets = list(result.chi_tiet)
    if dets:
        hs = sorted(d.bbox_xyxy[3] - d.bbox_xyxy[1] for d in dets)
        mh = hs[len(hs) // 2] or 1
        rows: list[list] = []
        for d in sorted(dets, key=lambda d: (d.bbox_xyxy[1] + d.bbox_xyxy[3]) / 2):
            cy = (d.bbox_xyxy[1] + d.bbox_xyxy[3]) / 2
            if rows and cy - rows[-1][0] < 0.5 * mh:
                rows[-1][1].append(d)
            else:
                rows.append([cy, [d]])
        dets = [d for _, r in rows for d in sorted(r, key=lambda d: d.bbox_xyxy[0])]

    _probe = ImageDraw.Draw(Image.new("RGB", (8, 8)))
    m = max(10, S // 90)
    loai = ", ".join(result.thong_ke_loai_qua) if result.thong_ke_loai_qua else ""
    sub = txt(f"{loai}  |  Tổng {result.tong_so_qua} quả  |  Đạt {result.so_qua_dat_chuan}  |  "
              f"Hỏng {result.so_qua_loi}  |  Tỉ lệ đạt {result.ty_le_dat_chuan_phan_tram:g}% "
              f"(ngưỡng {settings.qc_pass_threshold:g}%)")
    while tsize(_probe, sub, f_sub)[0] > w - 2 * m and getattr(f_sub, 'size', 0) > 10:   # ảnh hẹp -> thu nhỏ dòng phụ
        f_sub, _ = _font(f_sub.size - 1)
    hh = tsize(_probe, "ĐẠT", f_head)[1]
    sh = tsize(_probe, "Ảg", f_sub)[1]
    head_h = m + hh + m // 2 + sh + m
    foot_h = sh + 2 * m
    out = Image.new("RGB", (w, h + head_h + foot_h), (255, 255, 255))
    out.paste(src, (0, head_h))
    draw = ImageDraw.Draw(out)

    boxes = []
    for i, d in enumerate(dets):
        x1, y1, x2, y2 = [v * k for v in d.bbox_xyxy]
        boxes.append((i, d.loi is not None, x1, y1 + head_h, x2, y2 + head_h))
    # lượt 1: khung (quả đạt trước, quả hỏng sau để nằm trên)
    for i, bad, x1, y1, x2, y2 in sorted(boxes, key=lambda b: b[1]):
        draw.rectangle([x1, y1, x2, y2], outline=c_bad if bad else c_good, width=lw_bad if bad else lw_good)
    # lượt 2: nhãn (luôn nằm trên mọi khung)
    for i, bad, x1, y1, x2, y2 in sorted(boxes, key=lambda b: b[1]):
        num = str(i + 1)
        if bad:
            label = txt(f"{num}. Hỏng")
            tw, th, oy = tsize(draw, label, f_tag)
            pad = max(4, base // 250)
            ty = y1 + lw_bad
            draw.rectangle([x1 + lw_bad, ty, x1 + lw_bad + tw + 2 * pad, ty + th + 2 * pad], fill=c_bad)
            draw.text((x1 + lw_bad + pad, ty + pad - oy), label, fill=(255, 255, 255), font=f_tag)
        else:
            tw, th, oy = tsize(draw, num, f_small)
            pad = max(3, base // 320)
            draw.rectangle([x1 + lw_good, y1 + lw_good, x1 + lw_good + tw + 2 * pad, y1 + lw_good + th + 2 * pad],
                           fill=(255, 255, 255))
            draw.text((x1 + lw_good + pad, y1 + lw_good + pad - oy), num, fill=(22, 101, 52), font=f_small)

    # thanh kết luận phía trên (ngoài ảnh)
    passed = result.ket_luan_qc == KET_LUAN_DAT
    verdict = txt("ĐẠT CHUẨN" if passed else "KHÔNG ĐẠT")
    draw.rectangle([0, 0, w, head_h], fill=(22, 101, 52) if passed else (185, 28, 28))
    _, _, voy = tsize(draw, verdict, f_head)
    draw.text((m, m - voy), verdict, fill=(255, 255, 255), font=f_head)
    _, _, soy = tsize(draw, sub, f_sub)
    draw.text((m, m + hh + m // 2 - soy), sub, fill=(255, 255, 255), font=f_sub)

    # chú thích phía dưới
    fy = h + head_h + foot_h // 2
    sq = sh
    x = m
    for col, s_, lw in ((c_good, "Đạt (số = thứ tự quả)", max(2, lw_good)), (c_bad, "Hỏng: cần loại bỏ", max(3, lw_bad // 2))):
        draw.rectangle([x, fy - sq // 2, x + sq, fy + sq // 2], outline=col, width=lw)
        x += sq + m // 2
        s_ = txt(s_)
        tw, th, oy = tsize(draw, s_, f_sub)
        draw.text((x, fy - th // 2 - oy), s_, fill=(40, 40, 40), font=f_sub)
        x += tw + 3 * m
    return out


# ---------------------------------------------------------------- inspector
class QCInspector:
    def __init__(self) -> None:
        self._model = None
        self._lock = threading.Lock()

    @property
    def yolo_available(self) -> bool:
        return Path(settings.yolo_weights).exists()

    def _get_model(self):
        with self._lock:
            if self._model is None:
                from ultralytics import YOLO

                log.info("Đang tải YOLO weights %s", settings.yolo_weights)
                self._model = YOLO(str(settings.yolo_weights))
            return self._model

    def backend(self) -> str:
        b = settings.qc_backend
        if b == "auto":
            if self.yolo_available:
                return "yolo"
            return "gemini" if llm.enabled else "none"
        return b

    # -------------------------------------------------------------- YOLO
    def _detect_yolo(self, img: Image.Image) -> list[Detection]:
        cfg = load_class_config()
        model = self._get_model()
        res = model.predict(
            img, conf=settings.qc_conf, iou=settings.qc_iou, imgsz=settings.qc_imgsz,
            agnostic_nms=True,  # 1 quả chỉ giữ 1 khung dù model phân vân giữa 2 lớp
            verbose=False,
        )[0]
        dets: list[Detection] = []
        names = res.names
        for box in res.boxes:
            cls_name = names[int(box.cls)]
            fruit, status = parse_class_name(cls_name, cfg)
            dets.append(
                Detection(
                    loai_qua=fruit, trang_thai=status, loi=cfg["statuses"].get(status),
                    do_tin_cay=round(float(box.conf), 3),
                    bbox_xyxy=[round(float(v), 1) for v in box.xyxy[0].tolist()],
                )
            )
        return dets

    # -------------------------------------------------------------- Gemini / VLM fallback
    def _detect_vlm(self, img: Image.Image, image_bytes: bytes, mime: str) -> tuple[list[Detection], dict]:
        cfg = load_class_config()
        hint = (
            QC_HINT
            + ' Ngoài các trường bắt buộc, thêm trường "chi_tiet": danh sách từng quả dạng '
            '{"box_2d": [ymin, xmin, ymax, xmax] (chuẩn hoá 0-1000), "loai_qua": "...", '
            '"loi": null hoặc một trong ["Dập nát","Sâu hại","Nấm mốc","Méo vẹo"]}.'
        )
        raw = extract_json(llm.generate(hint, media=[Media(image_bytes, mime)], json_mode=True, temperature=0))
        w, h = img.size
        dets: list[Detection] = []
        for it in raw.get("chi_tiet") or []:
            try:
                ymin, xmin, ymax, xmax = [float(v) for v in it["box_2d"]]
            except Exception:
                continue
            # Chỉ phân 2 loại Tốt / Hỏng: mọi kiểu lỗi LLM trả về đều quy về nhãn của trạng thái "hong"
            loi = cfg["statuses"].get("hong", "Hỏng") if it.get("loi") else None
            status = next((k for k, v in cfg["statuses"].items() if v == loi), "hong") if loi else "tot"
            dets.append(
                Detection(
                    loai_qua=str(it.get("loai_qua") or "Không rõ"), trang_thai=status, loi=loi, do_tin_cay=1.0,
                    bbox_xyxy=[xmin / 1000 * w, ymin / 1000 * h, xmax / 1000 * w, ymax / 1000 * h],
                )
            )
        return dets, raw

    def _inspect_vlm(self, img: Image.Image, image_bytes: bytes, mime: str) -> QCResponse:
        dets, raw = self._detect_vlm(img, image_bytes, mime)
        if dets:
            return build_result(dets, settings.llm_provider)
        # model không trả khung -> dùng số đếm tổng hợp
        total = int(raw.get("tong_so_qua") or 0)
        bad = int(raw.get("so_qua_loi") or 0)
        fake = [Detection(loai_qua="Không rõ", trang_thai="tot", loi=None, do_tin_cay=1.0, bbox_xyxy=[0, 0, 0, 0])
                for _ in range(max(0, total - bad))]
        loi_list = [load_class_config()["statuses"].get("hong", "Hỏng")]
        fake += [Detection(loai_qua="Không rõ", trang_thai="hong", loi=loi_list[i % len(loi_list)],
                           do_tin_cay=1.0, bbox_xyxy=[0, 0, 0, 0]) for i in range(bad)]
        result = build_result(fake, settings.llm_provider)
        result.chi_tiet = []
        return result

    # -------------------------------------------------------------- public
    def inspect(self, image_bytes: bytes, mime: str = "image/jpeg", save: bool = True,
                return_image: bool = True) -> QCResponse:
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(image_bytes))).convert("RGB")
        backend = self.backend()
        result = None
        yolo_dets: Optional[list[Detection]] = None
        if backend == "yolo":
            yolo_dets = self._detect_yolo(img)
            mean_conf = sum(d.do_tin_cay for d in yolo_dets) / len(yolo_dets) if yolo_dets else 0.0
            weak = not yolo_dets or mean_conf < settings.qc_fallback_min_conf
            if weak and settings.qc_backend == "auto" and llm.enabled:
                # Ảnh khác xa dữ liệu train (YOLO không chắc chắn) -> nhờ LLM thị giác kiểm tra
                log.info("YOLO yếu (%d khung, conf TB %.2f) -> chuyển sang LLM thị giác", len(yolo_dets), mean_conf)
                backend = "vlm"
            else:
                result = build_result(yolo_dets, "yolo")

        if result is None and backend in ("gemini", "openai", "vlm"):
            try:
                result = self._inspect_vlm(img, image_bytes, mime)
                if yolo_dets is not None:
                    result.nguon_phan_tich = f"{settings.llm_provider} (YOLO không chắc chắn)"
            except (LLMUnavailable, ValueError) as e:
                if yolo_dets is None:
                    raise
                log.warning("LLM thị giác lỗi, giữ kết quả YOLO: %s", e)
                result = build_result(yolo_dets, "yolo")
                result.ghi_chu_qc += " (Độ tin cậy thấp: ảnh khác dữ liệu huấn luyện, nên QC kiểm tra lại bằng mắt.)"
        if result is None:
            raise LLMUnavailable(
                f"Chưa có model QC: không tìm thấy {settings.yolo_weights} và chưa cấu hình LLM. "
                "Hãy train model (xem training/) hoặc cấu hình LLM trong .env."
            )


        annotated = draw_annotations(img, result)
        buf = io.BytesIO()
        annotated.save(buf, format="JPEG", quality=88)
        if save:
            settings.qc_output_dir.mkdir(parents=True, exist_ok=True)
            path = settings.qc_output_dir / f"qc_{uuid.uuid4().hex[:12]}.jpg"
            path.write_bytes(buf.getvalue())
            result.anh_kiem_dinh_path = str(path)
        if return_image:
            result.anh_kiem_dinh_base64 = base64.b64encode(buf.getvalue()).decode()
        return result


inspector = QCInspector()
