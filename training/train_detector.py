"""Stage 1 — fine-tune the French AI-text detector on short chat-style answers (Colab, T4 GPU).

    !python training/train_detector.py                       # full run
    !python training/train_detector.py --no-groq --n-train 4000 --epochs 1   # quick run

Starting point: almanach/camemberta-chatgptdetect-noisy (already trained on French HC3).
Output folder (default models/turing-detector-fr) contains the model, the tokenizer and
turing_config.json with BOTH tuned thresholds, written AFTER the final save so nothing overwrites them:

    {"ai_index": 1, "max_len": 64, "threshold_ai": ..., "threshold_human": ..., "max_fpr": 0.05,
     "max_fnr": 0.10, "validation": {...}, "base_model": "...", "trained_at": "..."}

The backend (detector_fr.py) reads this file. Answers whose probability falls between the two thresholds
are treated as "no clue" by engine.py.

Fixes compared with the original notebook:
- the tuned threshold was written to turing_config.json, then the final save cell overwrote the file
  without it (and the zip was made before the final save): now one save, config written last;
- the backend never read the threshold: detector_fr.py now does;
- a human-side threshold is tuned too, so there is an explicit uncertainty band;
- pick_threshold silently returned 0.99 when no threshold met the FPR target: now it reports it;
- the tweet dataset asked an interactive "run custom code? [y/N]" question: trust_remote_code is set;
- the Groq key is read from env / Colab Secrets and never printed.
"""
import argparse
import datetime
import json
import os
import random
import re
import shutil
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

BASE_MODEL = "almanach/camemberta-chatgptdetect-noisy"
DATASET = "almanach/hc3_french_ood"
SEED = 42
MIN_WORDS, MAX_WORDS = 5, 40

GROQ_QUESTIONS = [
    "Qu'est-ce qu'il y a sur ton bureau en ce moment ?", "Raconte-moi ce que tu as mangé ce midi.",
    "Réponds en exactement 3 mots avec une faute d'orthographe.", "C'est quoi ton pire souvenir à l'école ?",
    "L'ananas sur la pizza, oui ou non ? Pourquoi ?", "Tu préfères coder la nuit ou le matin ?",
    "Pourquoi tu participes à ce hackathon ?", "T'as dormi combien d'heures cette nuit ?",
    "Raconte une blague nulle.", "Quel temps il fait chez toi là ?",
    "Un pigeon te vole ton badge de la Nuit de l'Info. Quel est ton plan ?",
    "Décris la pluie sans utiliser les mots eau, ciel ou nuage.",
]
GROQ_STYLES = {
    "assistant": "Tu es un assistant IA serviable. Réponds en français, en 1 à 3 phrases.",
    "humanlike": ("Tu es un étudiant qui chatte sur son téléphone à 2h du matin. Réponds en français familier, "
                  "très court (5 à 25 mots), parfois sans majuscules, avec 1 ou 2 fautes de frappe, tutoiement. "
                  "Ne dis jamais que tu es une IA."),
}


# ----------------------------------------------------------------- pure helpers (unit-tested)
def n_words(t):
    return len(str(t).split())


def pick_threshold_ai(p, y, max_fpr):
    """Smallest threshold >= 0.5 whose false-positive rate on humans (y == 0) is <= max_fpr.
    -> (threshold, met). If none qualifies, returns the strictest grid value and met=False."""
    import numpy as np
    p, y = np.asarray(p), np.asarray(y)
    humans = max((y == 0).sum(), 1)
    grid = np.round(np.arange(0.50, 0.9951, 0.005), 3)
    for t in grid:
        if ((p >= t) & (y == 0)).sum() / humans <= max_fpr:
            return float(t), True
    return float(grid[-1]), False


