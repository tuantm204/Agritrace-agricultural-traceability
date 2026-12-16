"""Sinh ảnh khay từ ẢNH TỰ CHỤP (nền thật: giấy trắng, mặt bếp đen...) bằng cách THAY QUẢ:

  * giữ nguyên nền, ánh sáng, bố cục khay của ảnh thật;
  * mỗi vị trí quả được thay bằng một quả khác:
      - cà chua tốt: cắt từ chính ảnh tự chụp (đủ độ chín xanh/vàng/đỏ);
      - cà chua hỏng: quả thối trong dataset công khai, hoặc quả tự chụp được "vẽ" thêm lỗi nhẹ
        (đốm đen, vết nứt, thối cuống, vết dập, mốc) để model học lỗi nhỏ;
      - khay táo: thay toàn bộ bằng táo (tốt/hỏng) cắt từ dataset công khai;
  * ảnh gốc (đã gán nhãn) cũng được thêm vào, lặp nhiều lần với biến đổi nhẹ.

Lý do: dataset công khai khác xa ảnh thật (nền, ánh sáng, quả chín không đều), còn ảnh tự chụp quá ít
và gần như không có quả hỏng. Ghép như vậy giữ được "miền ảnh thật" mà vẫn cân bằng được số quả hỏng.

    python training/make_real_swap.py --real training/real_tomato/train --n-per-image 30
"""
from __future__ import annotations

import argparse
import math
import random
from pathlib import Path

import numpy as np
import yaml
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageOps

from make_tray_dataset import collect_crops, cutout

ROOT = Path(__file__).resolve().parent
IMG_EXT = {".jpg", ".jpeg", ".png"}


# ------------------------------------------------------------------ đọc ảnh thật
def load_real(real: Path, targets: list[str]):
    items = []
    for p in sorted((real / "images").iterdir()):
        if p.suffix.lower() not in IMG_EXT:
            continue
        im = ImageOps.exif_transpose(Image.open(p)).convert("RGB")
        W, H = im.size
        boxes = []
        for l in (real / "labels" / (p.stem + ".txt")).read_text().split("\n"):
            if not l.strip():
                continue
            c, x, y, w, h = l.split()
            x, y, w, h = float(x) * W, float(y) * H, float(w) * W, float(h) * H
            boxes.append((targets[int(c)], [x - w / 2, y - h / 2, x + w / 2, y + h / 2]))
        items.append((p.stem, im, boxes))
    return items


def crops_from_real(items) -> dict[str, list[Image.Image]]:
    """Cắt từng quả trong ảnh tự chụp, gom theo class (ca_chua__tot, tao__hong...)."""
    out: dict[str, list[Image.Image]] = {}
    for _, im, boxes in items:
        for name, b in boxes:
            c = im.crop([int(v) for v in b])
            c.thumbnail((320, 320))
            out.setdefault(name, []).append(c)
    return out


# ------------------------------------------------------------------ vẽ lỗi nhẹ lên quả tốt
def _blob(size, cx, cy, r, irregular=0.35, n=48):
    """Mảng hình dạng tự nhiên: bán kính dao động mượt (vài hài bậc thấp), không răng cưa."""
    ph = [random.uniform(0, 2 * math.pi) for _ in range(3)]
    amp = [random.uniform(0, irregular) * f for f in (0.6, 0.35, 0.2)]
    pts = []
    for k in range(n):
        a = 2 * math.pi * k / n
        rr = r * (1 + sum(am * math.sin((j + 2) * a + p) for j, (am, p) in enumerate(zip(amp, ph))))
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).polygon(pts, fill=255)
    return m


