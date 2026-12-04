# Audit of the two Colab notebooks and how detection works now

## How the notebooks worked before

**`turing_detector_finetune_fr` (Stage 1, detector).** Loads French HC3 (`almanach/hc3_french_ood`), builds
balanced 5–40-word chunks, optionally adds Groq-generated answers, own human answers and public data
(compar:IA, French tweets), fine-tunes `almanach/camemberta-chatgptdetect-noisy`, evaluates before/after,
tunes a threshold for ≤ 5 % false positives, zips `turing-detector-fr/`, and writes three helper files
into the Colab workspace: `detector_fr.py`, `features.py`, `scorer.py`.

**`Inspecteur_Turing` (backend).** Clones `Maramjegham/To_AI_Or_Not_To_Be`, rewrites `llm.py` / `prompts.py`,
adds `engine.py`, `turing.py`, `report.py`, `api.py`, `tests_turing.py` with `%%writefile`, and serves the
FastAPI app through a Cloudflare tunnel. Numbers came from the teammate's `signals.py` (+ `perplexity.py`,
bloom-560m).

**Data flow between them: none.** The backend never imported the fine-tuned detector, `features.py` or
`scorer.py`. The model zip had to be downloaded by hand and nothing loaded it. None of the new backend files
were pushed to GitHub (the repo still only has the original 5 files).

## Problems found

| # | Where | Problem | Fix |
|---|---|---|---|
| 1 | both | The fine-tuned detector was never used by the backend. | `detector_fr.py` + `engine.py` load it from `DETECTOR_PATH`. |
| 2 | detector cells 23→26 | The tuned threshold was written to `turing_config.json`, then the final save cell **overwrote the file without it**; the zip in cell 24 was made before the final save. | `train_detector.py` saves the model once, writes the config **last**, then re-loads it with the backend loader and asserts the thresholds are there. |
| 3 | `detector_fr.py` | Ignored the threshold even when present. | Reads `threshold_ai` / `threshold_human` (and the old `threshold` key); flags a missing threshold in the report. |
| 4 | detector cell 23 | `pick_threshold` silently returned 0.99 when no threshold met the FPR target. | Returns `(threshold, met)`; the result is stored in the config. |
| 5 | detector results | At the tuned threshold 0.99 the false-positive rate was **0.705** on "humans writing like a bot" and **1.0** on native French human answers (HC3 QA). | The detector is one clue with a ±0.4 weight, an explicit doubt band, and limitations in every report. |
| 6 | detector cell 13 | Tweet dataset blocked "Run all" with an interactive `[y/N]` prompt. | `trust_remote_code=True`. |
| 7 | `scorer.py` / `features.py` | Treated slang/darija and emojis as human proof, formal French / tidy punctuation / speed as AI proof, used tab-switch and keystroke tracking that the API never receives (`front_tracker.js` does not exist), and verdicts `IA ≥ 65 %`. | Not shipped. Their useful part (detector probability) lives in `engine.py`. No invasive tracking added. |
| 8 | Inspecteur cell 7 | **Printed the first 4 characters of the Groq key.** | Key is only read into the environment, never printed (`config.load_groq_key`). |
| 9 | original `detective.get_verdict` | Final number = 50 % LLM-invented `ai_percent` + 50 % engine; crash on bad JSON. | Removed; verdict only from `engine.decide()`. |
| 10 | `signals.py` | `"cependant"` counted as an "AI phrase"; "clean punctuation", "long" and speed raised the score. | `signals.py` kept untouched, but the engine only uses its list-formatting flag (+ opt-in perplexity); boilerplate detection uses a stricter regex; punctuation/speed are context only. |
| 11 | `report.py` (old) | Every conversation forced into IA / HUMAIN unless 0.4–0.6; quit after 2+ answers still produced a verdict. | Explicit decision rule with `uncertain`; quit → `not_concluded`, never evidence. |
| 12 | turn logic | Fixed 6 answers; `max_turns` accepted 1–8. | 5–8 enforced (API rejects other values); can stop at 5–7 only when clear and stable. |
| 13 | fallbacks | Fallback intros used *vous* and ended with "Prêt à jouer ?" + a second question. | Tutoiement everywhere, one question; fallback follow-ups reuse a word from the last answer. |
| 14 | API | Sessions never expired; metadata `0` meant both "nothing pasted" and "not measured". | TTL + cap; metadata fields are optional and `null`/absent = not measured. |
| 15 | perplexity | bloom-560m (~1 GB) downloaded on every Colab run; hand-set thresholds. | Off by default (`USE_PERPLEXITY=1` to enable, weight ±0.15). |

## Decision rule (also in `engine.py`)

Each answer gets clues with fixed weights (+ = towards AI-generated, − = towards human-written):

| Clue | Weight | Condition |
|---|---|---|
| detector AI-like | +0.40 | probability ≥ `threshold_ai` |
| detector human-like | −0.40 | probability ≤ `threshold_human` |
| pasted | +0.40 | ≥ 50 % of characters pasted (only if measured) |
| typed | −0.10 | typing measured, nothing pasted |
| chatbot boilerplate | +0.30 | "en tant qu'IA", "il est important de noter"… |
| list formatting | +0.10 | bullet/numbered list |
| perplexity (opt-in) | ±0.15 | teammate's module |
| doubt band, < 5 words, speed, punctuation, missing metadata | 0 | context only |

Answer evidence = clamped sum in [−1, 1]. Conversation: `E` = mean over measured answers.

- **likely_ai**: ≥ 5 answers, ≥ 3 measured, `E ≥ 0.30`, at least max(3, half) answers ≥ 0.30, at most one answer ≤ −0.30.
- **likely_human**: symmetric.
- **uncertain**: everything else (insufficient, weak, or contradictory).
- **confidence**: "modérée" only if `|E| ≥ 0.45`, no answer points the other way, and ≥ 2 kinds of clue
  agree (e.g. detector + behaviour); otherwise "faible". Never "élevée".

Why this is defensible: one clue type alone (e.g. the detector, which over-flags careful French) can at most give a
low-confidence leaning; one or two odd answers cannot flip the result; contradictory conversations
(the "human + AI helper" case) end as `uncertain` instead of a forced label.

## What remains uncertain about accuracy

- No evaluation on real Inspecteur Turing conversations. The weights and the decision rule are hand-set.
- The detector's validation numbers come from HC3-style text; the out-of-domain tests showed many false positives
  on human French. Re-run `train_detector.py` and read `validation` / `test_sets` in `turing_config.json`:
  they now report, per test set, how many human and AI texts land in each band.
- Collect a few hundred real answers at the event (`human_answers.csv`) and some answers written with a chatbot,
  then re-tune thresholds and check how often the game says `likely_ai` to real humans.
