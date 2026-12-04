"""Evidence engine: turns each visitor answer into transparent clues, then combines them conservatively.

This module is the ONLY source of numbers in the game. The LLM never sees or changes them.

Per answer, each clue has a direction (+ = towards "AI-generated", - = towards "human-written"),
a fixed weight, what it measured, and its limitation. The answer's evidence is the clamped sum
of the weights, in [-1, +1]. Clues with weight 0 are context only and never move the verdict.

Clue                       weight  when
-------------------------  ------  ------------------------------------------------------------
detector_ai_like           +0.40   CamemBERTa AI probability >= threshold_ai (from turing_config.json)
detector_human_like        -0.40   probability <= threshold_human
pasted                     +0.40   >= 50 % of the characters were pasted (only if the frontend measured it)
typed                      -0.10   the frontend measured typing and nothing was pasted
ai_boilerplate             +0.30   stock chatbot phrases ("en tant qu'IA", "il est important de noter"...)
ai_formatting              +0.10   bullet/numbered list inside a chat answer
perplexity (opt-in)        +/-0.15 teammate's perplexity.py, only with USE_PERPLEXITY=1
detector_neutral, too_short, fast_answer, clean_punctuation, long_answer, metadata_missing:
                            0      shown for context, never used as evidence

Conversation decision (decide()):
  E   = mean evidence over the answers where at least one real clue was measured
  pos = answers with evidence >= +0.30, neg = answers with evidence <= -0.30
  likely_ai     if >= 5 answers, >= 3 measured, E >= +0.30, pos >= max(3, half), neg <= 1
  likely_human  if >= 5 answers, >= 3 measured, E <= -0.30, neg >= max(3, half), pos <= 1
  uncertain     otherwise (too few answers, weak signals, or contradictory answers)
  confidence is "modérée" only if |E| >= 0.45, no answer points the other way, and at least two
  different kinds of clue agree; otherwise "faible". It is never "élevée": nothing here is calibrated.
"""
import math
import re

import config
import detector_fr

# ---- teammate's engine (signals.py / perplexity.py) is reused untouched for formatting + perplexity ----
if not config.USE_PERPLEXITY:
    import perplexity
    perplexity._load = lambda: None          # skip the 1 GB bloom-560m download unless explicitly enabled
from signals import signals as legacy_signals  # noqa: E402

STRONG = 0.30            # an answer "points" somewhere when |evidence| >= STRONG
DECISION_BALANCE = 0.30  # |E| needed for a verdict
MODERATE = 0.45          # |E| needed for "modérée" confidence
MIN_MEASURED = 3
PASTE_RATIO = 0.5
PASTE_MIN_CHARS = 20

WEIGHTS = {
    "detector_ai_like": 0.40, "detector_human_like": -0.40, "pasted": 0.40, "typed": -0.10,
    "ai_boilerplate": 0.30, "ai_formatting": 0.10, "perplexity_ai_like": 0.15, "perplexity_human_like": -0.15,
}
# clue name -> family, to count how many *different* kinds of evidence agree
FAMILY = {"detector_ai_like": "detector", "detector_human_like": "detector", "pasted": "behaviour",
          "typed": "behaviour", "ai_boilerplate": "style", "ai_formatting": "style",
          "perplexity_ai_like": "perplexity", "perplexity_human_like": "perplexity"}

LIMITS = {
    "detector": ("Le détecteur repère des motifs statistiques fréquents dans les textes générés ; "
                 "il se trompe, surtout sur des réponses très courtes ou un français soigné."),
    "pasted": "Coller un texte ne prouve pas qu'il vient d'une IA (notes, copier-coller de soi-même…).",
    "typed": "Taper au clavier n'empêche pas de recopier une réponse lue ailleurs.",
    "ai_boilerplate": "Un humain peut aussi utiliser ces formules.",
    "ai_formatting": "Certains humains écrivent aussi en listes.",
    "perplexity": "Seuils de perplexité réglés à la main, non validés sur des réponses de chat.",
}

AI_BOILERPLATE = re.compile(
    r"(en tant qu'(ia|intelligence artificielle|assistant)|en tant que mod[eè]le|il est important de noter"
    r"|n'h[ée]sitez pas [àa]|je suis (une|un) (ia|intelligence artificielle|mod[eè]le de langage)"
    r"|as an ai|it'?s important to note|je n'ai pas (de corps|d'exp[ée]rience personnelle))", re.I)


def _clue(name, label, detail, direction=None, limitation=""):
    w = WEIGHTS.get(name, 0.0)
    if direction is None:
        direction = "ai" if w > 0 else "human" if w < 0 else "context"
    return {"name": name, "label": label, "weight": w, "direction": direction, "detail": detail,
            "limitation": limitation}


