# Frontend contract — Inspecteur Turing API v2

Base URL: the `https://….trycloudflare.com` link printed by notebook 2 (or `http://localhost:8000`).
The same link serves the web page in `frontend/` at `/` and the API, so a page placed in `frontend/` can call
`/start`, `/message`, `/quit` with relative paths. A separate site can pass the link as `?api=…`.
All bodies are JSON. CORS is open.

## Endpoints

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/start` | `{}` or `{"max_turns": 5..8}` | intro + first question (+ `notice`) |
| POST | `/message` | see below | reaction + next question, or the verdict + `report` |
| POST | `/quit` | `{"session_id": "..."}` | goodbye line + `report` (no verdict) |
| GET | `/health` | — | `{ok, sessions, llm_key_configured, detector_loaded, detector_error, gif_states}` |

`/message` body:

```json
{
  "session_id": "session_ab12cd34ef",
  "text": "la réponse du visiteur",
  "response_time_ms": 8200,     // optional: time since the question was displayed
  "typed_chars": 52,            // optional: characters typed (keyboard)
  "pasted_chars": 0             // optional: characters inserted by paste (onPaste)
}
```

The three metadata fields are optional. **If the interface cannot measure them, omit them or send `null`**:
missing metadata is never treated as evidence. Do not send `0, 0` as a placeholder for "unknown"
(`0/0` is read as "not measured" too, so it is safe, but omitting is clearer).
Nothing else (keystrokes, tab switches, mouse…) is used or should be collected.

**Disclosure:** `/start` returns a `notice` string. Show it to the visitor (small text under the chat is fine),
because the game uses the response time and paste information when you send them.

Text typed by the visitor as `quit`, `/quit`, `stop`, `je quitte`, `au revoir`… is handled like `/quit`.
An empty `text` is not counted: the same question stays open (`gif_state: "thinking"`).

## Response (every endpoint except `/health`)

```json
{
  "session_id": "session_ab12cd34ef",
  "reply": "reaction + question, ready to display",
  "reaction": "Hum, un éléphant derrière le rideau…",
  "question": "Et le rideau, il est de quelle couleur ?",
  "gif_state": "have_idea",
  "phase": "question",
  "suspicion": 0.42,
  "turn": 3,
  "min_turns": 5,
  "max_turns": 8,
  "finished": false,
  "status": "active",
  "report": { ... }             // only when finished == true
}
```

- `reply` = `reaction` + `question` (use either the full `reply` or the two parts in separate bubbles).
- `phase`: `intro` | `question` | `verdict` | `quit` | `closed` (message sent after the end).
- `status`: `active` | `finished` | `quit`.
- `turn`: number of answers counted so far. The game ends automatically between `min_turns` (5) and
  `max_turns` (default 8): it can stop at 5–7 when the clues are clear and stable, otherwise it goes to `max_turns`.
- `suspicion`: 0..1, 0.5 = no evidence yet. It is the **evidence balance rescaled**, not a probability.
  If you show it, label it as a "flair-o-mètre", never as "% IA".

## GIF states (`gif_state`)

Stable set, map each value to one of your existing GIF assets:

| `gif_state` | Meaning | When the backend sends it |
|---|---|---|
| `searching` | the detective is looking for clues | intro; ordinary turns with a neutral/curious mood |
| `thinking` | considering an answer | suspicious or puzzled mood, "doubt" reaction; empty answer |
| `have_idea` | a new lead or follow-up question | reaction links to an earlier answer, or the question asks to develop/connect a previous answer |
| `laughing` | a light joke | amused mood, funny answer, or a prompt-injection attempt laughed off |
| `verdict_ai` | conclusion leans towards AI-generated | final message, `report.verdict == "likely_ai"` |
| `verdict_human` | conclusion leans towards human-written | final message, `report.verdict == "likely_human"` |
| `uncertain` | evidence mixed or insufficient | final message, `report.verdict == "uncertain"` |
| `quit` | visitor ends early | `/quit` or quit word |

Example mapping (filenames are yours, these are placeholders):

```js
const GIFS = { searching: ASSET_A, thinking: ASSET_B, have_idea: ASSET_C, laughing: ASSET_D,
               verdict_ai: ASSET_E, verdict_human: ASSET_F, uncertain: ASSET_G, quit: ASSET_H };
img.src = GIFS[res.gif_state] ?? GIFS.searching;   // safe default
```

## `report` (when `finished`)

| Field | Type | Notes |
|---|---|---|
| `verdict` | `likely_ai` \| `likely_human` \| `uncertain` \| `not_concluded` | `not_concluded` only after a quit |
| `verdict_label` | string (FR) | ready to display |
| `confidence` | `"faible"` \| `"modérée"` \| `null` | never "élevée": nothing is calibrated |
| `confidence_text` | string (FR) | plain-language explanation |
| `headline` | string (FR) | separates "patterns associated with AI text" from "we know who wrote it" |
| `main_evidence[]` / `contradictory_evidence[]` | answer entries | see below |
| `per_answer[]` | answer entries | every answer, in order |
| `what_if` | string \| null | e.g. how the verdict changes without the "pasted" clue |
| `limitations[]` | strings (FR) | always present |
| `punchline` | string (FR) | detective's closing line |
| `text` | string | the whole dossier, ready to print in a `<pre>` |
| `evidence_balance`, `decision`, `decision_rule` | numbers / text | for the curious jury |

Answer entry: `{answer, quote, evidence (-1..1), summary, detector_ai_probability (or null), detector_status, clues[]}`
with each clue `{name, label, direction ("ai"|"human"|"context"), weight, detail, limitation}`.

## Minimal JS

```js
const API = "https://xxxx.trycloudflare.com";
const post = (p, b) => fetch(`${API}${p}`, {method: "POST", headers: {"Content-Type": "application/json"},
                                            body: JSON.stringify(b)}).then(r => r.json());
let r = await post("/start", {});                    // show r.reply, r.notice, GIFS[r.gif_state]
let shownAt = Date.now(), typed = 0, pasted = 0;     // typed += 1 on key input, pasted += e.clipboardData length on paste
r = await post("/message", {session_id: r.session_id, text, response_time_ms: Date.now() - shownAt,
                            typed_chars: typed, pasted_chars: pasted});
if (r.finished) showDossier(r.report);               // r.report.text or the structured fields
r = await post("/quit", {session_id});               // quit button
```
