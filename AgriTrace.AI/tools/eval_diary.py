"""Đánh giá CHẾ ĐỘ 1 (trích xuất nhật ký) trên bộ câu có nhãn data/diary_eval.jsonl.

    python tools/eval_diary.py            # dùng LLM trong .env (nếu có) VÀ bộ luật, so sánh 2 cách
    python tools/eval_diary.py --rule     # chỉ bộ luật (offline)

Chấm từng trường: đúng nếu sau khi chuẩn hoá (bỏ dấu, chữ thường) hai giá trị trùng nhau hoặc chứa nhau;
null đúng khi cả hai đều null. In độ chính xác từng trường + toàn câu, lưu chi tiết ra CSV.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.diary import extract_diary, extract_rule_based  # noqa: E402
from app.llm import llm  # noqa: E402
from app.text_utils import strip_accents  # noqa: E402

FIELDS = ["hanh_dong", "loai_vat_tu", "lieu_luong", "vi_tri", "thoi_gian"]


def norm(v):
    if v is None:
        return None
    s = re.sub(r"[^a-z0-9/ ]", " ", strip_accents(str(v)).lower())
    return re.sub(r"\s+", " ", s).strip() or None


def match(pred, gold) -> bool:
    p, g = norm(pred), norm(gold)
    if g is None or p is None:
        return p is None and g is None
    return p == g or p in g or g in p


def run(name, fn, data):
    rows, correct = [], {f: 0 for f in FIELDS}
    full, t0 = 0, time.time()
    for ex in data:
        pred = fn(ex["text"])
        ok = {f: match(pred.get(f), ex.get(f)) for f in FIELDS}
        for f in FIELDS:
            correct[f] += ok[f]
        full += all(ok.values())
        rows.append({"cach": name, "text": ex["text"], **{f"{f}_pred": pred.get(f) for f in FIELDS},
                     **{f"{f}_dung": ok[f] for f in FIELDS}})
    n = len(data)
    res = {f: round(correct[f] / n * 100, 1) for f in FIELDS}
    res["dung_ca_cau"] = round(full / n * 100, 1)
    res["giay_moi_cau"] = round((time.time() - t0) / n, 2)
    return res, rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rule", action="store_true")
    ap.add_argument("--data", default=str(ROOT / "data" / "diary_eval.jsonl"))
    args = ap.parse_args()
    data = [json.loads(l) for l in open(args.data, encoding="utf-8") if l.strip()]
    print(f"Số câu: {len(data)}")
    results, all_rows = {}, []
    results["Bộ luật (regex)"], rows = run("rule", extract_rule_based, data)
    all_rows += rows
    if not args.rule and llm.enabled:
        results["LLM"], rows = run("llm", lambda t: extract_diary(t).model_dump(), data)
        all_rows += rows
    elif not args.rule:
        print("(Chưa cấu hình LLM trong .env nên chỉ chấm bộ luật)")
    print(f"\n{'Trường':16s}" + "".join(f"{k:>18s}" for k in results))
    for f in FIELDS + ["dung_ca_cau", "giay_moi_cau"]:
        print(f"{f:16s}" + "".join(f"{results[k][f]:>18}" for k in results))
    out = ROOT / "outputs" / "eval_diary"
    out.mkdir(parents=True, exist_ok=True)
    with open(out / "chi_tiet.csv", "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.DictWriter(fh, fieldnames=list(all_rows[0].keys()))
        w.writeheader()
        w.writerows(all_rows)
    (out / "tong_hop.json").write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nChi tiết: {out / 'chi_tiet.csv'}")


if __name__ == "__main__":
    main()