def _detector_clues(text, words, events, turn):
    if words < config.DETECTOR_MIN_WORDS:
        return {"status": "too_short", "ai_prob": None}, [_clue(
            "too_short", "Réponse trop courte pour le détecteur",
            f"{words} mot(s) : le détecteur a été entraîné sur des réponses de 5 à 40 mots", "context")]
    det = detector_fr.get_detector()
    if det is None:
        return {"status": "unavailable", "ai_prob": None}, [_clue(
            "detector_unavailable", "Détecteur indisponible", "aucun score de détecteur pour cette réponse",
            "context")]
    try:
        p = float(det.ai_probability(text))
        if not 0.0 <= p <= 1.0 or math.isnan(p):
            raise ValueError(f"probability out of range: {p}")
    except Exception as e:
        events.append({"turn": turn, "event": "detector_error", "error": type(e).__name__})
        return {"status": "error", "ai_prob": None}, [_clue(
            "detector_error", "Erreur du détecteur", "le détecteur a échoué sur cette réponse", "context")]
    info = {"status": "ok", "ai_prob": round(p, 3), "threshold_ai": det.threshold_ai,
            "threshold_human": det.threshold_human}
    lim = LIMITS["detector"]
    if p >= det.threshold_ai:
        return info, [_clue("detector_ai_like", "Motifs associés aux textes générés par IA",
                            f"détecteur CamemBERTa : {p:.2f} (seuil IA {det.threshold_ai:.2f})", limitation=lim)]
    if p <= det.threshold_human:
        return info, [_clue("detector_human_like", "Peu de motifs typiques des textes générés",
                            f"détecteur CamemBERTa : {p:.2f} (seuil humain {det.threshold_human:.2f})",
                            limitation=lim)]
    return info, [_clue("detector_neutral", "Détecteur dans la zone de doute",
                        f"détecteur CamemBERTa : {p:.2f}, entre {det.threshold_human:.2f} et {det.threshold_ai:.2f}",
                        "context", lim)]


def assess_answer(text, response_time_ms=None, typed_chars=None, pasted_chars=None, turn=0, events=None):
    """One answer -> {"clues", "evidence", "measured", "detector", "metadata", "summary"}."""
    events = [] if events is None else events
    text = text.strip()
    words = len(text.split())
    clues = []

    # 1. detector (text clue)
    det_info, det_clues = _detector_clues(text, words, events, turn)
    clues += det_clues

    # 2. behaviour metadata, only if the frontend actually measured it (missing != evidence)
    typed, pasted = int(typed_chars or 0), int(pasted_chars or 0)
    paste_measured = (typed + pasted) > 0
    ratio = pasted / (typed + pasted) if paste_measured else None
    if not paste_measured:
        clues.append(_clue("metadata_missing", "Saisie non mesurée",
                           "l'interface n'a pas transmis tapé/collé : rien n'est déduit", "context"))
    elif ratio >= PASTE_RATIO and pasted >= PASTE_MIN_CHARS:
        clues.append(_clue("pasted", "Texte collé", f"{ratio:.0%} des caractères collés",
                           limitation=LIMITS["pasted"]))
    elif pasted == 0:
        clues.append(_clue("typed", "Tapé au clavier", "aucun caractère collé", limitation=LIMITS["typed"]))
    if response_time_ms:
        cps = len(text) / max(response_time_ms / 1000, 0.5)
        if cps > 12:
            clues.append(_clue("fast_answer", "Réponse très rapide",
                               f"{len(text)} caractères en {response_time_ms / 1000:.1f} s "
                               "(contexte seulement : la vitesse ne prouve rien)", "context"))

    # 3. style (weak). The teammate's signals() gives formatting + optional perplexity.
    m = AI_BOILERPLATE.search(text)
    if m:
        clues.append(_clue("ai_boilerplate", "Formule typique de chatbot", f"« {m.group(0)} »",
                           limitation=LIMITS["ai_boilerplate"]))
    legacy = legacy_signals({"content": text, "ms": int(response_time_ms or 0), "pasted": False})
    if legacy.get("lists"):
        clues.append(_clue("ai_formatting", "Mise en forme en liste", "liste à puces ou numérotée",
                           limitation=LIMITS["ai_formatting"]))
    if legacy.get("clean"):
        clues.append(_clue("clean_punctuation", "Ponctuation soignée",
                           "majuscule + point final (contexte seulement : écrire bien n'est pas suspect)",
                           "context"))
    ppl = legacy.get("ppl")
    if ppl and ppl.get("score") is not None:
        if ppl["score"] >= 0.7:
            clues.append(_clue("perplexity_ai_like", "Texte très prévisible", f"perplexité {ppl['ppl']}",
                               limitation=LIMITS["perplexity"]))
        elif ppl["score"] <= 0.2:
            clues.append(_clue("perplexity_human_like", "Texte peu prévisible", f"perplexité {ppl['ppl']}",
                               limitation=LIMITS["perplexity"]))

    evidence = max(-1.0, min(1.0, sum(c["weight"] for c in clues)))
    measured = det_info["status"] == "ok" or paste_measured or any(c["weight"] for c in clues)
    return {
        "words": words,
        "detector": det_info,
        "metadata": {"response_time_ms": response_time_ms or None, "typed_chars": typed if paste_measured else None,
                     "pasted_chars": pasted if paste_measured else None,
                     "pasted_ratio": None if ratio is None else round(ratio, 2)},
        "clues": clues,
        "evidence": round(evidence, 2),
        "measured": measured,
        "summary": summarize(clues, evidence),
    }


