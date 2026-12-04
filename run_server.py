"""Start the API (and optionally a public Cloudflare tunnel, handy in Colab).

    python run_server.py                 # http://localhost:8000
    python run_server.py --tunnel        # also prints a https://....trycloudflare.com URL for the frontend

In Colab, run it in the background:  !nohup python run_server.py --tunnel > server.log 2>&1 &
then read the URL with:              !grep -o 'https://[a-z0-9-]*\\.trycloudflare\\.com' server.log
"""
import argparse
import os
import re
import stat
import subprocess
import threading
import time
import urllib.request

import uvicorn

import config

CLOUDFLARED_URL = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64"


def open_tunnel(port, log_path="cloudflared.log", timeout=90):
    """Start a Cloudflare quick tunnel. Its output goes to a file (never to a pipe nobody reads,
    which would freeze the tunnel once full). Prints the public URL, or the tunnel's last lines on failure."""
    path = "./cloudflared"
    if not os.path.exists(path):
        print("Downloading cloudflared…", flush=True)
        urllib.request.urlretrieve(CLOUDFLARED_URL, path)
        os.chmod(path, os.stat(path).st_mode | stat.S_IEXEC)
    log = open(log_path, "w")
    proc = subprocess.Popen([path, "tunnel", "--no-autoupdate", "--url", f"http://localhost:{port}"],
                            stdout=log, stderr=subprocess.STDOUT)
    t0 = time.time()
    while time.time() - t0 < timeout:
        time.sleep(1)
        text = open(log_path, errors="ignore").read()
        m = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", text)
        if m:
            print("🌍 Public API URL:", m.group(0), flush=True)
            return proc
        if proc.poll() is not None:
            break
    print("❌ No tunnel URL. Last cloudflared lines:\n" + "\n".join(text.splitlines()[-15:]), flush=True)
    return proc


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=int(os.environ.get("PORT", 8000)))
    ap.add_argument("--tunnel", action="store_true")
    args = ap.parse_args()
    if not config.load_groq_key():
        print("⚠️  No GROQ_API_KEY: the detective will use his fallback lines and question bank.", flush=True)
    import detector_fr
    det = detector_fr.get_detector()   # load (or download) the detector now, not during the first visitor
    if det:
        print("Detector: loaded", flush=True)
    elif not config.USE_DETECTOR:
        print("Detector: disabled (USE_DETECTOR=0)", flush=True)
    else:
        print(f"Detector: unavailable ({detector_fr.LOAD_ERROR})", flush=True)
    server = uvicorn.Server(uvicorn.Config("api:app", host="0.0.0.0", port=args.port, log_level="warning"))
    if args.tunnel:
        def tunnel():
            try:
                time.sleep(2)
                open_tunnel(args.port)
            except Exception as e:
                print(f"❌ Tunnel failed: {type(e).__name__}: {e}", flush=True)
        threading.Thread(target=tunnel, daemon=True).start()
    server.run()


if __name__ == "__main__":
    main()