def paint_defect(c: Image.Image) -> Image.Image:
    """Vẽ 1–2 loại lỗi lên quả (ảnh RGB đã cắt sát quả). Trả về ảnh RGB."""
    c = c.convert("RGB").copy()
    w, h = c.size
    s = min(w, h)
    kinds = random.sample(["spot", "crack", "stem_rot", "bruise", "mold"], k=random.choice([1, 1, 2]))
    for kind in kinds:
        # vị trí trong phần thân quả (tránh mép)
        cx = w / 2 + random.uniform(-0.22, 0.22) * w
        cy = h / 2 + random.uniform(-0.22, 0.22) * h
        if kind == "spot":  # đốm đen/nâu (thán thư, thối đít quả)
            for _ in range(random.randint(1, 3)):
                r = s * random.uniform(0.05, 0.16)
                x = cx + random.uniform(-0.15, 0.15) * w
                y = cy + random.uniform(-0.15, 0.15) * h
                halo = _blob(c.size, x, y, r * 1.35).filter(ImageFilter.GaussianBlur(r * 0.25))
                c.paste(Image.new("RGB", c.size, (150, 110, 60)), (0, 0), halo.point(lambda v: int(v * 0.5)))
                core = _blob(c.size, x, y, r).filter(ImageFilter.GaussianBlur(max(1, r * 0.12)))
                col = random.choice([(35, 25, 18), (60, 40, 25), (80, 55, 30), (25, 22, 20)])
                c.paste(Image.new("RGB", c.size, col), (0, 0), core)
        elif kind == "crack":  # nứt hở: đường gấp khúc tối, viền sáng
            m_dark = Image.new("L", c.size, 0)
            m_lite = Image.new("L", c.size, 0)
            d1, d2 = ImageDraw.Draw(m_dark), ImageDraw.Draw(m_lite)
            for _ in range(random.randint(1, 3)):
                a = random.uniform(0, 2 * math.pi)
                L = s * random.uniform(0.18, 0.4)
                pts = [(cx, cy)]
                for k in range(1, 6):
                    a += random.uniform(-0.35, 0.35)
                    pts.append((pts[-1][0] + L / 5 * math.cos(a), pts[-1][1] + L / 5 * math.sin(a)))
                wd = max(2, int(s * random.uniform(0.02, 0.045)))
                d2.line(pts, fill=255, width=wd * 2 + 2, joint="curve")
                d1.line(pts, fill=255, width=wd, joint="curve")
            c.paste(Image.new("RGB", c.size, (225, 200, 150)), (0, 0), m_lite.filter(ImageFilter.GaussianBlur(1.5)).point(lambda v: int(v * 0.7)))
            c.paste(Image.new("RGB", c.size, random.choice([(70, 45, 30), (110, 80, 50), (50, 35, 28)])), (0, 0),
                    m_dark.filter(ImageFilter.GaussianBlur(0.8)))
        elif kind == "stem_rot":  # thối quanh cuống: lỗ tối, vòng vàng
            r = s * random.uniform(0.09, 0.17)
            x, y = w / 2 + random.uniform(-0.08, 0.08) * w, h / 2 + random.uniform(-0.08, 0.08) * h
            ring = _blob(c.size, x, y, r * 1.45, 0.2).filter(ImageFilter.GaussianBlur(r * 0.2))
            c.paste(Image.new("RGB", c.size, (215, 190, 70)), (0, 0), ring.point(lambda v: int(v * 0.75)))
            core = _blob(c.size, x, y, r, 0.3).filter(ImageFilter.GaussianBlur(1))
            tex = Image.effect_noise(c.size, 40).convert("RGB")
            hole = Image.blend(Image.new("RGB", c.size, random.choice([(90, 80, 70), (120, 110, 90), (70, 60, 50)])), tex, 0.25)
            c.paste(hole, (0, 0), core)
            inner = _blob(c.size, x, y, r * 0.55, 0.4).filter(ImageFilter.GaussianBlur(r * 0.2))
            c.paste(Image.new("RGB", c.size, (30, 25, 20)), (0, 0), inner)
        elif kind == "bruise":  # vết dập: mảng tối, nhạt màu, mềm mép
            r = s * random.uniform(0.15, 0.3)
            m = _blob(c.size, cx, cy, r, 0.3).filter(ImageFilter.GaussianBlur(r * 0.35))
            dark = ImageEnhance.Color(ImageEnhance.Brightness(c).enhance(random.uniform(0.35, 0.5))).enhance(0.55)
            dark = Image.blend(dark, Image.new("RGB", c.size, (90, 60, 35)), 0.25)
            c.paste(dark, (0, 0), m.point(lambda v: int(v * 0.95)))
        else:  # mốc trắng/xám
            r = s * random.uniform(0.08, 0.18)
            m = _blob(c.size, cx, cy, r, 0.45).filter(ImageFilter.GaussianBlur(r * 0.3))
            tex = Image.effect_noise(c.size, 70).convert("RGB")
            mold = Image.blend(Image.new("RGB", c.size, random.choice([(230, 230, 220), (180, 180, 170), (140, 150, 130)])), tex, 0.35)
            c.paste(mold, (0, 0), m)
    return c


