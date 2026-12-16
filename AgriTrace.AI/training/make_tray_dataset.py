"""Sinh ảnh KHAY QUẢ giả lập giống ảnh thực tế ở điểm tập kết: 15–30 quả xếp hàng sát nhau trong thùng
carton / khay xốp / rổ, có quả hỏng xen giữa, chụp hơi chéo. Nhãn YOLO được sinh tự động.

Lý do: dataset công khai chủ yếu là ảnh 1–2 quả chụp cận -> model không đếm được cả khay.

Quả được CẮT từ tập TRAIN của dataset đã gộp (training/merged), nên không rò rỉ sang val/test.

    python training/merge_datasets.py                 # gộp dataset gốc trước
    python training/make_tray_dataset.py --n 3000     # -> training/raw/synthetic_tray
    python training/merge_datasets.py                 # gộp lại, lần này có thêm synthetic_tray
"""
from __future__ import annotations

import argparse
import math
import random
from collections import defaultdict
from pathlib import Path

import numpy as np
import yaml
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parent
IMG_EXT = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


# ------------------------------------------------------------------ cắt quả
def collect_crops(merged: Path, max_per_class: int, min_side: int = 40) -> dict[str, list[Image.Image]]:
    d = yaml.safe_load(open(merged / "data.yaml", encoding="utf-8"))
    names = d["names"] if isinstance(d["names"], list) else [d["names"][k] for k in sorted(d["names"], key=int)]
    img_dir, lbl_dir = merged / "images" / "train", merged / "labels" / "train"
    files = [p for p in img_dir.iterdir() if p.suffix.lower() in IMG_EXT]
    random.shuffle(files)
    crops: dict[str, list[Image.Image]] = defaultdict(list)
    for p in files:
        lbl = lbl_dir / (p.stem + ".txt")
        if not lbl.exists():
            continue
        lines = [l.split() for l in lbl.read_text().splitlines() if l.strip()]
        if not lines or all(len(crops[names[int(l[0])]]) >= max_per_class for l in lines):
            continue
        try:
            im = Image.open(p).convert("RGB")
        except Exception:
            continue
        W, H = im.size
        for l in lines:
            name = names[int(l[0])]
            if len(crops[name]) >= max_per_class:
                continue
            cx, cy, w, h = (float(v) for v in l[1:5])
            x1, y1, x2, y2 = (cx - w / 2) * W, (cy - h / 2) * H, (cx + w / 2) * W, (cy + h / 2) * H
            bw, bh = x2 - x1, y2 - y1
            # bỏ quả quá nhỏ, bị cắt ở mép ảnh (trừ ảnh cận 1 quả chiếm gần hết khung), hoặc khung méo
            if min(bw, bh) < min_side or ((x1 < 2 or y1 < 2 or x2 > W - 2 or y2 > H - 2) and bw * bh < 0.45 * W * H):
                continue
            if not 0.7 <= bw / bh <= 1.45:
                continue
            c = im.crop((int(x1), int(y1), int(x2), int(y2)))
            c.thumbnail((256, 256))
            if not good_crop(c):
                continue
            crops[name].append(c)
    return crops


def good_crop(c: Image.Image) -> bool:
    """Bỏ quả dính ô đen (Roboflow 'cutout' augmentation), quả dư sáng/bạc màu, quả mờ nhoè."""
    a = np.asarray(c.convert("RGB"), np.float32)
    h, w, _ = a.shape
    core = a[int(h * 0.15): int(h * 0.85), int(w * 0.15): int(w * 0.85)]  # phần thân quả
    if core.size == 0:
        return False
    # mảng đen tuyền ở BẤT KỲ đâu trong vùng elip của quả (kể cả sát mép)
    yy, xx = np.mgrid[0:h, 0:w]
    inside = ((xx - w / 2) / (w * 0.46)) ** 2 + ((yy - h / 2) / (h * 0.46)) ** 2 <= 1
    blackpx = (a.max(axis=2) <= 4) & inside  # đen tuyệt đối = ô cutout, không phải bóng tối của quả
    if blackpx.mean() > 0.004:
        return False
    gray = core.mean(axis=2)
    if gray.mean() > 200 or (gray > 235).mean() > 0.25:  # dư sáng
        return False
    sat = (core.max(axis=2) - core.min(axis=2)).mean()
    if sat < 25:  # gần như xám, mất màu
        return False
    r, g = core[..., 0], core[..., 1]
    if (r > g * 1.15).mean() < 0.55:  # không phải quả đỏ (táo xanh, cà chua xanh) -> bỏ
        return False
    return True


