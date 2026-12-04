# Any OpenAI-compatible API (Groq by default). Config through environment variables:
#   LLM_API_KEY (or GROQ_API_KEY)  - required, never hardcode it
#   LLM_BASE_URL  default https://api.groq.com/openai/v1
#   LLM_MODEL     default llama-3.3-70b-versatile
#   LLM_TIMEOUT   seconds, default 20
#   LLM_MAX_TOKENS default 300
# Backward compatible with the original: llm(messages, as_json=False) -> str
# Every failure raises LLMError, so callers can switch to a fallback.
# The API key is only sent in the Authorization header: it is never printed, logged or put in an error message.
import json, os, re, time, urllib.error, urllib.request

DEFAULT_BASE_URL = "https://api.groq.com/openai/v1"
DEFAULT_MODEL = "llama-3.3-70b-versatile"


class LLMError(Exception):
    """kind: config | auth | rate_limit | timeout | network | http | empty | bad_json"""

    def __init__(self, kind, message):
        super().__init__(f"[{kind}] {message}")
        self.kind = kind


def has_key():
    return bool(os.environ.get("LLM_API_KEY") or os.environ.get("GROQ_API_KEY"))


def _cfg():
    key = os.environ.get("LLM_API_KEY") or os.environ.get("GROQ_API_KEY")
    if not key:
        raise LLMError("config", "LLM_API_KEY / GROQ_API_KEY is not set")
    return {
        "key": key,
        "base": os.environ.get("LLM_BASE_URL", DEFAULT_BASE_URL).rstrip("/"),
        "model": os.environ.get("LLM_MODEL", DEFAULT_MODEL),
        "timeout": float(os.environ.get("LLM_TIMEOUT", 20)),
        "max_tokens": int(os.environ.get("LLM_MAX_TOKENS", 300)),
    }


def _request(cfg, path, body=None):
    req = urllib.request.Request(
        cfg["base"] + path,
        data=None if body is None else json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {cfg['key']}",
                 "User-Agent": "inspecteur-turing/1.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=cfg["timeout"]) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="ignore")[:200]
        if e.code in (401, 403):
            raise LLMError("auth", f"invalid API key or no access ({e.code})")
        if e.code == 429:
            raise LLMError("rate_limit", detail)
        raise LLMError("http", f"{e.code}: {detail}")
    except TimeoutError:
        raise LLMError("timeout", f"no answer after {cfg['timeout']}s")
    except urllib.error.URLError as e:
        if "timed out" in str(e.reason):
            raise LLMError("timeout", f"no answer after {cfg['timeout']}s")
        raise LLMError("network", str(e.reason))
    except json.JSONDecodeError:
        raise LLMError("bad_json", "the API did not return JSON")


def parse_json(text):
    """Parse JSON, tolerating ```json fences or text around the object."""
    try:
        return json.loads(text)
    except (json.JSONDecodeError, TypeError):
        m = re.search(r"\{.*\}", text or "", re.S)
        if m:
            try:
                return json.loads(m.group(0))
            except json.JSONDecodeError:
                pass
    raise LLMError("bad_json", f"model output is not valid JSON: {str(text)[:120]!r}")


def llm(messages, as_json=False, temperature=None, max_tokens=None, retries=1):
    """-> str (JSON text when as_json=True, like the original). Retries once on rate limit / timeout."""
    cfg = _cfg()
    body = {
        "model": cfg["model"],
        "messages": messages,
        "temperature": temperature if temperature is not None else (0.2 if as_json else 0.9),
        "max_tokens": max_tokens or cfg["max_tokens"],
    }
    if as_json:
        body["response_format"] = {"type": "json_object"}
    for attempt in range(retries + 1):
        try:
            data = _request(cfg, "/chat/completions", body)
            break
        except LLMError as e:
            if e.kind in ("rate_limit", "timeout") and attempt < retries:
                time.sleep(2)
                continue
            # Groq answers 400 (e.g. json_validate_failed) when the model's JSON is invalid or cut off.
            # Retry once without JSON mode; parse_json below still checks the result.
            if as_json and e.kind == "http" and str(e).startswith("[http] 400") and "response_format" in body:
                body = {k: v for k, v in body.items() if k != "response_format"}
                body["messages"] = body["messages"] + [{"role": "user", "content": "Réponds uniquement avec l'objet JSON demandé."}]
                body["max_tokens"] = max(body["max_tokens"], 600)
                continue
            raise
    else:
        raise LLMError("http", "no answer after retries")
    try:
        text = (data["choices"][0]["message"]["content"] or "").strip()
    except (KeyError, IndexError, TypeError):
        raise LLMError("bad_json", f"unexpected response shape: {str(data)[:120]}")
    if not text:
        raise LLMError("empty", "the model returned an empty answer")
    if as_json:
        parse_json(text)  # validate early so callers get LLMError, not JSONDecodeError
    return text


def llm_json(messages, **kw):
    """-> dict. Same as llm(..., as_json=True) but already parsed."""
    return parse_json(llm(messages, as_json=True, **kw))


def list_models():
    """Model ids available for this key (useful to pick LLM_MODEL)."""
    return sorted(m["id"] for m in _request(_cfg(), "/models").get("data", []))