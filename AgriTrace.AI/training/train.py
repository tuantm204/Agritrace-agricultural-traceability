"""Fine-tune YOLO cho bài toán QC quả.

    python training/train.py --data training/merged/data.yaml --model yolo11s.pt --epochs 80
    # Trên Colab GPU T4: yolo11s ~ 1-2 phút/epoch với ~3k ảnh. CPU rất chậm, chỉ dùng để chạy thử.

Xong sẽ copy best.pt -> models/fruit_qc.pt để AI service dùng ngay.
"""
from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(ROOT / "training" / "merged" / "data.yaml"))
    ap.add_argument("--model", default="yolo11s.pt", help="yolo11n.pt (nhẹ) | yolo11s.pt | yolo11m.pt")
    ap.add_argument("--epochs", type=int, default=80)
    ap.add_argument("--imgsz", type=int, default=640)
    ap.add_argument("--batch", type=int, default=16)
    ap.add_argument("--device", default=None, help="0 (GPU) | cpu")
    ap.add_argument("--patience", type=int, default=20)
    ap.add_argument("--name", default="fruit_qc")
    ap.add_argument("--project", default=str(ROOT / "training" / "runs"))
    ap.add_argument("--workers", type=int, default=4)
    args = ap.parse_args()

    from ultralytics import YOLO

    model = YOLO(args.model)
    model.train(
        data=args.data, epochs=args.epochs, imgsz=args.imgsz, batch=args.batch, device=args.device,
        patience=args.patience, project=args.project, name=args.name, exist_ok=True, workers=args.workers,
        # Augment phù hợp ảnh chụp khay quả: xoay/lật tự do, đổi sáng; KHÔNG đổi màu sắc mạnh vì màu là
        # dấu hiệu quan trọng để phân biệt quả hỏng
        degrees=15, flipud=0.5, fliplr=0.5, hsv_h=0.005, hsv_s=0.4, hsv_v=0.35, mosaic=1.0, mixup=0.05,
        close_mosaic=10, cos_lr=True, seed=42, plots=True,
    )
    run_dir = Path(args.project) / args.name
    best = run_dir / "weights" / "best.pt"
    metrics = YOLO(str(best)).val(data=args.data, split="test", imgsz=args.imgsz, device=args.device,
                                   project=args.project, name=args.name + "_test", exist_ok=True, plots=True)
    summary = {
        "mAP50": round(float(metrics.box.map50), 4),
        "mAP50_95": round(float(metrics.box.map), 4),
        "precision": round(float(metrics.box.mp), 4),
        "recall": round(float(metrics.box.mr), 4),
        "per_class_mAP50_95": {metrics.names[int(c)]: round(float(m), 4)
                               for c, m in zip(metrics.box.ap_class_index, metrics.box.maps[metrics.box.ap_class_index])},
    }
    (run_dir / "test_metrics.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False))
    print(json.dumps(summary, indent=2, ensure_ascii=False))

    dst = ROOT / "models" / "fruit_qc.pt"
    dst.parent.mkdir(exist_ok=True)
    shutil.copy2(best, dst)
    print(f"Đã copy model -> {dst}")


if __name__ == "__main__":
    main()