def add_sticker(c: Image.Image) -> Image.Image:
    """Dán tem nhãn (PLU sticker) lên quả – quả bán ở siêu thị thường có tem, model không được coi tem là vết hỏng."""
    c = c.copy()
    w, h = c.size
    d = ImageDraw.Draw(c)
    sw = w * random.uniform(0.16, 0.26)
    sh = sw * random.uniform(0.75, 1.0)
    cx = w / 2 + random.uniform(-0.2, 0.2) * w
    cy = h / 2 + random.uniform(-0.2, 0.2) * h
    base = random.choice([(245, 242, 232), (250, 250, 250), (240, 230, 200), (235, 240, 245)])
    d.ellipse([cx - sw / 2, cy - sh / 2, cx + sw / 2, cy + sh / 2], fill=base,
              outline=random.choice([(200, 60, 40), (40, 90, 160), (60, 120, 60), (150, 150, 150)]), width=max(1, int(sw / 18)))
    for k in range(random.randint(1, 3)):  # vài dòng chữ nhỏ
        yy = cy - sh / 4 + k * sh / 5
        d.line([cx - sw / 3, yy, cx + sw / 3 * random.uniform(0.3, 1), yy], fill=(90, 70, 60), width=max(1, int(sh / 22)))
    return c


def cutout(crop: Image.Image) -> Image.Image:
    """Mặt nạ elip mềm mép để bỏ nền góc khung (quả cà chua/táo gần tròn)."""
    w, h = crop.size
    m = Image.new("L", (w * 4, h * 4), 0)
    ImageDraw.Draw(m).ellipse([w * 0.14, h * 0.14, w * 3.86, h * 3.86], fill=255)
    m = m.resize((w, h), Image.LANCZOS).filter(ImageFilter.GaussianBlur(max(1, w / 60)))
    # bỏ nền trắng/xám lọt vào vùng viền (ngoài 70% lõi): pixel sáng và ít màu
    a = np.asarray(crop.convert("RGB"), np.int16)
    sat = a.max(axis=2) - a.min(axis=2)
    val = a.max(axis=2)
    yy, xx = np.mgrid[0:h, 0:w]
    ring = ((xx - w / 2) / (w * 0.36)) ** 2 + ((yy - h / 2) / (h * 0.36)) ** 2 > 1
    bg = ring & (((sat < 40) & (val > 170)) | (val < 25))
    alpha = np.asarray(m, np.float32)
    alpha[bg] = 0
    alpha = Image.fromarray(alpha.astype(np.uint8)).filter(ImageFilter.GaussianBlur(1))
    out = crop.convert("RGBA")
    out.putalpha(alpha)
    return out


