# "AI-ness" clues for one answer -> score 0..1 + human-readable reasons
# answer = {"content": str, "ms": time to answer, "pasted": bool}
import re
from perplexity import ppl_signal

AI_PHRASES = re.compile(r"(en tant qu'ia|en tant que modèle|il est important de noter|cependant|en résumé|en conclusion|n'hésitez pas|as an ai|it's important to note|overall|delve)", re.I)


def signals(answer):
    t, ms = answer["content"], answer.get("ms", 0)
    cps = len(t) / max(ms / 1000, 0.5)
    s = {
        "pasted": int(bool(answer.get("pasted"))),
        "too_fast": int(bool(ms) and cps > 12),  # humans rarely type >12 chars/s
        "long": int(len(t) > 250),
        "clean": int(bool(re.match(r"[A-ZÀ-Ý]", t)) and t.strip()[-1:] in ".!?" and len(t) > 40),
        "ai_words": int(bool(AI_PHRASES.search(t))),
        "lists": int(bool(re.search(r"\n\s*([-*•]|\d+\.)\s", t))),
    }
    heur = min((s["pasted"] * 3 + s["too_fast"] * 2 + s["long"] + s["clean"] + s["ai_words"] * 2 + s["lists"]) / 10, 1)
    p = ppl_signal(t)
    s["ppl"] = p
    s["score"] = round(heur if p is None else 0.5 * heur + 0.5 * p["score"], 2)

    reasons = {"pasted": "réponse collée", "too_fast": "tapée trop vite", "long": "réponse très longue",
               "clean": "ponctuation trop parfaite", "ai_words": "tournures typiques d'IA", "lists": "liste à puces"}
    s["reasons"] = [r for k, r in reasons.items() if s[k]]
    if p and p["score"] > 0.6:
        s["reasons"].append(f"texte très prévisible (perplexité {p['ppl']})")
    return s
