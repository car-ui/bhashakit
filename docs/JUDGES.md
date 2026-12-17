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
- Human validation covers Hindi and Telugu only, with a small sample (10 blind pairs: 5 wins, 4 ties, 1 loss for BhashaKit).
- Back-translation judging is a model, not a human; it can be wrong, which is why the confidence score and human-review path exist.
- Free-tier hosting means a possible cold start.
