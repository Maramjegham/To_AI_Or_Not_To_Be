"""French AI-text detector (CamemBERTa fine-tuned by training/train_detector.py).

The model folder must contain the Hugging Face files plus `turing_config.json`:
    {"ai_index": 1, "max_len": 64, "threshold_ai": 0.99, "threshold_human": 0.5, ...}

The detector returns ONE number per answer: the probability the classifier gives to its "AI" class.
It is an imperfect clue, never a verdict. engine.py decides how much it counts.

If the model is missing or crashes, get_detector() returns None and the game keeps going without it.
"""
import json
import os

import config

DEFAULT_THRESHOLD_AI = 0.5
DEFAULT_THRESHOLD_HUMAN = 0.5


class DetectorError(Exception):
    pass


def load_turing_config(path):
    """Read turing_config.json and normalise threshold names (old files only had "threshold" or nothing)."""
    cfg_path = os.path.join(path, "turing_config.json")
    if not os.path.exists(cfg_path):
        raise DetectorError(f"missing {cfg_path}")
    with open(cfg_path, encoding="utf-8") as f:
        cfg = json.load(f)
    if "ai_index" not in cfg or "max_len" not in cfg:
        raise DetectorError("turing_config.json needs ai_index and max_len")
    t_ai = cfg.get("threshold_ai", cfg.get("threshold"))
    cfg["threshold_source"] = "config" if t_ai is not None else "default"
    cfg["threshold_ai"] = float(t_ai if t_ai is not None else DEFAULT_THRESHOLD_AI)
    cfg["threshold_human"] = float(cfg.get("threshold_human", min(DEFAULT_THRESHOLD_HUMAN, cfg["threshold_ai"])))
    if cfg["threshold_human"] > cfg["threshold_ai"]:
        raise DetectorError("threshold_human must be <= threshold_ai")
    return cfg


def ensure_model(path):
    """If the model folder is missing and DETECTOR_HF_REPO is set, download it from the Hugging Face Hub
    (HF_TOKEN env var for a private repo). Used for deployment (Docker / HF Spaces)."""
    if os.path.exists(os.path.join(path, "turing_config.json")) or not config.DETECTOR_HF_REPO:
        return
    from huggingface_hub import snapshot_download
    snapshot_download(repo_id=config.DETECTOR_HF_REPO, local_dir=path, token=os.environ.get("HF_TOKEN") or None)


class FrenchAIDetector:
    def __init__(self, path=None):
        path = path or config.DETECTOR_PATH
        ensure_model(path)
        self.cfg = load_turing_config(path)
        self.ai_index, self.max_len = int(self.cfg["ai_index"]), int(self.cfg["max_len"])
        self.threshold_ai, self.threshold_human = self.cfg["threshold_ai"], self.cfg["threshold_human"]
        import torch  # imported here so the API can start (without detector) on machines with no torch
        from transformers import AutoModelForSequenceClassification, AutoTokenizer
        self._torch = torch
        self.tok = AutoTokenizer.from_pretrained(path)
        self.model = AutoModelForSequenceClassification.from_pretrained(path).eval()

    def ai_probability(self, text: str) -> float:
        with self._torch.no_grad():
            enc = self.tok(text, truncation=True, max_length=self.max_len, return_tensors="pt")
            return float(self._torch.softmax(self.model(**enc).logits.float(), -1)[0, self.ai_index])

    def info(self):
        return {"threshold_ai": self.threshold_ai, "threshold_human": self.threshold_human,
                "threshold_source": self.cfg["threshold_source"],
                "max_fpr_target": self.cfg.get("max_fpr"), "validation": self.cfg.get("validation")}


_DETECTOR = None        # loaded detector, False after a failed load, None = not tried yet
LOAD_ERROR = None


def get_detector():
    """Lazy singleton. Returns None if disabled or if loading failed (the error is kept in LOAD_ERROR)."""
    global _DETECTOR, LOAD_ERROR
    if not config.USE_DETECTOR:
        return None
    if _DETECTOR is None:
        try:
            _DETECTOR = FrenchAIDetector()
        except Exception as e:  # missing folder, missing torch, corrupt weights...
            _DETECTOR, LOAD_ERROR = False, f"{type(e).__name__}: {e}"[:200]
    return _DETECTOR or None


def set_detector(detector):
    """For tests or custom setups: inject any object with ai_probability(), threshold_ai, threshold_human."""
    global _DETECTOR, LOAD_ERROR
    _DETECTOR, LOAD_ERROR = detector, None
