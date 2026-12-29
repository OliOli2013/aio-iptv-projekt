"""Synchronize stable, public Enigma2 releases. Only GitHub Actions commits the result."""
import argparse
from datetime import datetime
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.request
from zoneinfo import ZoneInfo

from aio_sync_downloads import PACKAGES, SOURCES, VERSION, asset_url, version_order

ROOT = Path(__file__).resolve().parents[1]
LIMIT = 12 * 1024**2
PICTURE_LIMIT = 4 * 1024**2
ZONE = ZoneInfo("Europe/Warsaw")
PLUGINS = set(PACKAGES) - {"aiohd-next"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(url, limit, api=False, optional=False):
    headers = {"User-Agent": "AIO-TunerHub-releases"}
    if api:
        require(url.startswith("https://api.github.com/repos/OliOli2013/"), "Nieprawidłowy adres API")
        headers["Accept"] = "application/vnd.github.raw+json" if "/contents/" in url else "application/vnd.github+json"
        if os.getenv("GH_TOKEN"):
            headers["Authorization"] = "Bearer " + os.environ["GH_TOKEN"]
    # Credentials never accompany a download or a redirect.
    opener = urllib.request.build_opener(NoRedirect) if api else urllib.request.build_opener()
    req = urllib.request.Request(url, headers=headers)
    for count in range(3):
        try:
            with opener.open(req, timeout=25) as response:
                data = response.read(limit + 1)
                require(len(data) <= limit, "Za duży plik")
                return data
        except (urllib.error.URLError, TimeoutError) as exc:
            code = getattr(exc, "code", 500)
            if code == 404 and optional:
                return None
            if count == 2 or code < 500:
                raise
            time.sleep(2**count)


def api(repo, path, limit=8 * 1024**2, optional=False):
    require(re.fullmatch(r"[a-zA-Z0-9_-]+", repo), "Błędna nazwa repozytorium")
    return fetch(f"https://api.github.com/repos/OliOli2013/{repo}/{path}", limit, True, optional)


def package_identity(data):
    """Read control fields, without unpacking payload files or executing package scripts."""
    if data.startswith(b"!<arch>\n"):
        with tempfile.TemporaryDirectory() as tmp:
            package = Path(tmp) / "plugin.deb"
            package.write_bytes(data)
            result = subprocess.run(["dpkg-deb", "--field", package, "Package", "Version", "Architecture"],
                                    capture_output=True, timeout=15, check=True)
            control = result.stdout
    else:
        def member(blob, name):
            with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as archive:
                for i, item in enumerate(archive):
                    require(i < 100, "Niepoprawne archiwum")
                    if item.name.removeprefix("./") == name:
                        require(item.isfile() and item.size < 512 * 1024, "Niepoprawny plik control")
                        return archive.extractfile(item).read()
            raise ValueError("Brak " + name)
        control = member(member(data, "control.tar.gz"), "control")
    fields = {}
    for line in control.decode().splitlines():
        key, _, value = line.partition(":")
        if key in {"Package", "Version", "Architecture"}:
            require(key not in fields, "Powtórzone pole control")
            fields[key] = value.strip()
    return fields


def identity(key, version):
    return {"Package": "enigma2-plugin-extensions-" + PACKAGES[key], "Version": version, "Architecture": "all"}


def checked_blob(asset):
    data = fetch(asset["url"], asset["size"])
    require(len(data) == asset["size"] and hashlib.sha256(data).hexdigest() == asset["sha256"],
            "Niezgodny rozmiar lub SHA-256")
    return data


def asset_meta(item, url, limit=LIMIT):
    digest = item.get("digest") or ""
    require(item["state"] == "uploaded" and type(item["size"]) is int and 0 < item["size"] <= limit
            and re.fullmatch(r"sha256:[a-f0-9]{64}", digest)
            and item["browser_download_url"] == url, "Niekompletny plik, błędna suma lub adres")
    return dict(name=item["name"], url=url, size=item["size"], sha256=digest[7:])


def notes(body, name, version):
    """Only plain release copy. Discard commands, links, source lists and translations."""
    body = body or ""
    selected = re.search(r"(?ims)^##\s+AIO TunerHub\s*$\n(.*?)(?=^##\s|\Z)", body)
    lines = []
    code = False
    for raw in (selected[1] if selected else body).splitlines():
        line = raw.strip()
        if line.startswith(("\x60\x60\x60", "~~~")):
            code = not code
            continue
        if code or raw.startswith(("    ", "\t")):
            continue
        if re.match(r"(?i)^(?:#+\s*)?(?:EN|DE|English|Deutsch|Źródła|Sources?|Installation|Instalacja|SHA256|Downloads?)\b", line):
            break
        if line.startswith("#"):
            continue
        line = re.sub(r"(?i)^(?:PL\s*:|[-*•+]|\d+[.)])\s*", "", line)
        line = re.split(r"\s+(?:EN|DE|English|Deutsch)\s*:", line, maxsplit=1)[0]
        line = " ".join(line.replace("**", "").replace("\x60", "").replace(";", ",").split())
        if re.search(r"(?i)(?:[/\\<>|{}\[\]@#$⟦⟧]|www\.|https?:|github|iptv[- .]?org|źród[łl]|sources?\b|"
                     r"\b(?:wget|curl|sudo|bash|sha-?256|(?:opkg|dpkg)\s+(?:-|install|remove|update))\b|\b[\w.-]+\.[a-z]{2,}\b|"
                     r"[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069])", line):
            continue
        if len(line) > 8 and line not in lines and line != f"{name} {version}":
            lines.append(line)
    if not lines:
        lines = [f"Ukazała się wersja {version} wtyczki {name} dla Enigma2.",
                 "Dostępne są pakiety IPK i DEB. Wybierz format obsługiwany przez system tunera."]
    text = " ".join(lines)
    cut = len(lines[0])
    if cut > 255:
        cut = max(text.rfind(". ", 60, 254) + 1, 0) or text.rfind(" ", 0, 250)
    if cut < 1:
        return notes("", name, version)
    summary = text[:cut]
    more = text[cut:].strip()
    if cut < len(lines[0]) and not summary.endswith((".", "!", "?")):
        tail = text.find(". ", cut)
        summary += "…"
        more = text[tail + 2:].strip() if tail != -1 else ""
    if len(more) > 1100:
        more = more[:1099].rsplit(" ", 1)[0].rstrip(",.:") + "…"
    return summary, more


def candidate(project, repo, row):
    key, tag = project["id"], row["tag_name"]
    if row["draft"] or row["prerelease"] or not row.get("published_at") or not re.fullmatch("v?" + VERSION, tag):
        return None
    if re.search(r"(?i)\b(?:beta|alpha|testowa|testowe|testowy|preview|nightly|development|rc\d*)\b", row.get("name") or ""):
        return None
    version = tag.removeprefix("v")
    if key == "aio-panel" and not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version):
        return None
    if version_order(version)[:4] < version_order(project["version"])[:4]:
        return None
    if key == "simple-iptv-epg" and "-r" not in tag:
        pattern = r"enigma2-plugin-extensions-simpleiptvepg_(" + re.escape(version) + r"-r\d+)_all\.(ipk|deb)"
        found = {m[1] for a in row["assets"] if (m := re.fullmatch(pattern, a["name"]))}
        require(len(found) <= 1, "Różne rewizje pakietów")
        if found:
            version = found.pop()
    if version_order(version) < version_order(project["version"]):
        return None
    assets = {}
    for ext in ("ipk", "deb"):
        matches = [a for a in row["assets"] if a["name"].startswith("enigma2-plugin-extensions-" + PACKAGES[key] + "_")
                   and a["name"].endswith("_all." + ext)]
        require(len(matches) == 1, f"Brak jednoznacznego pliku {ext} dla {key} {version}")
        item = matches[0]
        assets[ext] = asset_meta(item, asset_url(key, repo, tag, version, ext, item["name"]))
    when = datetime.fromisoformat(row["published_at"]).astimezone(ZONE)
    summary, details = notes(row.get("body"), project["name"], version)
    return dict(id=key, repo=repo, tag=tag, version=version, assets=assets, name=project["name"],
                date=when.strftime("%d.%m.%Y"), published_at=row["published_at"], summary=summary, details=details)


