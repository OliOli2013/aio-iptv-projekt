"""Generate one project card, one changelog row and one official post per release."""
from datetime import datetime
from html import escape
import json
from pathlib import Path
import re
import uuid
from PIL import Image

from aio_sync_downloads import apply_downloads, version_order
from aio_sync_pages import apply_pages

PREVIEWS = "assets/js/aio-command-catalog.mjs"
POSTS = "functions/_aio_auto_editions.js"
PREVIEW_PREFIX = "const previews=Object.freeze("
POST_PREFIX = "export const editions = "
GRID = '<div class="aio-news-v2-feature-grid">'
CARDS = re.compile(r'<a class="aio-news-v2-card(?: lead)?" [^>]+>.*?</a>', re.S)


def dump(value):
    return json.dumps(value, ensure_ascii=False, indent=2)


def data(root, name):
    return json.loads((root / "data" / (name + ".json")).read_text(encoding="utf-8"))


def write(root, name, value):
    (root / "data" / (name + ".json")).write_text(dump(value) + "\n", encoding="utf-8")


def picture(root, old, r, image):
    path = root / PREVIEWS
    start, body = path.read_text().split(PREVIEW_PREFIX, 1)
    entries, end = body.split(");", 1)
    previews = json.loads(entries)
    page = old["page"]
    cover = previous = previews[page][0]
    shown = old.get("coverVersion", old["version"])
    if image is not None:
        shown = r["version"]
        cover = f'assets/img/releases/{r["id"]}-{shown}.webp'
        target = root / cover
        if target.exists() and target.read_bytes() != image:
            raise ValueError(f"Zajęta nazwa obrazu {cover}")
        target.write_bytes(image)
    if not re.fullmatch(r"assets/img/[a-zA-Z0-9._/-]+\.(?:webp|jpg|png)", cover) or ".." in cover:
        raise ValueError("Niepoprawna ścieżka obrazu")
    with Image.open(root / cover) as img:
        r.update(old_cover=previous, cover=cover, cover_version=shown, width=img.width, height=img.height)
        mime = Image.MIME[img.format]
    alt = f'{r["name"]} · zrzut ekranu z wersji {shown} · wydanie {r["date"]}'
    previews[page] = [cover, alt]
    path.write_text(start + PREVIEW_PREFIX + dump(previews) + ");" + end)
    return dict(cover="/" + cover, size=(root / cover).stat().st_size, mime=mime)


def news(root, r, post, old):
    slug, version = r["id"], r["version"]
    anchor = slug + "-" + version.replace(".", "-")
    path = root / "news.html"
    html = path.read_text()
    if html.count(GRID) != 1:
        raise ValueError("Brak siatki wydań")
    matches = [m for m in CARDS.finditer(html) if f'href="{old["page"]}"' in m[0]
               or f'id="{slug}-' in m[0]]
    if len(matches) != 1:
        raise ValueError("Brak jednoznacznego wpisu " + slug)
    match = matches[0]
    title = escape(post["title"])
    iso = datetime.strptime(r["date"], "%d.%m.%Y").date().isoformat()
    alias = ' id="aio-napisy-pl"' if slug == "aio-napisy-pl" else ""
    card = (f'<a class="aio-news-v2-card" id="{anchor}" href="post.html?id={post["id"]}">'
            '<div class="aio-news-v2-card-media"><span class="aio-news-v2-badge">Aktualizacja · FREE</span>'
            f'<img src="{r["cover"]}" alt="{escape(r["name"])} · ekran wersji {r["cover_version"]}" loading="lazy"></div>'
            f'<div class="aio-news-v2-card-body"><time class="aio-news-v2-meta" datetime="{iso}">{r["date"]}</time>'
            f'<h3{alias}>{title}</h3><p>{escape(r["summary"])}</p>'
            '<span class="aio-news-v2-card-cta">Czytaj wpis →</span></div></a>')
    if old["version"] == version:
        html = html[:match.start()] + card + html[match.end():]
    else:
        html = html[:match.start()].rstrip(" \t") + html[match.end():].removeprefix("\n")
        html = html.replace(GRID, GRID + "\n" + card)
    path.write_text(html)


