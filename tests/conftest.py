import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.environ["USE_PERPLEXITY"] = "0"           # no 1 GB download in tests
os.environ["USE_DETECTOR"] = "1"             # tests inject a fake detector, whatever the Colab settings are
os.environ.pop("DETECTOR_PATH", None)
os.environ.pop("GROQ_API_KEY", None)
os.environ.pop("LLM_API_KEY", None)