def screenshot(release, row):
    filename = f'{release["id"]}-{release["version"]}.webp'
    for item in row["assets"]:
        if item["name"] == filename:
            url = f'https://github.com/OliOli2013/{release["repo"]}/releases/download/{release["tag"]}/{filename}'
            return checked_blob(asset_meta(item, url, PICTURE_LIMIT))
    return api(release["repo"], "contents/docs/screenshots/" + filename, PICTURE_LIMIT, optional=True)


def validate_image(blob):
    from PIL import Image
    with Image.open(io.BytesIO(blob)) as img:
        require(img.format == "WEBP" and 240 <= img.width <= 4096 and 128 <= img.height <= 2160
                and not getattr(img, "is_animated", False), "Nieprawidłowy zrzut ekranu")
        img.load()


def current_downloads(rows, project):
    return [r for r in rows if r.get("sourcePage") == project["page"] and r.get("status") == "Aktualna"
            and r["kind"] in ("IPK", "DEB")]


def plan(project, repo, releases, downloads, probe):
    work = []
    active = current_downloads(downloads, project)
    require(len(active) == 2 and all(r["version"] == project["version"] and r.get("access") == "publiczny"
                                     for r in active), "Brak spójnej pary publicznych pakietów")
    current = {r["kind"].lower(): r["sha256"] for r in active}
    seen = set()
    for row in releases:
        release = candidate(project, repo, row)
        if not release:
            continue
        version = release["version"]
        rank = version_order(version)
        require(rank not in seen, "Zdublowany numer wydania")
        seen.add(rank)
        same = rank == version_order(project["version"])
        if same:
            require(version == project["version"] and current == {k: a["sha256"] for k, a in release["assets"].items()},
                    f"Odmowa podmiany pakietu {version} bez zmiany wersji")
            if project.get("coverVersion", version) == version:
                continue
        elif not probe:
            for asset in release["assets"].values():
                require(package_identity(checked_blob(asset)) == identity(project["id"], version),
                        f"Zawartość pakietu nie odpowiada wydaniu {version}")
        image = None
        if same or not probe:
            image = screenshot(release, row)
            if image is not None and not probe:
                validate_image(image)
        if not same or image is not None:
            work.append((release, image))
    work.sort(key=lambda pair: version_order(pair[0]["version"]))
    require(all(a[0]["published_at"] <= b[0]["published_at"] for a,b in zip(work, work[1:])),
            "Niespójna kolejność dat publikacji i numerów wydań")
    return work


