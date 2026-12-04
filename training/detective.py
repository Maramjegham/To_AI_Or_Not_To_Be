"""Play Inspecteur Turing in a terminal or a Colab cell:   python detective.py

Start an answer with /p to simulate a paste. Type "quit" to leave.

The original get_verdict() (which averaged an LLM-invented percentage into the score) was removed:
verdicts now come only from engine.py via report.py.
"""
import time

import config
import turing


def play(max_turns=None):
    config.load_groq_key()
    s, out = turing.start_session(max_turns=max_turns)
    print(f"[{out['gif_state']}] 🕵️ ", out["reply"])
    print("   ℹ️ ", out["notice"])
    while not out["finished"]:
        t0 = time.time()
        text = input("> ")
        ms = int((time.time() - t0) * 1000)
        pasted = text.startswith("/p ")
        text = text[3:] if pasted else text
        out = turing.handle_message(s, text, ms, 0 if pasted else len(text), len(text) if pasted else 0)
        print(f"   [tour {out['turn']} · {out['gif_state']}]\n🕵️ ", out["reply"])
    print("\n" + out["report"]["text"])
    return s


if __name__ == "__main__":
    play()
