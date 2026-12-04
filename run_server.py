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


def open_tunnel(port):
    path = "./cloudflared"
    if not os.path.exists(path):
        urllib.request.urlretrieve(CLOUDFLARED_URL, path)
        os.chmod(path, os.stat(path).st_mode | stat.S_IEXEC)
    proc = subprocess.Popen([path, "tunnel", "--url", f"http://localhost:{port}"],
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for line in proc.stdout:
        m = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", line)
        if m:
            print("🌍 Public API URL:", m.group(0), flush=True)
            break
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
    print("Detector:", "loaded" if det else f"unavailable ({detector_fr.LOAD_ERROR})", flush=True)
    server = uvicorn.Server(uvicorn.Config("api:app", host="0.0.0.0", port=args.port, log_level="warning"))
    if args.tunnel:
        threading.Thread(target=lambda: (time.sleep(2), open_tunnel(args.port)), daemon=True).start()
    server.run()


if __name__ == "__main__":
    main()