def run(probe=False):
    projects = {p["id"]: p for p in read("data/projects.json")}
    sources, downloads = read(SOURCES), read("data/downloads.json")
    require(PLUGINS <= sources.keys(), "Brak repozytoriów publicznych")
    changes, errors = [], []
    for key in sorted(PLUGINS):
        try:
            repo = sources[key]
            releases = json.loads(api(repo, "releases?per_page=30"))
            require(isinstance(releases, list) and releases, "Brak publicznych wydań")
            work = plan(projects[key], repo, releases, downloads, probe)
            print(key, projects[key]["version"], "→", ", ".join(r["version"] for r, _ in work) or "bez zmian")
            changes.extend(work)
        except Exception as exc:
            errors.append(key)
            print(f"::warning::{key} — pomijam projekt do kolejnej próby. {str(exc)[:155].partition(chr(10))[0]}")
    if not probe and changes:
        from aio_sync_catalog import publish
        for release, image in sorted(changes, key=lambda x: x[0]["published_at"]):
            publish(ROOT, release, image)
        subprocess.run([sys.executable, "scripts/aio_catalog_v1.py", "build"], cwd=ROOT, check=True)
    message = f"Sprawdzono {len(PLUGINS)} wtyczek. Zmiany: {len(changes)}. Do ponowienia: {', '.join(errors) or 'brak'}."
    print(message)
    for key, text in [("GITHUB_STEP_SUMMARY", message), ("GITHUB_OUTPUT", "changed=" + str(bool(changes)).lower()
                      + "\nerrors=" + str(bool(errors)).lower())]:
        if os.getenv(key):
            with open(os.environ[key], "a", encoding="utf-8") as output:
                print(text, file=output)
    return changes, errors


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--probe", action="store_true", help="Only inspect release metadata")
    args = parser.parse_args()
    _, errors = run(args.probe)
    if errors and not os.getenv("GITHUB_OUTPUT"):
        sys.exit(1)
