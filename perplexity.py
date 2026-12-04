# Classic AI-text detection: perplexity (how predictable) + burstiness (how irregular).
# AI text = low perplexity + low burstiness. Humans = higher + more uneven.
# pip install torch transformers   (if missing, this module just returns None)
import math, os, re
from functools import lru_cache

MODEL = os.environ.get("PPL_MODEL", "bigscience/bloom-560m")  # multilingual (FR ok). Lighter EN-only: distilgpt2
PPL_AI, PPL_HUMAN = 20, 80  # tune on your own examples: below PPL_AI = looks AI, above PPL_HUMAN = looks human


@lru_cache(1)
def _load():
    try:
        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer
        tok = AutoTokenizer.from_pretrained(MODEL)
        model = AutoModelForCausalLM.from_pretrained(MODEL).eval()
        return torch, tok, model
    except Exception as e:
        print(f"[perplexity] disabled: {e}")
        return None


def _ppl(text):
    torch, tok, model = _load()
    ids = tok(text, return_tensors="pt").input_ids[:, :512]
    if ids.shape[1] < 4:
        return None
    with torch.no_grad():
        loss = model(ids, labels=ids).loss.item()
    return math.exp(loss)


def ppl_signal(text):
    """-> {"ppl", "burstiness", "score" 0..1 (1 = AI)} or None if too short / model missing."""
    if len(text.split()) < 6 or not _load():
        return None
    ppl = _ppl(text)
    if ppl is None:
        return None
    sents = [s for s in re.split(r"(?<=[.!?])\s+", text) if len(s.split()) >= 3]
    per = [p for p in map(_ppl, sents) if p] if len(sents) >= 2 else []
    burst = (sum((p - ppl) ** 2 for p in per) / len(per)) ** 0.5 / ppl if per else None
    score = min(max((PPL_HUMAN - ppl) / (PPL_HUMAN - PPL_AI), 0), 1)
    if burst is not None and burst < 0.3:  # very uniform sentences -> more AI-like
        score = min(score + 0.15, 1)
    return {"ppl": round(ppl, 1), "burstiness": None if burst is None else round(burst, 2), "score": round(score, 2)}
