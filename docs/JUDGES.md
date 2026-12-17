# Judge walkthrough (3 minutes, nothing to install)

**Pitch:** BhashaKit stops a translation that *reverses the meaning* of a string (for example "Payment failed. Do not pay again." shipped to Hindi users as "Payment successful. Please pay again.") before it reaches production.

Live app: https://bhashakit.vercel.app · API health: https://bhashakit-api.onrender.com/api/health
(The API is on a free tier and may take ~30 s to wake on the first request.)

## 1. See the bug caught (60 s)
Open **/** and click the payment example. The "Reads as" line shows what a Hindi user actually understands, and the guard blocks it.

## 2. Try it on your own strings (60 s)
Open **/translate → Upload a pair**. Upload any `en.json` + `hi.json` (or Android `strings.xml`). Every key gets a verdict, a back-translated "Reads as", and a verified fix. Download the **SARIF 2.1.0**, Markdown or fixed-file export.

## 3. See it block a real pull request (30 s)
- RED, blocked: https://github.com/car-ui/bhashakit-demo-shop/pull/6
- GREEN, passes: https://github.com/car-ui/bhashakit-demo-shop/pull/7

## 4. Check the evidence
| Claim | Where to verify |
|---|---|
| Sealed 300-pair meaning evaluation | README, "Sealed Unseen Meaning Evaluation" |
| Blind native-speaker A/B (Hindi + Telugu) | `ml/data/eval/human_ab.csv`, `docs/RESEARCH.md` |
| Live production checks | `python scripts/smoke_prod.py` |
| Adaption usage (stacks, datasets, AutoScientist runs) | `/model` page and README "How Adaption Is Used" |

## Honest limits
- Human validation has 10 rated blind pairs (`5 wins, 4 ties, 1 loss — 83.3%` non-tie win rate) across Hindi and Telugu in `ml/data/eval/human_ab.csv`; remaining rows (`bn`, `mr`, `ta`, `kn`) are pending.
- Sealed wrong examples (`150` pairs) are built by deterministic English-only perturbations (`ml/build_meaning_sealed.py`); correct pairs (`150`) are untouched real Signal-Android & NewPipe translations.
- On the same `glm-5.2` model, a plain prompt scores `96.0%` vs BhashaKit `94.7%` on the 300-pair set (`ml/eval_plain_prompt_same_model.py`) — BhashaKit's value-add is the plain-English *"Reads as"* read-back, offline deterministic digit/scale/currency/time/placeholder checks, re-verified fixes, and PR line annotations / SARIF 2.1.0.
- Free-tier hosting means a possible cold start (~30 s on first API request after idle).