# ------------------------------------------------------------------ dán quả
def aug_crop(c: Image.Image) -> Image.Image:
    if random.random() < 0.5:
        c = ImageOps.mirror(c)
    c = c.rotate(random.choice([0, 90, 180, 270]) + random.uniform(-15, 15), resample=Image.BICUBIC, expand=False,
                 fillcolor=c.getpixel((0, 0)))
    c = ImageEnhance.Brightness(c).enhance(random.uniform(0.85, 1.12))
    return ImageEnhance.Color(c).enhance(random.uniform(0.85, 1.15))


def match_light(c: Image.Image, ref: Image.Image) -> Image.Image:
    """Đưa độ sáng trung bình của quả dán về gần quả gốc ở vị trí đó (hoà vào ánh sáng ảnh thật)."""
    a = np.asarray(c, np.float32).mean()
    b = np.asarray(ref, np.float32).mean()
    k = np.clip((b + 1) / (a + 1), 0.75, 1.3)
    return ImageEnhance.Brightness(c).enhance(float(0.5 + 0.5 * k))


def paste(img: Image.Image, crop: Image.Image, box, scale=1.08):
    x1, y1, x2, y2 = box
    side = max(x2 - x1, y2 - y1) * scale
    cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
    ref = img.crop([int(v) for v in box])
    c = match_light(crop, ref).resize((max(8, int(side)), max(8, int(side))), Image.LANCZOS)
    rgba = cutout(c)
    img.paste(rgba, (int(cx - side / 2), int(cy - side / 2)), rgba)
    r = side * 0.465  # elip cutout chiếm ~3.5%–96.5% ô
    return [cx - r, cy - r, cx + r, cy + r]


def to_yolo(name_box, targets, W, H):
    out = []
    for name, (x1, y1, x2, y2) in name_box:
        x1, y1, x2, y2 = max(0, x1), max(0, y1), min(W, x2), min(H, y2)
        if x2 - x1 < 4 or y2 - y1 < 4:
            continue
        out.append(f"{targets.index(name)} {(x1 + x2) / 2 / W:.6f} {(y1 + y2) / 2 / H:.6f} {(x2 - x1) / W:.6f} {(y2 - y1) / H:.6f}")
    return out


def finish(img: Image.Image, labels_xyxy, max_side: int):
    """Biến đổi toàn ảnh: thu nhỏ, sáng tối, cân bằng trắng nhẹ, lật."""
    W, H = img.size
    k = max_side / max(W, H)
    if k < 1:
        img = img.resize((int(W * k), int(H * k)), Image.LANCZOS)
        labels_xyxy = [(n, [v * k for v in b]) for n, b in labels_xyxy]
    W, H = img.size
    if random.random() < 0.5:
        img = ImageOps.mirror(img)
        labels_xyxy = [(n, [W - b[2], b[1], W - b[0], b[3]]) for n, b in labels_xyxy]
    img = ImageEnhance.Brightness(img).enhance(random.uniform(0.75, 1.2))
    img = ImageEnhance.Contrast(img).enhance(random.uniform(0.85, 1.15))
    if random.random() < 0.5:  # ám màu (đèn vàng / trời râm)
        tint = random.choice([(255, 235, 200), (220, 230, 255), (255, 250, 240)])
        img = Image.blend(img, Image.new("RGB", img.size, tint), random.uniform(0.04, 0.12))
    if random.random() < 0.25:
        img = img.filter(ImageFilter.GaussianBlur(random.uniform(0.5, 1.4)))
    return img, labels_xyxy


