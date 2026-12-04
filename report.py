"""DOSSIER CONFIDENTIEL — the end-of-game report.

Verdict, confidence and evidence come ONLY from engine.decide(). The LLM may write the closing
punchline, and that punchline is checked (no digits, short) before use.
"""
import re

import config
import detector_fr
import engine
from llm import LLMError, llm_json
from prompts import PUNCHLINES, punchline_prompt

VERDICT_LABELS = {
    "likely_ai": "Probablement généré par IA (soupçon qualifié)",
    "likely_human": "Probablement écrit par un humain (penchant, pas une certitude)",
    "uncertain": "Incertain : indices insuffisants ou contradictoires",
    "not_concluded": "Pas de conclusion : enquête interrompue",
}

UNCERTAIN_REASONS = {
    "insufficient": "Pas assez de réponses exploitables pour conclure.",
    "contradictory": "Certaines réponses penchent vers l'IA, d'autres vers l'humain : les indices se contredisent.",
    "weak": "Les indices sont trop faibles ou trop proches de la zone de doute pour trancher.",
}

GENERAL_LIMITS = [
    "Aucun texte ne permet de prouver qui l'a écrit : ce dossier rassemble des indices, pas des preuves.",
    "Le détecteur a été affiné sur des textes publics (HC3 français, tweets) ; sur des humains écrivant un "
    "français soigné, il s'est souvent trompé lors de nos tests.",
    "Les poids des indices et la règle de décision sont réglés à la main et n'ont pas été calibrés sur de "
    "vraies conversations du jeu.",
    "Argot, fautes, emojis, français soigné ou vitesse de réponse ne sont jamais comptés comme des preuves.",
]


def _quote(text, n=70):
    text = " ".join(text.split())
    return text if len(text) <= n else text[:n].rstrip() + "…"


def _answer_entry(i, text, a):
    return {"answer": i + 1, "quote": _quote(text), "evidence": a["evidence"], "summary": a["summary"],
            "detector_ai_probability": a["detector"].get("ai_prob"), "detector_status": a["detector"]["status"],
            "clues": [{k: c[k] for k in ("name", "label", "direction", "weight", "detail", "limitation")}
                      for c in a["clues"]]}


def _specific_limits(session):
    out, A = [], session.assessments
    statuses = [a["detector"]["status"] for a in A]
    if "unavailable" in statuses:
        why = f" ({detector_fr.LOAD_ERROR})" if detector_fr.LOAD_ERROR else ""
        out.append("Le détecteur n'était pas disponible" + why + " : la conclusion repose sur des indices plus faibles.")
    if "error" in statuses:
        out.append(f"Le détecteur a échoué sur {statuses.count('error')} réponse(s) : cet indice manque pour "
                   "ces réponses et la conclusion repose sur des indices plus faibles.")
    short = statuses.count("too_short")
    if short:
        out.append(f"{short} réponse(s) trop courte(s) pour le détecteur (moins de {config.DETECTOR_MIN_WORDS} mots).")
    if A and all(a["metadata"]["pasted_ratio"] is None for a in A):
        out.append("L'interface n'a pas transmis tapé/collé : ce comportement n'a pas été utilisé.")
    det = detector_fr.get_detector() if "ok" in statuses else None
    if det is not None and getattr(det, "cfg", {}).get("threshold_source") == "default":
        out.append("Seuils du détecteur par défaut (0.5) : le seuil réglé n'a pas été trouvé dans turing_config.json.")
    return out


def _confidence_text(decision):
    v, c = decision["verdict"], decision["confidence"]
    if v == "uncertain":
        return UNCERTAIN_REASONS[decision["reason"]]
    if c == "modérée":
        return ("Confiance modérée : plusieurs types d'indices concordent sur la plupart des réponses, "
                "et aucune réponse ne pointe dans l'autre sens. Ce n'est toujours pas une preuve.")
    return ("Confiance faible : les indices vont dans le même sens, mais ils sont peu nombreux, "
            "d'un seul type, ou contredits par une réponse.")


def _headline(decision):
    v, n, pos, neg = decision["verdict"], decision["answers"], decision["ai_leaning_answers"], decision["human_leaning_answers"]
    if v == "likely_ai":
        return (f"Des motifs associés aux textes générés par IA ont été trouvés dans {pos} réponse(s) sur {n}. "
                "Cela ne veut pas dire que nous savons qu'une IA les a écrites.")
    if v == "likely_human":
        return (f"{neg} réponse(s) sur {n} montrent peu de motifs typiques des textes générés. "
                "Cela ne prouve pas qu'un humain les a écrites seul.")
    return (f"{pos} réponse(s) penchent vers un texte généré, {neg} vers une écriture humaine, "
            f"sur {n} : pas de quoi conclure honnêtement.")