def pick_threshold_human(p, y, max_fnr, ceiling):
    """Largest threshold <= ceiling such that at most max_fnr of AI texts (y == 1) score <= it.
    -> (threshold, met). Answers <= this threshold count as a human-side clue."""
    import numpy as np
    p, y = np.asarray(p), np.asarray(y)
    ais = max((y == 1).sum(), 1)
    grid = np.round(np.arange(min(ceiling, 0.5), 0.0049, -0.005), 3)
    for t in grid:
        if ((p <= t) & (y == 1)).sum() / ais <= max_fnr:
            return float(t), True
    return 0.0, False


def band_rates(p, y, t_human, t_ai):
    """Share of texts flagged AI-like / human-like / left in the doubt band, split by true label."""
    import numpy as np
    p, y = np.asarray(p), np.asarray(y)
    out = {}
    for lbl, name in ((0, "human_texts"), (1, "ai_texts")):
        m = y == lbl
        if m.any():
            out[name] = {"n": int(m.sum()), "flagged_ai": round(float((p[m] >= t_ai).mean()), 3),
                         "flagged_human": round(float((p[m] <= t_human).mean()), 3),
                         "doubt_band": round(float(((p[m] > t_human) & (p[m] < t_ai)).mean()), 3)}
    return out


def write_turing_config(out_dir, cfg):
    """Write the backend config LAST, after the model is saved, so nothing can overwrite the thresholds."""
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, "turing_config.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)
    return path


# ----------------------------------------------------------------- data
def load_hc3(load_dataset, pd):
    import numpy as np

    def to_binary(lbl, feats=None):
        if feats is not None and hasattr(feats, "int2str") and isinstance(lbl, (int, np.integer)):
            lbl = feats.int2str(int(lbl))
        return 0 if str(lbl).upper() in ("HUMAN", "0_HUMAN") else 1

    def to_df(split):
        df = split.to_pandas()
        text_col = next(c for c in ("text", "sentence", "answer") if c in df.columns)
        if "label" in df.columns:
            feats = split.features.get("label")
            df["label"] = [to_binary(l, feats) for l in df["label"]]
        elif "is_human" in df.columns:
            df["label"] = (df["is_human"].astype(int) != 1).astype(int)
        else:
            raise ValueError(f"No label column in {list(df.columns)}")
        df = df.rename(columns={text_col: "text"})[["text", "label"]].dropna()
        df["text"] = df["text"].astype(str).str.strip()
        return df[df.text.str.len() > 0].drop_duplicates("text")

    hc3 = load_dataset(DATASET, "hc3_fr_sentence", trust_remote_code=True)
    if {"train", "validation", "test"} <= set(hc3.keys()):
        return to_df(hc3["train"]), to_df(hc3["validation"]), to_df(hc3["test"])
    full = to_df(hc3[list(hc3.keys())[0]]).sample(frac=1, random_state=SEED).reset_index(drop=True)
    parts = {"train": [], "val": [], "test": []}
    for _, g in full.groupby("label"):
        n = len(g); a, b = int(n * 0.90), int(n * 0.95)
        parts["train"].append(g.iloc[:a]); parts["val"].append(g.iloc[a:b]); parts["test"].append(g.iloc[b:])
    return tuple(pd.concat(parts[k]).sample(frac=1, random_state=SEED) for k in ("train", "val", "test"))