# ------------------------------------------------------------------ nền
def _noise(h, w, scale, amp):
    small = np.random.rand(max(2, h // scale), max(2, w // scale))
    big = np.array(Image.fromarray((small * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), dtype=np.float32)
    return (big / 255.0 - 0.5) * 2 * amp


def jitter(c, k=18):
    return tuple(int(np.clip(v + random.randint(-k, k), 0, 255)) for v in c)


TRAY_COLORS = {
    "xop_tim": (100, 85, 140), "xop_trang": (228, 228, 222), "xop_den": (45, 45, 48),
    "xop_xanh": (70, 120, 80), "carton": (185, 145, 100), "giay_lot": (215, 205, 185),
    "nhua_do": (170, 50, 45), "nhua_xanh": (40, 90, 160), "tre": (200, 170, 115),
}


def make_background(W, H):
    """Trả về (ảnh nền, vùng xếp quả [x1,y1,x2,y2], kiểu khay, vị trí lõm khay hay không)."""
    kind = random.choice(["thung", "thung", "khay", "ro", "ban"])
    base = np.zeros((H, W, 3), np.float32)
    outer = jitter((120, 115, 110), 40) if kind == "ban" else jitter(TRAY_COLORS["carton"], 20)
    base[:] = outer
    base += _noise(H, W, 40, 18)[..., None]
    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(img)
    if kind == "ban":
        inner = (0, 0, W, H)
        tray_color = jitter((120, 115, 110), 40)
    else:
        m = random.uniform(0.03, 0.10)
        inner = (int(W * m), int(H * m * random.uniform(0.6, 1.4)), int(W * (1 - m)), int(H * (1 - m * random.uniform(0.3, 1.2))))
        tray_name = random.choice(list(TRAY_COLORS)) if kind != "ro" else random.choice(["nhua_do", "nhua_xanh", "tre"])
        tray_color = jitter(TRAY_COLORS[tray_name], 22)
        # thành thùng: mép trong tối hơn
        d.rectangle([inner[0] - 6, inner[1] - 6, inner[2] + 6, inner[3] + 6], fill=jitter(outer, 10))
        tray = np.zeros((inner[3] - inner[1], inner[2] - inner[0], 3), np.float32)
        tray[:] = tray_color
        tray += _noise(tray.shape[0], tray.shape[1], 25, 14)[..., None]
        img.paste(Image.fromarray(np.clip(tray, 0, 255).astype(np.uint8)), inner[:2])
        if kind == "ro":  # lỗ rổ
            step = random.randint(18, 34)
            hole = tuple(max(0, c - 70) for c in tray_color)
            for yy in range(inner[1] + step // 2, inner[3], step):
                for xx in range(inner[0] + step // 2, inner[2], step):
                    d.rectangle([xx, yy, xx + step // 3, yy + step // 3], fill=hole)
    return img, inner, tray_color, kind


# ------------------------------------------------------------------ bố cục
def layout(inner, W, H):
    x1, y1, x2, y2 = inner
    cols = random.randint(4, 7)
    d = (x2 - x1) / cols * random.uniform(0.88, 1.02)
    hexa = random.random() < 0.6
    rows = max(2, int((y2 - y1) / (d * (0.86 if hexa else 0.95))) + random.choice([0, 0, 1]))
    persp = random.uniform(0.0, 0.25)  # hàng trên nhỏ hơn: chụp chéo
    pts = []
    for r in range(rows):
        yy = y1 + d / 2 + r * d * (0.86 if hexa else 0.95)
        off = d / 2 if hexa and r % 2 else 0
        for c in range(cols + 1):
            xx = x1 + d / 2 + c * d + off
            s = 1 - persp * (1 - yy / H)
            jx, jy = random.uniform(-0.08, 0.08) * d, random.uniform(-0.08, 0.08) * d
            size = d * s * random.uniform(0.9, 1.05)
            if xx - size / 2 > x2 + d * 0.3 or yy - size / 2 > H:
                continue
            if random.random() < 0.04:  # chừa ô trống
                continue
            pts.append((xx + jx, yy + jy, size))
    return pts


def compose(crops_by_fruit: dict[str, dict[str, list]], targets: list[str], W: int, H: int):
    img, inner, tray_color, kind = make_background(W, H)
    fruits = list(crops_by_fruit)
    main = random.choice(fruits)
    p_def = random.choice([0, 0, 0.04, 0.08, 0.12, 0.2, 0.35, 0.6])
    light = random.uniform(0.75, 1.2)
    labels = []
    shadow_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow_layer)
    pts = sorted(layout(inner, W, H), key=lambda p: p[1])
    placed = []
    for (x, y, size) in pts:
        fruit = main  # mỗi khay chỉ một loại quả, giống thực tế
        status = "hong" if random.random() < p_def and crops_by_fruit[fruit].get("hong") else "tot"
        pool = crops_by_fruit[fruit].get(status) or crops_by_fruit[fruit]["tot"]
        c = random.choice(pool)
        if random.random() < (0.3 if status == "tot" else 0.1):
            c = add_sticker(c)
        c = cutout(c).rotate(random.uniform(0, 360), resample=Image.BICUBIC, expand=True)
        sc = size / max(c.size)
        c = c.resize((max(8, int(c.width * sc)), max(8, int(c.height * sc))), Image.LANCZOS)
        rgb = ImageEnhance.Brightness(c.convert("RGB")).enhance(light * random.uniform(0.93, 1.07))
        rgb = ImageEnhance.Color(rgb).enhance(random.uniform(0.9, 1.15))
        c = Image.merge("RGBA", (*rgb.split(), c.split()[3]))
        px, py = int(x - c.width / 2), int(y - c.height / 2)
        sh = int(c.width * 0.08)
        sd.ellipse([px + sh, py + sh * 1.5, px + c.width + sh, py + c.height + sh * 1.5], fill=(0, 0, 0, 90))
        placed.append((c, px, py, fruit, status))
    img = Image.alpha_composite(img.convert("RGBA"), shadow_layer.filter(ImageFilter.GaussianBlur(6)))
    for c, px, py, fruit, status in placed:
        img.paste(c, (px, py), c)
        bx1, by1, bx2, by2 = c.split()[3].point(lambda a: 255 if a > 128 else 0).getbbox() or (0, 0, c.width, c.height)
        X1, Y1, X2, Y2 = px + bx1, py + by1, px + bx2, py + by2
        full = (X2 - X1) * (Y2 - Y1)
        cx1, cy1, cx2, cy2 = max(0, X1), max(0, Y1), min(W, X2), min(H, Y2)
        if cx2 <= cx1 or cy2 <= cy1 or (cx2 - cx1) * (cy2 - cy1) < 0.45 * full:
            continue  # quả lọt ra ngoài khung hình quá nửa: không gán nhãn (cũng ít thấy)
        cls = targets.index(f"{fruit}__{status}")
        labels.append(f"{cls} {(cx1 + cx2) / 2 / W:.6f} {(cy1 + cy2) / 2 / H:.6f} {(cx2 - cx1) / W:.6f} {(cy2 - cy1) / H:.6f}")
    img = img.convert("RGB")
    # hậu kỳ giống ảnh điện thoại
    img = ImageEnhance.Contrast(img).enhance(random.uniform(0.85, 1.15))
    if random.random() < 0.3:
        img = img.filter(ImageFilter.GaussianBlur(random.uniform(0.3, 1.2)))
    arr = np.asarray(img, np.float32) + np.random.normal(0, random.uniform(0, 6), (H, W, 3))
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)), labels


_G: dict = {}


def _make_one(i: int) -> None:
    g = _G
    random.seed(g["seed"] * 100003 + i)
    np.random.seed((g["seed"] * 100003 + i) % (2**32))
    targets, out = g["targets"], g["out"]
    W, H = random.choice([(1024, 768), (1280, 960), (1280, 800), (960, 960)])
    img, labels = compose(g["by_fruit"], targets, W, H)
    if g["preview"]:
        d = ImageDraw.Draw(img)
        for l in labels:
            c, cx, cy, w, h = l.split()
            cx, cy, w, h = float(cx) * W, float(cy) * H, float(w) * W, float(h) * H
            col = (34, 197, 94) if targets[int(c)].endswith("__tot") else (239, 68, 68)
            d.rectangle([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], outline=col, width=3)
        (out / "preview").mkdir(parents=True, exist_ok=True)
        img.save(out / "preview" / f"tray_{i:03d}.jpg", quality=88)
        return
    split = "valid" if i < g["n"] * g["val"] else "train"
    (out / split / "images").mkdir(parents=True, exist_ok=True)
    (out / split / "labels").mkdir(parents=True, exist_ok=True)
    img.save(out / split / "images" / f"tray_{i:05d}.jpg", quality=random.randint(70, 95))
    (out / split / "labels" / f"tray_{i:05d}.txt").write_text("\n".join(labels))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--merged", default=str(ROOT / "merged"))
    ap.add_argument("--out", default=str(ROOT / "raw" / "synthetic_tray"))
    ap.add_argument("--config", default=str(ROOT / "datasets.yaml"))
    ap.add_argument("--n", type=int, default=3000)
    ap.add_argument("--val", type=float, default=0.1)
    ap.add_argument("--max-crops", type=int, default=1500)
    ap.add_argument("--preview", type=int, default=0, help="Chỉ sinh N ảnh xem trước có vẽ khung")
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--workers", type=int, default=1, help="Số tiến trình sinh ảnh song song")
    args = ap.parse_args()
    random.seed(args.seed)
    np.random.seed(args.seed)

    targets = yaml.safe_load(open(args.config, encoding="utf-8"))["target_classes"]
    crops = collect_crops(Path(args.merged), args.max_crops)
    by_fruit: dict[str, dict[str, list]] = defaultdict(dict)
    for name, lst in crops.items():
        if name in targets and lst:
            f, s = name.split("__")
            by_fruit[f][s] = lst
    by_fruit = {f: v for f, v in by_fruit.items() if v.get("tot")}
    print("Số quả cắt được:", {f"{f}__{s}": len(l) for f, v in by_fruit.items() for s, l in v.items()})
    if not by_fruit:
        raise SystemExit("Không cắt được quả nào – chạy merge_datasets.py trước")

    out = Path(args.out)
    n = args.preview or args.n
    _G.update(by_fruit=by_fruit, targets=targets, out=out, preview=bool(args.preview), val=args.val, n=n, seed=args.seed)
    if args.workers > 1 and not args.preview:
        import multiprocessing as mp
        with mp.get_context("fork").Pool(args.workers) as pool:
            for k, _ in enumerate(pool.imap_unordered(_make_one, range(n), chunksize=8)):
                if (k + 1) % 250 == 0:
                    print(f"  {k + 1}/{n}", flush=True)
    else:
        for i in range(n):
            _make_one(i)
    if not args.preview:
        (out / "data.yaml").write_text("names:\n" + "".join(f"  - {t}\n" for t in targets), encoding="utf-8")
    print(f"Đã sinh {n} ảnh -> {out}")


if __name__ == "__main__":
    main()