def changelog(root, r, old, title):
    key, version = r["id"], r["version"]
    search = data(root, "search-index")
    item, = [s for s in search if s["url"] == old["page"]]
    tags = [s for s in item.get("tags", []) if old["version"] not in s]
    tags = list(dict.fromkeys([r["name"], version, "Enigma2", "IPK", "DEB", "AIO", *tags]))
    item.update(title=title, desc=r["summary"], tags=tags)
    write(root, "search-index", search)
    compat = data(root, "compatibility")
    for entry in compat:
        if entry["url"] == old["page"]:
            entry.update(version=version, notes=r["summary"])
    write(root, "compatibility", compat)
    updates = data(root, "updates")
    when = datetime.fromisoformat(r["published_at"])
    day = datetime.strptime(r["date"], "%d.%m.%Y").date().isoformat()
    event = dict(date=day, ts=int(when.timestamp()*1000), type="release", title=title,
                 desc=r["summary"], details=r["details"], tags=tags, noLinks=True)
    if any(u["title"] == title and u["type"] == "release" for u in updates):
        raise ValueError("Wydanie ma już wpis w historii " + key)
    updates.insert(0, event)
    write(root, "updates", updates)


def publish(root: Path, release, image):
    r = dict(release)
    key, version = r["id"], r["version"]
    projects = data(root, "projects")
    project, = [p for p in projects if p["id"] == key]
    old = dict(project)
    if old["page"] != "plugin-" + key + ".html" or version_order(version) < version_order(old["version"]):
        raise ValueError("Nieprawidłowa aktualizacja " + key)
    same = old["version"] == version
    if same and (not image or old.get("coverVersion", version) == version):
        return
    old_rows = [d for d in data(root, "downloads") if d["sourcePage"] == old["page"]
                and d["status"] == "Aktualna" and d["kind"] in ("IPK", "DEB")]
    rows = apply_downloads(root, r)
    if same:
        r.update(summary=old["summary"], date=old["updated"])
    media = picture(root, old, r, image)
    path = root / POSTS
    raw = path.read_text().strip()
    if not raw.startswith(POST_PREFIX) or not raw.endswith(";"):
        raise ValueError("Brak rejestru wydań")
    posts = json.loads(raw[len(POST_PREFIX):-1])
    post_id = str(uuid.uuid5(uuid.NAMESPACE_URL, "https://aio-iptv-projekt.pages.dev/" + old["page"] + "#" + version))
    if same:
        post, = [p for p in posts if p["id"] == post_id]
        post.update(media)
    else:
        if any(p["id"] == post_id for p in posts):
            raise ValueError("Wpis już istnieje " + key)
        title = f'{r["name"]} {version}'
        project.update(version=version, updated=r["date"], summary=r["summary"],
                       statusLabel="Aktualne wydanie " + version + (
                           " · testy sprzętowe do potwierdzenia" if key == "aio-napisy-pl" else ""),
                       tested="Sprawdzono rozmiary, sumy SHA-256 i metadane obu pakietów. Test na tunerze wymaga potwierdzenia.",
                       next="Wybierz IPK lub DEB odpowiednio do systemu tunera. Przed instalacją zapisz kopię ustawień.")
        changelog(root, r, old, title)
        post = dict(id=post_id, slug=key, version=version, title=title,
                    content="\n\n".join(filter(None, (r["summary"], r["details"]))),
                    category="aio-panel" if key == "aio-panel" else "wtyczki",
                    published=r["published_at"].removesuffix("Z") + ".000Z", **media)
        posts.append(post)
    if r["cover_version"] == version:
        project.pop("coverVersion", None)
    else:
        project["coverVersion"] = r["cover_version"]
    write(root, "projects", projects)
    path.write_text(POST_PREFIX + dump(posts) + ";\n")
    news(root, r, post, old)
    apply_pages(root, r, old, old_rows, rows)
