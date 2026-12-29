"""Restrict bot changes to publication outputs and verify the live catalogue + new posts."""
import argparse
import json
import re
import subprocess
import time
import urllib.request
from urllib.parse import urlencode

from aio_sync_releases import PLUGINS, ROOT

ALLOWED = {
    "functions/_aio_auto_editions.js", "functions/_aio_release_packages_v1.js",
    "assets/js/aio-command-catalog.mjs", "assets/js/aio-panel-public-v1.js",
    "data/aio-catalog-v1.json", "data/downloads.json", "data/compatibility.json", "data/projects.json",
    "data/status-targets.json", "data/search-index.json", "data/updates.json",
    "index.html", "start-here.html", "one-liner.html", "downloads.html", "plugins.html",
    "news.html", "ecosystem.html", "compatibility.html", "projects-aio.html",
    *(f"plugin-{key}.html" for key in PLUGINS),
}
GENERATED = re.compile(r"(?:assets/releases/SHA256SUMS-[0-9.]+\.txt|"
                       r"assets/img/releases/[a-z0-9-]+-[0-9.]+(?:-r[0-9]+)?\.webp|"
                       r"pliki/enigma2-plugin-extensions-[a-z0-9]+_[0-9.]+(?:-r[0-9]+)?_all\.(ipk|deb)\.sha256)")
SITE = "https://aio-iptv-projekt.pages.dev/"
POSTS = "functions/_aio_auto_editions.js"


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True)


def stage():
    paths = list(filter(None, git("ls-files", "-moz", "--exclude-standard").split("\0")))
    if not paths or git("diff", "--cached", "--name-only"):
        raise ValueError("Brak zmian lub obce dane w indeksie")
    for path in paths:
        f = ROOT / path
        if not (path in ALLOWED or GENERATED.fullmatch(path)) or not f.is_file() or f.resolve() != f:
            raise ValueError("Niedozwolony plik " + path)
    git("add", "--", *paths)
    git("diff", "--cached", "--check")
    print(git("diff", "--cached", "--stat"))


def get(path, **params):
    params["aio_verify"] = time.time_ns()
    req = urllib.request.Request(SITE + path + "?" + urlencode(params),
                                 headers={"Cache-Control":"no-cache", "User-Agent":"AIO deployment check"})
    with urllib.request.urlopen(req, timeout=15) as result:
        return json.load(result)


def editions(text):
    return {p["id"]: p for p in json.loads(text.strip().removeprefix("export const editions = ").removesuffix(";"))}


def verify(after_push):
    catalog = json.loads((ROOT / "data/aio-catalog-v1.json").read_text())
    ids = set()
    if after_push:
        old = editions(git("show", "HEAD^:" + POSTS))
        ids = editions((ROOT / POSTS).read_text()).keys() - old.keys()
    for attempt in range(24):
        try:
            if get("data/aio-catalog-v1.json") != catalog:
                raise ValueError("Oczekiwanie na nowy katalog Cloudflare Pages")
            for identifier in sorted(ids):
                row = get("api/community", action="post", id=identifier).get("post") or {}
                if row.get("id") != identifier or row.get("kind") != "official":
                    raise ValueError("Brak potwierdzenia publikacji " + identifier)
            print(f"Katalog produkcyjny zgodny. Potwierdzono nowe wpisy: {len(ids)}.")
            return
        except (ValueError, OSError) as exc:
            print(f"Kontrola {attempt+1}: {str(exc)[:155]}")
            if attempt == 23:
                raise
            time.sleep(10)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["stage", "verify", "after-push"])
    args = parser.parse_args()
    if args.mode == "stage":
        stage()
    else:
        verify(args.mode == "after-push")
