"""Đánh giá ở mức NGHIỆP VỤ (dùng cho chương thực nghiệm của báo cáo):
không chỉ mAP mà còn: đếm quả có đúng không, tỷ lệ % đạt chuẩn sai lệch bao nhiêu,
và kết luận ĐẠT/KHÔNG ĐẠT của AI trùng với nhãn thật bao nhiêu %.

    python training/evaluate_qc.py --data training/merged/data.yaml --weights models/fruit_qc.pt
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.qc import parse_class_name  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(ROOT / "training" / "merged" / "data.yaml"))
    ap.add_argument("--weights", default=str(ROOT / "models" / "fruit_qc.pt"))
    ap.add_argument("--split", default="test")
    ap.add_argument("--conf", type=float, default=0.35)
    ap.add_argument("--threshold", type=float, default=90)
    ap.add_argument("--out", default=str(ROOT / "training" / "runs" / "business_eval"))
    args = ap.parse_args()

    from ultralytics import YOLO

    d = yaml.safe_load(open(args.data, encoding="utf-8"))
    names = d["names"] if isinstance(d["names"], list) else [d["names"][k] for k in sorted(d["names"], key=int)]
    is_good = [parse_class_name(n)[1] == "tot" for n in names]
    base = Path(d.get("path", Path(args.data).parent))
    img_dir = base / d[args.split]
    lbl_dir = Path(str(img_dir).replace("images", "labels"))

    model = YOLO(args.weights)
    rows, count_err, ratio_err, decision_ok, n = [], 0, 0.0, 0, 0
    for img in sorted(img_dir.iterdir()):
        lbl = lbl_dir / (img.stem + ".txt")
        gt = [int(float(l.split()[0])) for l in lbl.read_text().splitlines() if l.strip()] if lbl.exists() else []
        if not gt:
            continue
        res = model.predict(str(img), conf=args.conf, agnostic_nms=True, verbose=False)[0]
        pred = [int(c) for c in res.boxes.cls.tolist()]
        g_good, p_good = sum(is_good[c] for c in gt), sum(is_good[c] for c in pred)
        g_ratio = g_good / len(gt) * 100
        p_ratio = p_good / len(pred) * 100 if pred else 0
        g_pass, p_pass = g_ratio >= args.threshold, (p_ratio >= args.threshold and len(pred) > 0)
        n += 1
        count_err += abs(len(pred) - len(gt))
        ratio_err += abs(p_ratio - g_ratio)
        decision_ok += int(g_pass == p_pass)
        rows.append([img.name, len(gt), len(pred), g_good, p_good, round(g_ratio, 1), round(p_ratio, 1), g_pass, p_pass])

    if n == 0:
        sys.exit("Không có ảnh có nhãn trong split này")
    summary = {
        "so_anh": n,
        "MAE_dem_qua": round(count_err / n, 3),
        "MAE_ty_le_dat_chuan_%": round(ratio_err / n, 2),
        "do_chinh_xac_ket_luan_DAT_KHONGDAT_%": round(decision_ok / n * 100, 2),
    }
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    with open(out / "per_image.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["anh", "gt_tong", "pred_tong", "gt_dat", "pred_dat", "gt_%", "pred_%", "gt_DAT", "pred_DAT"])
        w.writerows(rows)
    (out / "summary.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    print(f"Chi tiết: {out / 'per_image.csv'}")


if __name__ == "__main__":
    main()
