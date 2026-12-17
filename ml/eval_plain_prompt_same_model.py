"""Control: plain "is this translation correct?" prompt on the SAME model as the Meaning Guard (glm-5.2).

Isolates how much of BhashaKit's false-alarm advantage is the pipeline vs. the model.
Does not touch the frozen sealed results; writes ml/data/eval/meaning_plain_glm_results.json
"""
import json, sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import eval_meaning_sealed as E

MODEL = "glm-5.2"
E.NAIVE_MODEL = MODEL
rows = [json.loads(l) for l in E.DATASET_PATH.read_text(encoding="utf-8").splitlines() if l.strip()]
by = defaultdict(list)
for r in rows:
    by[r["lang"]].append(r)
preds = {}
for lang, rs in by.items():
    preds.update(E._run_naive_baseline(rs, lang))
res = E._score_predictions(rows, lambda r: preds[r["id"]])
res["model"] = MODEL
out = E.ROOT / "ml" / "data" / "eval" / "meaning_plain_glm_results.json"
out.write_text(json.dumps(res, indent=2), encoding="utf-8")
print(json.dumps(res, indent=2))
