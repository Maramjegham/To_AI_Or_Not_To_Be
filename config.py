"""Central settings for Inspecteur Turing. Everything is read from environment variables.

Secrets: the Groq key is read from the GROQ_API_KEY (or LLM_API_KEY) environment variable, or from
Colab Secrets via load_groq_key(). It is never printed, logged or written to disk by this project.
"""
import os


def _int(name, default):
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return default


def _float(name, default):
    try:
        return float(os.environ.get(name, default))
    except ValueError:
        return default


def _bool(name, default):
    return os.environ.get(name, "1" if default else "0").strip().lower() in ("1", "true", "yes", "on")


# ---- interrogation length (challenge rule: 5 to 8 visitor answers) ----
MIN_TURNS = 5
MAX_TURNS = 8
DEFAULT_MAX_TURNS = min(max(_int("TURING_MAX_TURNS", 8), MIN_TURNS), MAX_TURNS)

# ---- detector (fine-tuned CamemBERTa from training/train_detector.py) ----
DETECTOR_PATH = os.environ.get("DETECTOR_PATH", "models/turing-detector-fr")
USE_DETECTOR = _bool("USE_DETECTOR", True)
DETECTOR_HF_REPO = os.environ.get("DETECTOR_HF_REPO", "")   # e.g. "user/turing-detector-fr" (downloaded if folder missing)
DETECTOR_MIN_WORDS = _int("DETECTOR_MIN_WORDS", 5)   # the detector was fine-tuned on 5-40 word answers

# ---- optional perplexity clue from the teammate's perplexity.py (bloom-560m, ~1 GB download) ----
USE_PERPLEXITY = _bool("USE_PERPLEXITY", False)

# ---- sessions ----
SESSION_TTL_SECONDS = _int("SESSION_TTL_SECONDS", 2 * 3600)
MAX_SESSIONS = _int("MAX_SESSIONS", 2000)


def load_groq_key():
    """Put the Groq key in os.environ["GROQ_API_KEY"] from Colab Secrets if it is not already set.
    Returns True if a key is available. Never prints or returns the key itself."""
    if os.environ.get("GROQ_API_KEY") or os.environ.get("LLM_API_KEY"):
        return True
    try:
        from google.colab import userdata  # only exists in Colab
        key = userdata.get("GROQ_API_KEY")
    except Exception:
        key = None
    if key:
        os.environ["GROQ_API_KEY"] = key
        return True
    return False