def _punchline(verdict, rng):
    if verdict == "not_concluded":
        return rng.choice(PUNCHLINES[verdict])
    try:
        p = str(llm_json([{"role": "system", "content": punchline_prompt(verdict)},
                          {"role": "user", "content": "Conclus l'affaire."}], temperature=0.9).get("punchline", ""))
        p = " ".join(p.split())
        if p and not re.search(r"\d|%|\bpreuve\b|\bcertain(e|ement)?\b|\bsans aucun doute\b", p, re.I) and len(p) < 250:
            return p
    except LLMError:
        pass
    except Exception:
        pass
    return rng.choice(PUNCHLINES[verdict])


def build_report(session):
    A = session.assessments
    per_answer = [_answer_entry(i, t, a) for i, (t, a) in enumerate(zip(session.answers, A))]
    base = {"title": "DOSSIER CONFIDENTIEL — INSPECTEUR TURING",
            "case_number": session.session_id.replace("session_", "").upper()[:6],
            "status": session.status, "answers_analysed": len(A), "per_answer": per_answer,
            "decision_rule": engine.__doc__.split("Conversation decision (decide()):")[1].strip()}

    if session.status == "quit":
        report = {**base, "verdict": "not_concluded", "verdict_label": VERDICT_LABELS["not_concluded"],
                  "confidence": None,
                  "confidence_text": "Aucune conclusion : le visiteur a arrêté l'enquête. Partir n'est pas un indice.",
                  "headline": "Enquête interrompue avant la fin : pas de verdict.",
                  "evidence_balance": engine.decide(A)["balance"] if A else 0.0,
                  "main_evidence": [], "contradictory_evidence": [], "what_if": None,
                  "limitations": GENERAL_LIMITS[:1], "punchline": _punchline("not_concluded", session.rng)}
        report["text"] = render(report)
        return report

    d = engine.decide(A)
    order = sorted(range(len(A)), key=lambda i: A[i]["evidence"], reverse=True)
    ai_side = [per_answer[i] for i in order if A[i]["evidence"] >= engine.STRONG]
    human_side = [per_answer[i] for i in reversed(order) if A[i]["evidence"] <= -engine.STRONG]
    if d["verdict"] == "likely_ai":
        main, contra = ai_side[:3], human_side[:3]
    elif d["verdict"] == "likely_human":
        main, contra = human_side[:3], ai_side[:3]
    else:
        main, contra = (ai_side[:2] + human_side[:2]), []

    what_if = None
    if any(c["name"] == "pasted" for a in A for c in a["clues"]):
        alt = engine.decide(A, drop={"pasted"})
        if alt["verdict"] != d["verdict"]:
            what_if = f"Sans l'indice « texte collé », la conclusion serait : {VERDICT_LABELS[alt['verdict']].lower()}."

    report = {**base, "verdict": d["verdict"], "verdict_label": VERDICT_LABELS[d["verdict"]],
              "confidence": d["confidence"], "confidence_text": _confidence_text(d), "headline": _headline(d),
              "evidence_balance": d["balance"], "decision": d, "main_evidence": main,
              "contradictory_evidence": contra, "what_if": what_if,
              "limitations": _specific_limits(session) + GENERAL_LIMITS,
              "punchline": _punchline(d["verdict"], session.rng)}
    report["text"] = render(report)
    return report


def _fmt_entry(e):
    active = [c for c in e["clues"] if c["weight"]]
    clues = "; ".join(f"{c['label']} ({c['detail']})" for c in active) or "aucun indice exploitable"
    return f"  • Réponse {e['answer']} « {e['quote']} » — {clues}"


def render(r):
    lines = [f"🗂️  {r['title']}", f"Affaire n° {r['case_number']} — {r['answers_analysed']} réponse(s) analysée(s)", "",
             f"VERDICT : {r['verdict_label']}", r["confidence_text"], "", r["headline"]]
    if r["main_evidence"]:
        lines += ["", "PRINCIPAUX INDICES :"] + [_fmt_entry(e) for e in r["main_evidence"]]
    if r["contradictory_evidence"]:
        lines += ["", "INDICES CONTRAIRES :"] + [_fmt_entry(e) for e in r["contradictory_evidence"]]
    if r.get("what_if"):
        lines += ["", f"ET SI… {r['what_if']}"]
    lines += ["", "LIMITES :"] + [f"  - {x}" for x in r["limitations"]]
    lines += ["", f"« {r['punchline']} »"]
    return "\n".join(lines)
