"""Gộp nhiều dataset YOLO (tên class khác nhau) thành 1 dataset với class thống nhất `<qua>__<trang_thai>`.

    python training/merge_datasets.py --inspect      # chỉ xem class gốc -> class đích
    python training/merge_datasets.py                # gộp vào training/merged/
"""
from __future__ import annotations

import argparse
import random
import re
import shutil
from collections import Counter, defaultdict
from pathlib import Path
from typing import Optional

import yaml

ROOT = Path(__file__).resolve().parent
IMG_EXT = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}
SPLIT_ALIASES = {"train": "train", "valid": "val", "val": "val", "test": "test"}

FRUIT_KEYWORDS = {
    "ca_chua": ["tomato", "tomatoes", "ca_chua", "cachua"],
    "cam": ["orange", "oranges", "citrus", "cam"],
    "tao": ["apple", "apples", "tao"],
    "chuoi": ["banana", "bananas", "chuoi"],
    "dua_chuot": ["cucumber", "dua_chuot"],
    "xoai": ["mango", "xoai"],
}
# thứ tự quan trọng: kiểm tra lỗi cụ thể trước, "fresh" sau
STATUS_KEYWORDS = [
    ("dap_nat", ["bruise", "bruised", "damaged", "damage", "crack", "cracked", "dap"]),
    ("sau_hai", ["pest", "insect", "worm", "borer", "sau"]),
    ("meo_veo", ["deformed", "misshapen", "deform", "meo"]),
    ("nam_moc", ["mold", "mould", "fungus", "fungal", "blight", "anthracnose", "nam"]),
    ("hong", ["rotten", "rot", "spoiled", "spoil", "bad", "decay", "defect", "disease", "diseased", "hong", "old"]),
    ("tot", ["fresh", "good", "healthy", "ripe", "unripe", "tot", "new"]),
]


def _norm(s: str) -> str:
    return re.sub(r"[\s\-]+", "_", s.strip().lower())


def auto_map(name: str, default_fruit: Optional[str], targets: list[str]) -> Optional[str]:
    n = _norm(name)
    tokens = set(n.split("_"))
    fruit = None
    for code, kws in FRUIT_KEYWORDS.items():
        for k in kws:
            # từ tiếng Việt ngắn (cam, tao...) phải khớp nguyên token; từ tiếng Anh cho phép dính liền (freshapples)
            if (len(k) <= 4 and k in tokens) or (len(k) > 4 and k in n):
                fruit = code
                break
        if fruit:
            break
    fruit = fruit or default_fruit
    status = None
    for st, kws in STATUS_KEYWORDS:
        if any((len(k) <= 3 and k in tokens) or (len(k) > 3 and k in n) for k in kws):
            status = st
            break
    if not fruit or not status:
        return None
    cand = f"{fruit}__{status}"
    if cand in targets:
        return cand
    if status != "tot" and f"{fruit}__hong" in targets:  # lỗi chi tiết nhưng model chỉ có "hỏng"
        return f"{fruit}__hong"
    return None


def read_names(data_yaml: Path) -> list[str]:
    d = yaml.safe_load(open(data_yaml, encoding="utf-8"))
    names = d["names"]
    if isinstance(names, dict):
        names = [names[k] for k in sorted(names, key=int)]
    return [str(n) for n in names]


def find_splits(root: Path) -> dict[str, tuple[Path, Path]]:
    out = {}
    for d in root.iterdir() if root.exists() else []:
        if d.is_dir() and d.name.lower() in SPLIT_ALIASES:
            img, lbl = d / "images", d / "labels"
            if img.exists() and lbl.exists():
                out[SPLIT_ALIASES[d.name.lower()]] = (img, lbl)
    if not out and (root / "images").exists():  # dạng images/train, labels/train
        for s in (root / "images").iterdir():
            if s.name.lower() in SPLIT_ALIASES:
                out[SPLIT_ALIASES[s.name.lower()]] = (s, root / "labels" / s.name)
    return out