def summarize(clues, evidence):
    active = [c for c in clues if c["weight"]]
    if not active:
        return "Aucun indice exploitable sur cette réponse."
    lean = ("penche vers un texte généré" if evidence >= STRONG else
            "penche vers une écriture humaine" if evidence <= -STRONG else "ne penche nettement d'aucun côté")
    return f"{', '.join(c['label'].lower() for c in active)} : cette réponse {lean}."


def _without(assessment, drop):
    clues = [c for c in assessment["clues"] if c["name"] not in drop]
    ev = max(-1.0, min(1.0, sum(c["weight"] for c in clues)))
    return {**assessment, "clues": clues, "evidence": round(ev, 2)}


def decide(assessments, drop=()):
    """Conversation-level decision. drop: clue names to ignore (for "what if" explanations)."""
    if drop:
        assessments = [_without(a, set(drop)) for a in assessments]
    n = len(assessments)
    measured = [a for a in assessments if a["measured"]]
    E = sum(a["evidence"] for a in measured) / len(measured) if measured else 0.0
    pos = sum(a["evidence"] >= STRONG for a in measured)
    neg = sum(a["evidence"] <= -STRONG for a in measured)
    need = max(3, math.ceil(len(measured) / 2))

    def families(direction):
        return {FAMILY[c["name"]] for a in measured for c in a["clues"] if c["direction"] == direction
                and c["name"] in FAMILY}

    if n < config.MIN_TURNS or len(measured) < MIN_MEASURED:
        verdict, reason = "uncertain", "insufficient"
    elif E >= DECISION_BALANCE and pos >= need and neg <= 1:
        verdict, reason = "likely_ai", "consistent_ai_clues"
    elif E <= -DECISION_BALANCE and neg >= need and pos <= 1:
        verdict, reason = "likely_human", "consistent_human_clues"
    elif pos >= 2 and neg >= 2:
        verdict, reason = "uncertain", "contradictory"
    else:
        verdict, reason = "uncertain", "weak"

    confidence = None
    if verdict != "uncertain":
        direction = "ai" if verdict == "likely_ai" else "human"
        opposing = neg if verdict == "likely_ai" else pos
        moderate = abs(E) >= MODERATE and opposing == 0 and len(families(direction)) >= 2
        confidence = "modérée" if moderate else "faible"
    return {"verdict": verdict, "reason": reason, "confidence": confidence, "balance": round(E, 2),
            "answers": n, "measured": len(measured), "ai_leaning_answers": pos, "human_leaning_answers": neg,
            "families_ai": sorted(families("ai")), "families_human": sorted(families("human"))}


def suspicion(assessments):
    """Live meter for the UI, 0..1 (0.5 = no evidence). It is the evidence balance rescaled, NOT a probability."""
    measured = [a for a in assessments if a["measured"]]
    if not measured:
        return 0.5
    E = sum(a["evidence"] for a in measured) / len(measured)
    return round((E + 1) / 2, 2)


def should_stop(assessments, max_turns):
    """5..8 answers: stop at max_turns, or earlier (>= 5) once the decision is clear and the last two answers agree."""
    n = len(assessments)
    if n >= max_turns:
        return True
    if n < config.MIN_TURNS:
        return False
    d = decide(assessments)["verdict"]
    if d == "uncertain":
        return False
    sign = 1 if d == "likely_ai" else -1
    return all(a["evidence"] * sign >= STRONG for a in assessments[-2:])


def qualitative_clues(assessment):
    """Words only (no numbers) for the LLM, so it can tease without misquoting a score."""
    return [c["label"].lower() for c in assessment["clues"] if c["weight"] > 0]
