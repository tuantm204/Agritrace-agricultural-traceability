"""Tải các dataset Roboflow khai báo trong training/datasets.yaml (định dạng YOLOv8).

    export ROBOFLOW_API_KEY=xxxx        # lấy ở https://app.roboflow.com -> Settings -> API Keys
    python training/download_roboflow.py
"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default=str(ROOT / "datasets.yaml"))
    ap.add_argument("--out", default=str(ROOT / "raw"))
    ap.add_argument("--api-key", default=os.getenv("ROBOFLOW_API_KEY"))
    args = ap.parse_args()
    if not args.api_key:
        sys.exit("Thiếu ROBOFLOW_API_KEY (đặt biến môi trường hoặc --api-key)")

    from roboflow import Roboflow  # pip install roboflow

    rf = Roboflow(api_key=args.api_key)
    cfg = yaml.safe_load(open(args.config, encoding="utf-8"))
    for src in cfg["sources"]:
        r = src.get("roboflow")
        if not r:
            continue
        dest = Path(args.out) / src["name"]
        if (dest / "data.yaml").exists():
            print(f"[skip] {src['name']} đã có")
            continue
        print(f"[tải] {r['workspace']}/{r['project']} v{r['version']} -> {dest}")
        try:
            rf.workspace(r["workspace"]).project(r["project"]).version(int(r["version"])).download(
                "yolov8", location=str(dest), overwrite=True
            )
        except Exception as e:  # dataset bị xoá/đổi tên -> báo và đi tiếp
            print(f"[lỗi] {src['name']}: {e}")


if __name__ == "__main__":
    main()