# ------------------------------------------------------------------ main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--real", nargs="+", default=[str(ROOT / "real_tomato" / "train"), str(ROOT / "real_own" / "train")],
                    help="Các thư mục ảnh tự chụp đã gán nhãn (images/ + labels/)")
    ap.add_argument("--merged", default=str(ROOT / "merged"))
    ap.add_argument("--out", default=str(ROOT / "raw" / "real_swap"))
    ap.add_argument("--config", default=str(ROOT / "datasets.yaml"))
    ap.add_argument("--n-per-image", type=int, default=30)
    ap.add_argument("--orig-repeat", type=int, default=6)
    ap.add_argument("--apple-frac", type=float, default=0.4)
    ap.add_argument("--max-side", type=int, default=1280)
    ap.add_argument("--preview", type=int, default=0)
    ap.add_argument("--seed", type=int, default=11)
    args = ap.parse_args()
    random.seed(args.seed)
    np.random.seed(args.seed)
    targets = yaml.safe_load(open(args.config, encoding="utf-8"))["target_classes"]
    items = [it for r in args.real if Path(r, "images").exists() for it in load_real(Path(r), targets)]
    own = crops_from_real(items)          # quả cắt từ ảnh tự chụp
    pub = collect_crops(Path(args.merged), 1500) if Path(args.merged, "data.yaml").exists() else {}
    print(f"Ảnh thật: {len(items)} | quả tự chụp: " + ", ".join(f"{k}={len(v)}" for k, v in own.items())
          + " | quả dataset: " + ", ".join(f"{k}={len(v)}" for k, v in pub.items()), flush=True)

    def pick(cls: str, own_frac: float):
        """Ưu tiên quả tự chụp; thỉnh thoảng lấy quả dataset công khai cho đa dạng."""
        a, b = own.get(cls, []), pub.get(cls, [])
        if a and (not b or random.random() < own_frac):
            return random.choice(a)
        return random.choice(b) if b else None
    has_apple = bool(own.get("tao__tot") or pub.get("tao__tot"))

    out = Path(args.out)
    jobs = []
    for stem, im, boxes in items:
        jobs += [("orig", stem, im, boxes)] * args.orig_repeat
        jobs += [("swap", stem, im, boxes)] * args.n_per_image
    random.shuffle(jobs)
    if args.preview:
        jobs = [j for j in jobs if j[0] == "swap"][: args.preview]
    for i, (mode, stem, im, boxes) in enumerate(jobs):
        img = im.copy()
        labels = []
        if mode == "orig":
            labels = [(n, list(b)) for n, b in boxes]
        else:
            apple = has_apple and random.random() < args.apple_frac
            fruit = "tao" if apple else "ca_chua"
            p_def = random.choice([0.0, 0.08, 0.15, 0.25, 0.4])
            n_def = sum(random.random() < p_def for _ in boxes)
            idx_def = set(random.sample(range(len(boxes)), n_def))
            for k, (_, b) in enumerate(boxes):
                bad = k in idx_def
                if not bad:
                    c = pick(f"{fruit}__tot", 0.85)
                elif fruit == "ca_chua" and random.random() < 0.15:
                    # vẽ lỗi nhẹ chỉ dùng cho cà chua (trên táo dễ bị nhầm với vân sọc tự nhiên)
                    c = paint_defect(pick("ca_chua__tot", 0.9))
                else:
                    c = pick(f"{fruit}__hong", 0.7)
                if c is None:
                    c, bad = pick(f"{fruit}__tot", 0.85), False
                nb = paste(img, aug_crop(c), b, scale=random.uniform(1.02, 1.12))
                labels.append((f"{fruit}__{'hong' if bad else 'tot'}", nb))
        img, labels = finish(img, labels, args.max_side)
        W, H = img.size
        if args.preview:
            d = ImageDraw.Draw(img)
            for n, b in labels:
                d.rectangle(b, outline=(239, 68, 68) if n.endswith("hong") else (34, 197, 94), width=4)
            (out / "preview").mkdir(parents=True, exist_ok=True)
            img.save(out / "preview" / f"swap_{i:03d}.jpg", quality=85)
            continue
        split = "valid" if random.random() < 0.1 else "train"
        (out / split / "images").mkdir(parents=True, exist_ok=True)
        (out / split / "labels").mkdir(parents=True, exist_ok=True)
        name = f"{mode}_{stem}_{i:05d}"
        img.save(out / split / "images" / f"{name}.jpg", quality=random.randint(75, 95))
        (out / split / "labels" / f"{name}.txt").write_text("\n".join(to_yolo(labels, targets, W, H)))
        if (i + 1) % 100 == 0:
            print(f"  {i + 1}/{len(jobs)}", flush=True)
    if not args.preview:
        (out / "data.yaml").write_text("names:\n" + "".join(f"  - {t}\n" for t in targets), encoding="utf-8")
    print(f"Xong: {len(jobs)} ảnh -> {out}")


if __name__ == "__main__":
    main()