def make_short(df, n_total, pd):
    """Keep 5-40 words; also glue pairs of short same-class sentences; rebalance 50/50."""
    df = df.dropna(subset=["text"]).copy()
    df = df[df.text.map(n_words).between(MIN_WORDS, MAX_WORDS)]
    out = []
    for lbl in (0, 1):
        part = df[df.label == lbl].sample(frac=1, random_state=SEED)
        singles = part.iloc[: n_total // 4]
        rest = part.iloc[n_total // 4: n_total // 4 + n_total // 2]
        pairs = [a + " " + b for a, b in zip(rest.text[0::2], rest.text[1::2])]
        pairs = [p for p in pairs if n_words(p) <= MAX_WORDS]
        out.append(pd.DataFrame({"text": list(singles.text) + pairs, "label": lbl}))
    res = pd.concat(out).drop_duplicates("text").sample(frac=1, random_state=SEED)
    m = res.label.value_counts().min()
    return res.groupby("label").head(m).sample(frac=1, random_state=SEED).reset_index(drop=True)


def generate_groq(n_per_style, model, pd):
    """Optional modern AI answers. Key from GROQ_API_KEY env var or Colab Secrets; never printed."""
    import config
    if not config.load_groq_key():
        print("No GROQ_API_KEY found -> skipping Groq generation.")
        return pd.DataFrame(columns=["text", "label"])
    from openai import OpenAI
    client = OpenAI(api_key=os.environ.get("GROQ_API_KEY") or os.environ.get("LLM_API_KEY"),
                    base_url="https://api.groq.com/openai/v1")
    preferred = ["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "openai/gpt-oss-20b",
                 "meta-llama/llama-4-maverick-17b-128e-instruct", "meta-llama/llama-4-scout-17b-16e-instruct",
                 "qwen/qwen3-32b", "llama-3.1-8b-instant"]

    def pick_model(available):
        for m in preferred:
            if m in available:
                return m
        chat = [m for m in sorted(available)
                if not any(k in m.lower() for k in ("whisper", "guard", "tts", "embed", "orpheus", "playai"))]
        return chat[0] if chat else preferred[0]

    try:
        available = {m.id for m in client.models.list().data}
    except Exception as e:
        print(f"Groq: cannot list models ({type(e).__name__}: check the key) -> skipping Groq generation.")
        return pd.DataFrame(columns=["text", "label"])
    if model == "auto" or model not in available:
        if model != "auto":
            print(f"Groq: model '{model}' is not available for this key.")
        model = pick_model(available)
    print("Groq model:", model)
    rows, consecutive_errors = [], 0
    for style, sys_prompt in GROQ_STYLES.items():
        for _ in range(n_per_style):
            q = random.choice(GROQ_QUESTIONS)
            try:
                extra = {"reasoning_effort": "low"} if "gpt-oss" in model else {}   # reasoning models need room
                r = client.chat.completions.create(model=model, temperature=1.0,
                                                   max_tokens=400 if "gpt-oss" in model else 80,
                                                   messages=[{"role": "system", "content": sys_prompt},
                                                             {"role": "user", "content": q}], **extra)
                text = (r.choices[0].message.content or "").strip()
                if text:
                    rows.append({"text": text, "label": 1, "style": style})
                consecutive_errors = 0
            except Exception as e:
                consecutive_errors += 1
                print("Groq error:", type(e).__name__, str(e)[:120])
                if consecutive_errors >= 3:
                    print("3 Groq errors in a row -> stopping Groq generation, training continues without it.")
                    return pd.DataFrame(rows, columns=["text", "label", "style"])
                time.sleep(5)
            time.sleep(2.1)  # free tier: ~30 requests/min
    print(len(rows), "Groq AI answers generated")
    return pd.DataFrame(rows)


def load_public(load_dataset, pd, n_comparia):
    def clean_short(texts):
        return [t for t in (re.sub(r"\s+", " ", str(x)).strip() for x in texts) if MIN_WORDS <= n_words(t) <= MAX_WORDS]

    def first_assistant(conv):
        try:
            conv = json.loads(conv) if isinstance(conv, str) else conv
            for m in conv:
                if str(m.get("role", "")).lower() in ("assistant", "bot", "model"):
                    return m.get("content", "")
        except Exception:
            pass
        return None

    human, ai = [], []
    if n_comparia:
        try:  # gated: accept the terms on HF, then add HF_TOKEN to Colab Secrets
            try:
                from google.colab import userdata
                os.environ.setdefault("HF_TOKEN", userdata.get("HF_TOKEN") or "")
            except Exception:
                pass
            stream = load_dataset("ministere-culture/comparia-conversations", split="train", streaming=True,
                                  token=os.environ.get("HF_TOKEN") or None)
            for i, row in enumerate(stream):
                if i >= n_comparia:
                    break
                if row.get("is_unedited_prompt") is True:
                    continue
                if row.get("opening_msg"):
                    human.append(row["opening_msg"])
                a = first_assistant(row.get("conversation_a"))
                if a:
                    ai.append(" ".join(re.split(r"(?<=[.!?])\s+", a.strip())[:2]))
            print("compar:IA ->", len(human), "human,", len(ai), "AI")
        except Exception as e:
            print("compar:IA skipped:", type(e).__name__)
    try:
        tw = load_dataset("cardiffnlp/tweet_sentiment_multilingual", "french", split="train", trust_remote_code=True)
        human += [re.sub(r"(@\w+|https?://\S+|#)", "", t) for t in tw["text"]]
        print("tweets ->", len(tw))
    except Exception as e:
        print("tweets skipped:", type(e).__name__)
    return pd.concat([pd.DataFrame({"text": clean_short(human), "label": 0}),
                      pd.DataFrame({"text": clean_short(ai), "label": 1})]).drop_duplicates("text")


# ----------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out-dir", default="models/turing-detector-fr")
    ap.add_argument("--n-train", type=int, default=20_000)
    ap.add_argument("--epochs", type=int, default=2)
    ap.add_argument("--lr", type=float, default=2e-5)
    ap.add_argument("--batch", type=int, default=32)
    ap.add_argument("--max-len", type=int, default=64)
    ap.add_argument("--max-fpr", type=float, default=0.05, help="max share of humans flagged AI on validation")
    ap.add_argument("--max-fnr", type=float, default=0.10, help="max share of AI texts flagged human on validation")
    ap.add_argument("--no-groq", action="store_true")
    ap.add_argument("--groq-per-style", type=int, default=150)
    ap.add_argument("--groq-model", default="auto", help="'auto' = first available model on your Groq key")
    ap.add_argument("--comparia", type=int, default=3000, help="rows to stream from compar:IA (0 = skip)")
    ap.add_argument("--human-csv", default="human_answers.csv", help="optional CSV with a `text` column")
    ap.add_argument("--zip", action="store_true", help="also create <out-dir>.zip for download")
    args = ap.parse_args()

    import numpy as np
    import pandas as pd
    import torch
    from datasets import Dataset, DatasetDict, load_dataset
    from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score, roc_auc_score
    from transformers import (AutoModelForSequenceClassification, AutoTokenizer, DataCollatorWithPadding, Trainer,
                              TrainingArguments)

    random.seed(SEED); np.random.seed(SEED); torch.manual_seed(SEED)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    print("Device:", device)

    # 1. data
    df_train, df_val, df_test = load_hc3(load_dataset, pd)
    train_df, val_df, test_df = make_short(df_train, args.n_train, pd), make_short(df_val, 2000, pd), make_short(df_test, 2000, pd)
    groq_df = pd.DataFrame(columns=["text", "label"]) if args.no_groq else generate_groq(args.groq_per_style, args.groq_model, pd)
    human_df = pd.DataFrame(columns=["text", "label"])
    if os.path.exists(args.human_csv):
        human_df = pd.read_csv(args.human_csv)[["text"]].dropna().assign(label=0)
    public_df = load_public(load_dataset, pd, args.comparia)

    def split80(df):
        df = df.sample(frac=1, random_state=SEED); k = int(len(df) * 0.8)
        return df.iloc[:k], df.iloc[k:]

    own = pd.concat([d[["text", "label"]] for d in (groq_df, human_df) if len(d)] or [pd.DataFrame(columns=["text", "label"])])
    own_train, own_test = split80(own) if len(own) else (own, own)
    pub_train, pub_test = split80(public_df) if len(public_df) else (public_df, public_df)
    final_train = pd.concat([train_df, pub_train] + [own_train] * 3).sample(frac=1, random_state=SEED)
    final_train["label"] = final_train["label"].astype(int)
    m = final_train.label.value_counts().min()
    final_train = final_train.groupby("label").head(m).sample(frac=1, random_state=SEED)
    print("train:", len(final_train), final_train.label.value_counts().to_dict())

    # 2. model
    tok = AutoTokenizer.from_pretrained(BASE_MODEL)
    model = AutoModelForSequenceClassification.from_pretrained(BASE_MODEL).to(device)
    names = {i: str(n).lower() for i, n in model.config.id2label.items()}
    ai_idx = [i for i, n in names.items() if any(k in n for k in ("chat", "gpt", "ai", "machine", "generated"))]
    AI_INDEX = ai_idx[0] if ai_idx else 1
    print("id2label:", model.config.id2label, "-> AI_INDEX =", AI_INDEX)

    @torch.no_grad()
    def predict_proba(texts, mdl, bs=64):
        mdl.eval(); out = []
        for i in range(0, len(texts), bs):
            enc = tok(list(texts[i:i + bs]), truncation=True, max_length=args.max_len, padding=True,
                      return_tensors="pt").to(device)
            out.extend(torch.softmax(mdl(**enc).logits.float(), -1)[:, AI_INDEX].cpu().numpy().tolist())
        return np.array(out)

    def short(t):
        return " ".join(str(t).split()[:MAX_WORDS])

    native = load_dataset(DATASET, "hc3_fr_chatgpt_qa", trust_remote_code=True)["test"].to_pandas()
    bing = load_dataset(DATASET, "qa_fr_binglikehuman", trust_remote_code=True)["test"].to_pandas()
    TESTS = {"HC3-FR short (test)": test_df,
             "Native FR ChatGPT vs human": pd.concat([pd.DataFrame({"text": native.chatgpt_answer.map(short), "label": 1}),
                                                      pd.DataFrame({"text": native.answer.dropna().map(short), "label": 0})]),
             "Humans writing like a bot (FP test)": pd.DataFrame({"text": bing.answer.dropna().map(short), "label": 0})}
    if len(own_test):
        TESTS["Own data (Groq + event humans)"] = own_test
    if len(pub_test):
        TESTS["Public (compar:IA + tweets)"] = pub_test

    def evaluate(mdl, tag, t_human=0.5, t_ai=0.5):
        rows = []
        for name, df in TESTS.items():
            y = df.label.astype(int).values
            p = predict_proba(df.text.tolist(), mdl)
            yhat = (p >= t_ai).astype(int)
            rows.append({"model": tag, "test set": name, "n": len(df), "accuracy": accuracy_score(y, yhat),
                         "AI caught (recall)": (yhat[y == 1] == 1).mean() if (y == 1).any() else np.nan,
                         "false-positive rate": ((yhat == 1) & (y == 0)).sum() / max((y == 0).sum(), 1),
                         "AUC": roc_auc_score(y, p) if len(set(y)) == 2 else np.nan,
                         "bands": band_rates(p, y, t_human, t_ai)})
        return pd.DataFrame(rows)

    before = evaluate(model, "before (t=0.5)")

    # 3. fine-tune (labels aligned with the pretrained head)
    HUMAN_INDEX = 1 - AI_INDEX

    def to_hf(df):
        d = Dataset.from_pandas(pd.DataFrame({"text": df.text.astype(str).values,
                                              "labels": [AI_INDEX if int(y) == 1 else HUMAN_INDEX for y in df.label]}))
        return d.map(lambda b: tok(b["text"], truncation=True, max_length=args.max_len), batched=True,
                     remove_columns=["text"])

    def metrics(eval_pred):
        logits, labels = eval_pred
        pred = logits.argmax(-1)
        y, yh = (labels == AI_INDEX).astype(int), (pred == AI_INDEX).astype(int)
        return {"accuracy": accuracy_score(y, yh), "f1": f1_score(y, yh),
                "precision": precision_score(y, yh, zero_division=0), "recall": recall_score(y, yh)}

    ckpt_dir = args.out_dir + "-checkpoints"
    trainer = Trainer(
        model=model,
        args=TrainingArguments(output_dir=ckpt_dir, num_train_epochs=args.epochs, learning_rate=args.lr,
                               per_device_train_batch_size=args.batch, per_device_eval_batch_size=64,
                               weight_decay=0.01, eval_strategy="epoch", save_strategy="epoch",
                               load_best_model_at_end=True, metric_for_best_model="f1", save_total_limit=1,
                               fp16=torch.cuda.is_available(), logging_steps=50, report_to="none", seed=SEED),
        train_dataset=to_hf(final_train), eval_dataset=to_hf(val_df), processing_class=tok,
        data_collator=DataCollatorWithPadding(tok), compute_metrics=metrics)
    trainer.train()

    # 4. thresholds on validation (fine-tuned model)
    y_val = val_df.label.astype(int).values
    p_val = predict_proba(val_df.text.tolist(), trainer.model)
    t_ai, met_ai = pick_threshold_ai(p_val, y_val, args.max_fpr)
    t_human, met_h = pick_threshold_human(p_val, y_val, args.max_fnr, ceiling=t_ai)
    print(f"Validation AUC: {roc_auc_score(y_val, p_val):.3f}")
    print(f"threshold_ai = {t_ai} (FPR <= {args.max_fpr:.0%} met: {met_ai}) | "
          f"threshold_human = {t_human} (FNR <= {args.max_fnr:.0%} met: {met_h})")
    if not met_ai:
        print("⚠️  No threshold reached the FPR target: the detector will over-flag humans. Treat it as a weak clue.")
    after = evaluate(trainer.model, f"after (t_h={t_human}, t_ai={t_ai})", t_human, t_ai)
    table = pd.concat([before, after])
    print(table.drop(columns=["bands"]).round(3).to_string())

    # 5. save ONCE: model + tokenizer, then results, then the config LAST
    if os.path.isdir(args.out_dir):
        shutil.rmtree(args.out_dir)
    trainer.save_model(args.out_dir)
    tok.save_pretrained(args.out_dir)
    table.to_csv(os.path.join(args.out_dir, "before_after.csv"), index=False)
    cfg_path = write_turing_config(args.out_dir, {
        "ai_index": int(AI_INDEX), "max_len": args.max_len,
        "threshold_ai": t_ai, "threshold_human": t_human, "max_fpr": args.max_fpr, "max_fnr": args.max_fnr,
        "validation": {"auc": round(float(roc_auc_score(y_val, p_val)), 4), "fpr_target_met": met_ai,
                       "fnr_target_met": met_h, "bands": band_rates(p_val, y_val, t_human, t_ai)},
        "test_sets": {r["test set"]: r["bands"] for _, r in after.iterrows()},
        "base_model": BASE_MODEL, "min_words": MIN_WORDS, "max_words": MAX_WORDS,
        "trained_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")})
    print("Saved model + config:", cfg_path)
    shutil.rmtree(ckpt_dir, ignore_errors=True)

    # 6. check that the backend loads it with the tuned thresholds
    from detector_fr import load_turing_config
    cfg = load_turing_config(args.out_dir)
    assert cfg["threshold_source"] == "config" and cfg["threshold_ai"] == t_ai and cfg["threshold_human"] == t_human
    print("✅ turing_config.json round-trip OK")

    if args.zip:
        shutil.make_archive(args.out_dir, "zip", os.path.dirname(args.out_dir) or ".", os.path.basename(args.out_dir))
        print("Zip:", args.out_dir + ".zip")


if __name__ == "__main__":
    main()
