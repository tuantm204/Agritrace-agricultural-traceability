"""Kiểm tra model trên ẢNH KHAY THẬT (training/real_test/*.jpg + ground_truth.json).
Đây là phép thử quan trọng nhất: model phải đếm đúng khay thật thì mới dùng được.

    python training/test_real_trays.py --weights models/fruit_qc.pt
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from app.qc import parse_class_name  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--weights", default=str(ROOT / "models" / "fruit_qc.pt"))
    ap.add_argument("--dir", default=str(ROOT / "training" / "real_test"))
    ap.add_argument("--conf", type=float, default=0.35)
    ap.add_argument("--imgsz", type=int, default=640)
    ap.add_argument("--out", default=str(ROOT / "training" / "runs" / "real_test"))
    args = ap.parse_args()
    from ultralytics import YOLO

    model = YOLO(args.weights)
    gt = json.loads((Path(args.dir) / "ground_truth.json").read_text(encoding="utf-8"))
    out = Path(args.out); out.mkdir(parents=True, exist_ok=True)
    rows, n_ok_count, n_ok_type, n_ok_verdict = [], 0, 0, 0
    sum_abs_cnt = sum_gt_loi = sum_pred_loi = sum_abs_loi = 0
    for img in sorted(Path(args.dir).iterdir()):
        if img.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}:
            continue
        r = model.predict(str(img), conf=args.conf, imgsz=args.imgsz, agnostic_nms=True, verbose=False)[0]
        names = [model.names[int(c)] for c in r.boxes.cls]
        parsed = [parse_class_name(n) for n in names]
        tong = len(parsed)
        loi = sum(1 for _, s in parsed if s != "tot")
        fruits = Counter(f for f, _ in parsed)
        g = gt.get(img.name, {})
        r.save(filename=str(out / img.name))
        row = {"anh": img.name, "dem": tong, "loi": loi, "loai_qua": dict(fruits),
               "gt_tong": g.get("tong"), "gt_loi": g.get("loi"), "gt_loai": g.get("loai_qua")}
        if g:
            n_ok_count += abs(tong - g["tong"]) <= max(1, round(0.05 * g["tong"]))
            n_ok_type += bool(fruits) and fruits.most_common(1)[0][0] == g.get("loai_qua")
            dat_p = tong > 0 and (tong - loi) / tong * 100 >= 90
            dat_g = (g["tong"] - g["loi"]) / g["tong"] * 100 >= 90
            row["ket_luan_dung"] = dat_p == dat_g
            n_ok_verdict += dat_p == dat_g
            sum_abs_cnt += abs(tong - g["tong"])
            sum_gt_loi += g["loi"]; sum_pred_loi += loi; sum_abs_loi += abs(loi - g["loi"])
        rows.append(row)
        print(json.dumps(row, ensure_ascii=False))
    n = sum(1 for r in rows if r["gt_tong"] is not None)
    if n:
        print(f"\nĐếm đúng (sai số ≤5%): {n_ok_count}/{n}   Nhận đúng loại quả: {n_ok_type}/{n}   "
              f"Kết luận ĐẠT/KHÔNG ĐẠT đúng: {n_ok_verdict}/{n}")
        print(f"Sai số đếm TB: {sum_abs_cnt / n:.2f} quả/ảnh   Quả hỏng: thực tế {sum_gt_loi}, model báo {sum_pred_loi}, "
              f"lệch tuyệt đối {sum_abs_loi}")
        rows.append({"tong_ket": {"so_anh": n, "dem_dung": n_ok_count, "loai_dung": n_ok_type, "ket_luan_dung": n_ok_verdict,
                                  "sai_so_dem_tb": round(sum_abs_cnt / n, 2), "gt_loi": sum_gt_loi, "pred_loi": sum_pred_loi,
                                  "lech_loi": sum_abs_loi}})
    (out / "ket_qua.json").write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Ảnh đã khoanh: {out}")


if __name__ == "__main__":
    main()
