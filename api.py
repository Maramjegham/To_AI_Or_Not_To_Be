"""FastAPI backend for the frontend team.   Run: uvicorn api:app --host 0.0.0.0 --port 8000

Contract: docs/FRONTEND_CONTRACT.md. Every response has `reply`, `gif_state`, `phase`, `suspicion`,
`turn`, `finished` (+ `report` when the game ends).
"""
import os
import threading
import time
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import config
import detector_fr
import llm
import turing

app = FastAPI(title="Inspecteur Turing API", version="2.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

SESSIONS = {}           # session_id -> turing.Session (in memory: restarting the server clears them)
LOCKS = {}              # one turn at a time per session; sessions never block each other
_LOCK = threading.Lock()


class StartIn(BaseModel):
    max_turns: Optional[int] = Field(None, ge=config.MIN_TURNS, le=config.MAX_TURNS)


class MessageIn(BaseModel):
    session_id: str
    text: str = Field(..., max_length=4000)
    # Optional behaviour metadata. Send null/omit when the interface cannot measure it: missing data is
    # never treated as evidence.
    response_time_ms: Optional[int] = Field(None, ge=0)
    typed_chars: Optional[int] = Field(None, ge=0)
    pasted_chars: Optional[int] = Field(None, ge=0)


class QuitIn(BaseModel):
    session_id: str


def _cleanup():
    now = time.time()
    with _LOCK:
        old = [sid for sid, s in SESSIONS.items() if now - s.updated_at > config.SESSION_TTL_SECONDS]
        if len(SESSIONS) - len(old) >= config.MAX_SESSIONS:   # drop the oldest if still too many
            old += sorted((sid for sid in SESSIONS if sid not in old), key=lambda k: SESSIONS[k].updated_at)[
                   : len(SESSIONS) - len(old) - config.MAX_SESSIONS + 1]
        for sid in old:
            SESSIONS.pop(sid, None)
            LOCKS.pop(sid, None)


def _get(sid):
    with _LOCK:
        s, lock = SESSIONS.get(sid), LOCKS.get(sid)
    if s is None:
        raise HTTPException(404, "unknown or expired session_id")
    return s, lock


@app.post("/start")
def start(body: Optional[StartIn] = None):
    _cleanup()
    s, out = turing.start_session(max_turns=body.max_turns if body else None)
    with _LOCK:
        SESSIONS[s.session_id] = s
        LOCKS[s.session_id] = threading.Lock()
    return out


@app.post("/message")
def message(body: MessageIn):
    s, lock = _get(body.session_id)
    with lock:
        return turing.handle_message(s, body.text, body.response_time_ms, body.typed_chars, body.pasted_chars)


@app.post("/quit")
def quit_(body: QuitIn):
    s, lock = _get(body.session_id)
    with lock:
        return turing.quit_session(s)


@app.get("/health")
def health():
    det = detector_fr.get_detector()
    return {"ok": True, "sessions": len(SESSIONS), "llm_key_configured": llm.has_key(),
            "detector_loaded": det is not None,
            "detector_error": None if det is not None else detector_fr.LOAD_ERROR,
            "gif_states": list(turing.GIF_STATES)}


# ---- the website: the same link serves the chat page (frontend/) and the API ----
# Put the frontend files (index.html + js/css/gifs, or a built "dist" folder) in frontend/,
# or set FRONTEND_DIR. The page calls the API on the same address, so the jury only needs one link.
FRONTEND_DIR = os.environ.get("FRONTEND_DIR", os.path.join(os.path.dirname(os.path.abspath(__file__)), "frontend"))

if os.path.isfile(os.path.join(FRONTEND_DIR, "index.html")):
    app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
else:
    @app.get("/")
    def root():
        return {"name": "Inspecteur Turing API", "ok": True, "docs": "/docs", "health": "/health",
                "routes": ["POST /start", "POST /message", "POST /quit"]}