def build_mapping(src: dict, names: list[str], targets: list[str]) -> dict[int, Optional[int]]:
    cmap = {_norm(k): v for k, v in (src.get("class_map") or {}).items()}
    mapping = {}
    for i, n in enumerate(names):
        tgt = cmap.get(_norm(n)) if _norm(n) in cmap else auto_map(n, src.get("default_fruit"), targets)
        mapping[i] = targets.index(tgt) if tgt in targets else None
    return mapping


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default=str(ROOT / "datasets.yaml"))
    ap.add_argument("--raw", default=str(ROOT / "raw"))
    ap.add_argument("--out", default=str(ROOT / "merged"))
    ap.add_argument("--inspect", action="store_true")
    ap.add_argument("--val-ratio", type=float, default=0.15)
    ap.add_argument("--keep-negatives", type=float, default=0.05,
                    help="Tỷ lệ giữ lại ảnh không còn nhãn nào (làm mẫu nền)")
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()
    random.seed(args.seed)

    cfg = yaml.safe_load(open(args.config, encoding="utf-8"))
    targets: list[str] = cfg["target_classes"]
    out = Path(args.out)
    if not args.inspect:
        if out.exists():
            shutil.rmtree(out)
        for s in ("train", "val", "test"):
            (out / "images" / s).mkdir(parents=True, exist_ok=True)
            (out / "labels" / s).mkdir(parents=True, exist_ok=True)

    stats: dict[str, Counter] = defaultdict(Counter)
    img_count: Counter = Counter()
    for src in cfg["sources"]:
        root = Path(src["path"]) if src.get("path") else Path(args.raw) / src["name"]
        if not root.is_absolute() and src.get("path"):
            root = ROOT.parent / root
        dy = root / "data.yaml"
        if not dy.exists():
            print(f"[bỏ qua] {src['name']}: không thấy {dy}")
            continue
        names = read_names(dy)
        mapping = build_mapping(src, names, targets)
        print(f"\n=== {src['name']} ({len(names)} class)")
        for i, n in enumerate(names):
            t = targets[mapping[i]] if mapping[i] is not None else "-- BỎ QUA --"
            print(f"  {n:30s} -> {t}")
        if args.inspect:
            continue

        splits = find_splits(root)
        items: list[tuple[str, Path, Path]] = []
        for split, (img_dir, lbl_dir) in splits.items():
            for img in img_dir.iterdir():
                if img.suffix.lower() in IMG_EXT:
                    items.append((split, img, lbl_dir / (img.stem + ".txt")))
        if "val" not in splits:  # nguồn chỉ có train -> tự tách val
            random.shuffle(items)
            n_val = int(len(items) * args.val_ratio)
            items = [("val" if i < n_val else s, a, b) for i, (s, a, b) in enumerate(items)]

        for split, img, lbl in items:
            lines_out = []
            had_labels = False
            if lbl.exists():
                for line in lbl.read_text().splitlines():
                    p = line.split()
                    if len(p) < 5:
                        continue
                    had_labels = True
                    new = mapping.get(int(float(p[0])))
                    if new is None:
                        continue
                    if len(p) > 5:  # polygon (segmentation) -> đổi sang bbox
                        xs, ys = list(map(float, p[1::2])), list(map(float, p[2::2]))
                        x1, x2, y1, y2 = min(xs), max(xs), min(ys), max(ys)
                        p = [p[0], (x1 + x2) / 2, (y1 + y2) / 2, x2 - x1, y2 - y1]
                    lines_out.append(f"{new} " + " ".join(f"{float(v):.6f}" for v in p[1:5]))
                    stats[split][targets[new]] += 1
            if not lines_out and had_labels and random.random() > args.keep_negatives:
                continue
            stem = f"{src['name']}__{img.stem}"
            shutil.copy2(img, out / "images" / split / (stem + img.suffix.lower()))
            (out / "labels" / split / (stem + ".txt")).write_text("\n".join(lines_out))
            img_count[split] += 1

    if args.inspect:
        return
    if img_count["test"] == 0:  # không có test -> lấy bớt từ val
        vals = sorted((out / "images" / "val").iterdir())
        random.shuffle(vals)
        for img in vals[: len(vals) // 2]:
            shutil.move(str(img), out / "images" / "test" / img.name)
            lb = out / "labels" / "val" / (img.stem + ".txt")
            shutil.move(str(lb), out / "labels" / "test" / lb.name)
            img_count["val"] -= 1
            img_count["test"] += 1

    data = {"path": str(out.resolve()), "train": "images/train", "val": "images/val", "test": "images/test",
            "names": {i: n for i, n in enumerate(targets)}}
    yaml.safe_dump(data, open(out / "data.yaml", "w", encoding="utf-8"), allow_unicode=True, sort_keys=False)

    print("\n=== KẾT QUẢ GỘP ===")
    print("Số ảnh:", dict(img_count))
    for split in ("train", "val", "test"):
        print(f"  {split}: " + ", ".join(f"{k}={v}" for k, v in sorted(stats[split].items())))
    print(f"-> {out / 'data.yaml'}")


if __name__ == "__main__":
    main()
