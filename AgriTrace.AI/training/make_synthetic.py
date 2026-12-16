"""Sinh dataset GIẢ LẬP (quả vẽ bằng hình tròn) chỉ để chạy thử toàn bộ pipeline khi chưa có dữ liệu thật.
KHÔNG dùng model train từ dữ liệu này cho demo thật.

    python training/make_synthetic.py --n 120
"""
from __future__ import annotations

import argparse
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent
NAMES = ["fresh_tomato", "rotten_tomato", "fresh_orange", "rotten_orange", "fresh_apple", "rotten_apple"]
BASE_COLORS = {"tomato": (210, 35, 30), "orange": (245, 145, 20), "apple": (170, 25, 40)}


def jitter(c, k=20):
    return tuple(max(0, min(255, v + random.randint(-k, k))) for v in c)


def draw_fruit(d: ImageDraw.ImageDraw, cx, cy, r, fruit, rotten):
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=jitter(BASE_COLORS[fruit]))
    d.ellipse([cx - r * 0.5, cy - r * 0.6, cx - r * 0.1, cy - r * 0.2], fill=jitter((255, 230, 220), 10))  # bóng sáng
    if fruit != "orange":
        d.rectangle([cx - 2, cy - r - 6, cx + 2, cy - r + 4], fill=(40, 120, 30))
    if rotten:
        for _ in range(random.randint(1, 3)):
            rr = r * random.uniform(0.25, 0.5)
            ox, oy = random.uniform(-r * 0.4, r * 0.4), random.uniform(-r * 0.4, r * 0.4)
            d.ellipse([cx + ox - rr, cy + oy - rr, cx + ox + rr, cy + oy + rr], fill=jitter((70, 45, 25), 15))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=120)
    ap.add_argument("--out", default=str(ROOT / "raw" / "synthetic"))
    ap.add_argument("--size", type=int, default=640)
    args = ap.parse_args()
    random.seed(0)
    out = Path(args.out)
    for i in range(args.n):
        split = "train" if i < args.n * 0.7 else ("valid" if i < args.n * 0.85 else "test")
        (out / split / "images").mkdir(parents=True, exist_ok=True)
        (out / split / "labels").mkdir(parents=True, exist_ok=True)
        S = args.size
        img = Image.new("RGB", (S, S), jitter((205, 180, 140), 25))  # khay tre
        d = ImageDraw.Draw(img)
        fruit = random.choice(list(BASE_COLORS))
        labels, placed = [], []
        for _ in range(random.randint(6, 14)):
            r = random.randint(30, 50)
            for _try in range(30):
                cx, cy = random.randint(r + 8, S - r - 8), random.randint(r + 12, S - r - 8)
                if all((cx - x) ** 2 + (cy - y) ** 2 > (r + rr + 4) ** 2 for x, y, rr in placed):
                    break
            else:
                continue
            placed.append((cx, cy, r))
            rotten = random.random() < 0.25
            draw_fruit(d, cx, cy, r, fruit, rotten)
            cls = NAMES.index(f"{'rotten' if rotten else 'fresh'}_{fruit}")
            labels.append(f"{cls} {cx / S:.6f} {cy / S:.6f} {2 * r / S:.6f} {2 * r / S:.6f}")
        img = img.filter(ImageFilter.GaussianBlur(0.6))
        img.save(out / split / "images" / f"syn_{i:04d}.jpg", quality=90)
        (out / split / "labels" / f"syn_{i:04d}.txt").write_text("\n".join(labels))
    (out / "data.yaml").write_text("names:\n" + "".join(f"  - {n}\n" for n in NAMES))
    print(f"Đã sinh {args.n} ảnh -> {out}")


if __name__ == "__main__":
    main()
