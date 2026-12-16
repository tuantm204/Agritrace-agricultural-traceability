"""Chạy TOÀN BỘ quy trình train trên Kaggle ở chế độ "Save Version" (chạy nền, không cần mở trình duyệt,
kết quả được lưu vĩnh viễn trong mục Output của phiên bản notebook).

Chuẩn bị 1 lần: Notebook -> Add-ons -> Secrets -> thêm ROBOFLOW_API_KEY (bật cho notebook này).
Ô duy nhất của notebook:
    !cp -r /kaggle/input/*/ai_service /kaggle/working/ 2>/dev/null; python /kaggle/working/ai_service/training/kaggle_run.py

Kết quả: /kaggle/working/fruit_qc.pt, /kaggle/working/train_results.zip, /kaggle/working/ket_qua.txt
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORK = Path("/kaggle/working")
N_TRAYS = int(os.getenv("N_TRAYS", "1500"))
N_SWAP = int(os.getenv("N_SWAP", "25"))
EPOCHS = int(os.getenv("EPOCHS", "60"))


def sh(cmd: str) -> None:
    print(f"\n>>> {cmd}", flush=True)
    subprocess.run(cmd, shell=True, check=True, cwd=ROOT)


def get_key() -> str:
    key = os.getenv("ROBOFLOW_API_KEY", "")
    if key:
        return key
    try:
        from kaggle_secrets import UserSecretsClient

        return UserSecretsClient().get_secret("ROBOFLOW_API_KEY")
    except Exception as e:  # noqa: BLE001
        sys.exit(f"Thiếu ROBOFLOW_API_KEY (thêm trong Add-ons -> Secrets): {e}")


def main() -> None:
    os.environ["ROBOFLOW_API_KEY"] = get_key()
    os.environ["PYTHONUNBUFFERED"] = "1"
    sh("pip -q install ultralytics roboflow")
    import torch  # sau khi cài ultralytics

    gpus = torch.cuda.device_count()
    device = ",".join(str(i) for i in range(gpus)) if gpus else "cpu"
    batch = 16 * max(1, gpus)
    print(f"GPU: {gpus} -> device={device}, batch={batch}", flush=True)

    shutil.rmtree(ROOT / "training" / "raw" / "synthetic_tray", ignore_errors=True)
    shutil.rmtree(ROOT / "training" / "raw" / "real_swap", ignore_errors=True)
    sh("python training/download_roboflow.py")
    sh("python training/merge_datasets.py")
    sh(f"python training/make_tray_dataset.py --n {N_TRAYS} --workers {os.cpu_count() or 2} --seed 7")
    sh("python training/make_tray_dataset.py --preview 8 --seed 99")
    sh(f"python training/make_real_swap.py --n-per-image {N_SWAP} --orig-repeat 8 --seed 11")
    sh("python training/make_real_swap.py --preview 12 --seed 98 --out training/raw/real_swap_preview")
    sh("python training/merge_datasets.py")
    sh(f"python training/train.py --model yolo11s.pt --epochs {EPOCHS} --patience 15 "
       f"--batch {batch} --device {device} --workers 4")
    sh("python training/evaluate_qc.py")
    sh("python training/test_real_trays.py")

    # gom kết quả vào /kaggle/working (được lưu lại), xoá dữ liệu nặng cho output gọn
    shutil.copy2(ROOT / "models" / "fruit_qc.pt", WORK / "fruit_qc.pt")
    for src, dst in (("synthetic_tray/preview", "tray_preview"), ("real_swap_preview/preview", "real_swap_preview")):
        prev = ROOT / "training" / "raw" / src
        if prev.exists():
            shutil.copytree(prev, ROOT / "training" / "runs" / dst, dirs_exist_ok=True)
    shutil.make_archive(str(WORK / "train_results"), "zip", ROOT / "training", "runs")
    summary = []
    for f in ("runs/real_test/ket_qua.json", "runs/business_eval/summary.json", "runs/fruit_qc/test_metrics.json"):
        p = ROOT / "training" / f
        if p.exists():
            summary.append(f"== {f}\n{p.read_text(encoding='utf-8')}")
    (WORK / "ket_qua.txt").write_text("\n\n".join(summary), encoding="utf-8")
    print("\n".join(summary))
    for d in ("raw", "merged"):
        shutil.rmtree(ROOT / "training" / d, ignore_errors=True)
    print("\nXONG_HET", flush=True)


if __name__ == "__main__":
    main()
