"""Summarize ml/scripts/field_eval.py output. Usage: python -I ml/scripts/field_summary.py results.json"""
import json, sys, collections
import numpy as np

R = json.load(open(sys.argv[1], encoding="utf-8"))
CONF, POSS = 0.8, 0.5


def state(top):
    cid, kind, p = top
    if p < POSS: return "unsure"
    if kind == "healthy": return "healthy"
    return "confident" if p >= CONF else "possible"


def pct(a, b): return f"{100 * a / b:5.1f}%" if b else "  n/a"


print(f"Model {R['model']}  temperature {R['temperature']}  CPU latency median {np.median(R['latency_ms']):.0f} ms\n")

taught_rows, untaught_rows, other_rows = [], [], []
for g, rows in R["groups"].items():
    for r in rows:
        if "error" in r: continue
        r["group"] = g
        if r["label"] in ("cotton_untaught",): untaught_rows.append(r)
        elif r["label"] == "other_plant": other_rows.append(r)
        elif "withCrop" in r: taught_rows.append(r)

print("=== A. Diseases the model WAS taught (farmer picks the correct crop) ===")
print(f"{'group / label':48} {'n':>4} {'rejected':>9} {'correct':>8} {'conf+right':>11} {'CONF+WRONG':>11} {'unsure':>7}  any-crop acc")
by = collections.defaultdict(list)
for r in taught_rows: by[(r["group"], r["label"])].append(r)
tot = collections.Counter()
for (g, lab), rows in sorted(by.items()):
    n = len(rows); rej = sum(1 for r in rows if r["photoCheck"])
    acc = [r for r in rows if not r["photoCheck"]]
    right = sum(1 for r in acc if r["withCrop"][0][0] == lab)
    cr = sum(1 for r in acc if r["withCrop"][0][0] == lab and state(r["withCrop"][0]) in ("confident", "healthy") and r["withCrop"][0][2] >= CONF)
    cw = sum(1 for r in acc if r["withCrop"][0][0] != lab and r["withCrop"][0][2] >= CONF)
    un = sum(1 for r in acc if state(r["withCrop"][0]) == "unsure")
    anyc = sum(1 for r in acc if r["all"][0][0] == lab)
    if g != "corn_trainsource":
        tot.update(n=n, rej=rej, acc=len(acc), right=right, cr=cr, cw=cw, un=un, anyc=anyc)
    print(f"{g + ' / ' + lab:48} {n:4} {pct(rej, n):>9} {pct(right, len(acc)):>8} {pct(cr, len(acc)):>11} {pct(cw, len(acc)):>11} {pct(un, len(acc)):>7}  {pct(anyc, len(acc))}")
t = tot
print(f"{'ALL FRESH PHOTOS (excl. training source)':48} {t['n']:4} {pct(t['rej'], t['n']):>9} {pct(t['right'], t['acc']):>8} {pct(t['cr'], t['acc']):>11} {pct(t['cw'], t['acc']):>11} {pct(t['un'], t['acc']):>7}  {pct(t['anyc'], t['acc'])}")

print("\nMost common mistakes (true -> predicted, crop chosen):")
mist = collections.Counter((r["label"], r["withCrop"][0][0]) for r in taught_rows if not r["photoCheck"] and r["withCrop"][0][0] != r["label"] and r["group"] != "corn_trainsource")
for (a, b), c in mist.most_common(8): print(f"   {a:26} -> {b:26} {c}")

print("\nCalibration on fresh taught photos (crop chosen): when the app says X% sure, how often is it right?")
bins = [(0.5, 0.8), (0.8, 0.9), (0.9, 0.95), (0.95, 0.99), (0.99, 1.01)]
ece_n = 0; ece = 0.0
for lo, hi in bins:
    sel = [r for r in taught_rows if r["group"] != "corn_trainsource" and not r["photoCheck"] and lo <= r["withCrop"][0][2] < hi]
    if not sel: continue
    acc = np.mean([r["withCrop"][0][0] == r["label"] for r in sel]); conf = np.mean([r["withCrop"][0][2] for r in sel])
    ece += len(sel) * abs(acc - conf); ece_n += len(sel)
    print(f"   says {lo*100:3.0f}-{min(hi,1)*100:3.0f}% : n={len(sel):4}  average claimed {conf*100:5.1f}%  actually right {acc*100:5.1f}%")
low = [r for r in taught_rows if r["group"] != "corn_trainsource" and not r["photoCheck"] and r["withCrop"][0][2] < 0.5]
if low: print(f"   says  <50%  : n={len(low):4}  (shown as 'We are not sure')  actually right {np.mean([r['withCrop'][0][0]==r['label'] for r in low])*100:5.1f}%")
if ece_n: print(f"   expected calibration error ~ {100*ece/ece_n:.1f} points (0 = perfect)")

print("\n=== B. Problems the model was NOT taught (should say 'not sure' or reject) ===")
for name, rows, crop in (("Cotton problems not in the model (jassids, herbicide, Alternaria, ...)", untaught_rows, "withCrop"), ("Other plants (tomato, apple, potato, grape...) with crop=Corn", other_rows, "all")):
    n = len(rows)
    if not n: continue
    rej = sum(1 for r in rows if r["photoCheck"])
    acc = [r for r in rows if not r["photoCheck"]]
    def top(r):
        if crop == "withCrop": return r["withCrop"][0]
        return r["all"][0]
    conf = sum(1 for r in acc if top(r)[2] >= CONF)
    un = sum(1 for r in acc if top(r)[2] < POSS)
    print(f"{name}\n   n={n}  rejected by photo check {pct(rej, n)}  -> of the rest: shown as a CONFIDENT diagnosis {pct(conf, len(acc))}, 'not sure' {pct(un, len(acc))}")
    tops = collections.Counter(top(r)[0] for r in acc if top(r)[2] >= CONF)
    print("   confident answers given:", dict(tops.most_common(6)))
# other plants with corn crop chosen explicitly
oc = [r for r in other_rows if not r["photoCheck"]]
if oc:
    print("   (other plants never get a 'withCrop' run in the file; the 'all' run above uses all 13 classes)")

print("\n=== C. Synthetic images ===")
for s in R["synthetic"]:
    t = s["all"][0]
    print(f"   {s['name']:24} photo check: {str(s['photoCheck']):9}  model alone would say {t[0]} {t[2]*100:4.0f}%  (with Corn: {s['maize'][0][0]} {s['maize'][0][2]*100:3.0f}%)")

print("\n=== D. Robustness (same photo, changed; crop chosen) ===")
for k, v in R["robustness"].items():
    print(f"   {k:16} still correct {v['still_correct']}/{v['n']}  average confidence drop {100*(v['mean_conf_drop'] or 0):5.1f} points")
