"""Publish the backend to a Hugging Face Space (Docker). Run by .github/workflows/deploy.yml, or by hand:

    HF_TOKEN=... HF_SPACE=user/inspecteur-turing GROQ_API_KEY=... DETECTOR_HF_REPO=user/turing-detector-fr \
        python scripts/deploy_hf_space.py

- creates the Space if needed (Docker SDK, public so the website and the jury can reach it);
- stores GROQ_API_KEY and HF_TOKEN as Space *secrets* and DETECTOR_HF_REPO as a Space variable
  (values are sent to Hugging Face only, never printed);
- uploads the code, with the YAML header Hugging Face needs at the top of the Space README.
The model itself is NOT uploaded here: the Space downloads it from DETECTOR_HF_REPO at startup.
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile

HEADER = """---
title: Inspecteur Turing
emoji: 🕵️
colorFrom: gray
colorTo: indigo
sdk: docker
app_port: 7860
pinned: false
---

"""
SKIP = {".git", ".github", "models", "__pycache__", ".pytest_cache", "cloudflared"}


def space_url(space):
    return "https://" + re.sub(r"[^a-z0-9]+", "-", space.lower()).strip("-") + ".hf.space"


def main():
    token, space = os.environ.get("HF_TOKEN"), os.environ.get("HF_SPACE")
    if not token or not space:
        sys.exit("HF_TOKEN and HF_SPACE are required (HF_SPACE looks like 'user/inspecteur-turing').")
    from huggingface_hub import HfApi
    api = HfApi(token=token)
    api.create_repo(space, repo_type="space", space_sdk="docker", exist_ok=True, private=False)

    groq = os.environ.get("GROQ_API_KEY")
    if groq:
        api.add_space_secret(space, "GROQ_API_KEY", groq)
    else:
        print("⚠️  GROQ_API_KEY not provided: the detective will use his fallback lines.")
    api.add_space_secret(space, "HF_TOKEN", os.environ.get("HF_READ_TOKEN") or token)
    detector_repo = os.environ.get("DETECTOR_HF_REPO")
    if detector_repo:
        api.add_space_variable(space, "DETECTOR_HF_REPO", detector_repo)
    else:
        print("⚠️  DETECTOR_HF_REPO not provided: the Space will run without the detector (verdicts mostly 'uncertain').")

    # stage only the files tracked by git, plus the Space README header
    files = subprocess.run(["git", "ls-files"], capture_output=True, text=True, check=True).stdout.split()
    stage = tempfile.mkdtemp()
    for f in files:
        if f.split("/")[0] in SKIP:
            continue
        os.makedirs(os.path.join(stage, os.path.dirname(f)), exist_ok=True)
        shutil.copy2(f, os.path.join(stage, f))
    readme = os.path.join(stage, "README.md")
    body = open(readme, encoding="utf-8").read() if os.path.exists(readme) else ""
    with open(readme, "w", encoding="utf-8") as fh:
        fh.write(HEADER + body)

    api.upload_folder(folder_path=stage, repo_id=space, repo_type="space",
                      commit_message=f"Deploy from GitHub {os.environ.get('GITHUB_SHA', '')[:7]}".strip())
    print("✅ Space updated. It rebuilds in a few minutes.")
    print("   Page :", f"https://huggingface.co/spaces/{space}")
    print("   API  :", space_url(space), "(health check: /health, test page: /docs)")


if __name__ == "__main__":
    main()
