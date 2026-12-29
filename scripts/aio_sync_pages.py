"""Refresh the static release information without rebuilding hand-written guides."""
import re
from datetime import datetime
from html import escape
from pathlib import Path
from urllib.parse import quote

MONTHS = ("stycznia lutego marca kwietnia maja czerwca lipca sierpnia września "
          "października listopada grudnia").split()
ORIGIN = "https://aio-iptv-projekt.pages.dev/"
LATEST = "aio-aktualne-wydanie"
# These pages originally had a single shared digest, or no verification block.
DIGEST_BLOCK = {"myupdater", "picon-updater", "aio-napisy-pl", "e2-doctor", "neoradio"}


def date_pl(value):
    dt = datetime.strptime(value, "%d.%m.%Y")
    return f"{dt.day} {MONTHS[dt.month - 1]} {dt.year}"


def attr(tag, key, value):
    pair = f' {key}="{escape(str(value))}"'
    pattern = rf' {re.escape(key)}="[^"]*"'
    if re.search(pattern, tag):
        return re.sub(pattern, lambda _: pair, tag, count=1)
    return re.sub(r'/?>$', lambda m: pair + m[0], tag)


def element(src, pattern, callback, required=False):
    """Edit a bounded HTML fragment. Keep surrounding markup byte-for-byte."""
    result, count = re.subn(pattern, lambda m: callback(m[0]), src, flags=re.S)
    if required and count != 1:
        raise ValueError(f"Oczekiwano jednego elementu {pattern}, znaleziono {count}")
    return result


class PageUpdate:
    def __init__(self, release, old, old_downloads, downloads):
        self.release = release
        self.slug = release["id"]
        self.old = old
        self.version = release["version"]
        self.image_only = old["version"] == self.version
        self.title = f'{release["name"]} {self.version}'
        self.summary = escape(release.get("summary", ""))
        self.date = release["date"]
        self.iso = datetime.strptime(self.date, "%d.%m.%Y").date().isoformat()
        self.news = f'news.html#{self.slug}-{self.version.replace(".", "-")}'
        self.cover = release["cover"].lstrip("/")
        self.previous = release["old_cover"].lstrip("/")
        screenshot = release.get("cover_version") or (
            old["version"] if self.cover == self.previous else self.version
        )
        self.label = f'{release["name"]} · zrzut ekranu z wersji {screenshot}'
        self.before = {r["kind"].lower(): r["href"] for r in old_downloads}
        self.after = {r["kind"].lower(): r["href"] for r in downloads}

    def meta(self, tag):
        key = re.search(r' (?:name|property|itemprop)="([^"]+)"', tag)
        if not key:
            return tag
        k = key[1]
        if self.image_only and "image" not in k:
            return tag
        if k in {"og:title", "twitter:title"}:
            return attr(tag, "content", self.title + " | AIO TunerHub")
        if k in {"description", "og:description", "twitter:description"}:
            return attr(tag, "content", self.release["summary"])
        if k in {"og:image", "og:image:secure_url", "twitter:image", "image"}:
            return attr(tag, "content", ORIGIN + self.cover)
        if k in {"og:image:width", "og:image:height"}:
            return attr(tag, "content", self.release[k.split(":")[-1]])
        if k in {"og:image:alt", "twitter:image:alt"}:
            return attr(tag, "content", self.label)
        if k == "og:image:type":
            subtype = Path(self.cover).suffix[1:].lower().replace('jpg', 'jpeg')
            return attr(tag, "content", "image/" + subtype)
        return tag

    def picture(self, fragment):
        def image(tag):
            path = "/" if 'src="/' in tag else ""
            for k, v in (("src", path + self.cover), ("alt", self.label),
                         ("width", self.release["width"]), ("height", self.release["height"])):
                tag = attr(tag, k, v)
            return tag

        def link(tag):
            if self.previous not in tag and self.cover not in tag:
                return tag
            tag = tag.replace(self.previous, self.cover)
            if 'aria-label="' in tag:
                tag = attr(tag, "aria-label", "Powiększ podgląd " + self.label)
            return tag

        if self.slug == "picon-updater" and "<figure" not in fragment:
            fragment = element(fragment, r'<a [^>]+>\s*<img [^>]+>\s*</a>',
                               lambda a: f'<figure class="aio-art-figure">{a}<figcaption></figcaption></figure>')
        fragment = element(fragment, r'<a\b[^>]*>', link)
        fragment = element(fragment, r'<img\b[^>]*>', image, required=True)

        def caption(block):
            older = re.search(r'<a [^>]+>Zrzut ekranu z wersji [^<]+</a>', block)
            extra = " · " + older[0] if older else ""
            return f'<figcaption>{escape(self.label)}{extra}</figcaption>'

        return element(fragment, r'<figcaption>.*?</figcaption>', caption)

    def replace_facts(self, fragment):
        # Only figures of the current release and current package facts enter here.
        fragment = fragment.replace(self.old["updated"], self.date)
        fragment = fragment.replace(date_pl(self.old["updated"]), date_pl(self.date))
        version = re.escape(self.old["version"])
        return re.sub(rf'(?<![\d.]){version}(?!\d|\.\d|-r\d|\+)', lambda _: self.version, fragment)

    def packages(self, src):
        for kind in ("ipk", "deb"):
            target = self.after[kind]
            if self.slug == "aio-panel":
                name = self.release["assets"][kind]["name"]
                old_name = f'enigma2-plugin-extensions-panelaio_{self.old["version"]}_all.{kind}'
            else:
                old_name = self.before[kind].split("/")[-1]
                name = target.split("/")[-1]
            src = src.replace(old_name, escape(name))
            src = src.replace(f'href="{self.before[kind]}"', f'href="{escape(target)}"')
            if f'href="{escape(target)}"' not in src or f'/tmp/{escape(name)}' not in src:
                raise ValueError(f'Nie znaleziono linku lub polecenia instalacji {self.slug} {kind}')
        # Some projects prefix tags with v. Package revisions may be absent from tags.
        old = re.escape(self.old["version"].split("-r")[0])
        repo = re.escape(self.release["repo"].split("/")[-1])
        pattern = rf'(github\.com/OliOli2013/{repo}/(?:releases/tag|blob)/)v?{old}(?:-r\d+)?(?=["/])'
        src = re.sub(pattern, lambda m: m[1] + quote(self.release["tag"], safe=""), src)
        return src.replace("Oficjalne wydanie 3.1.0</a>", "Oficjalne wydanie</a>") if self.slug == "e2-doctor" else src

    def digest_block(self):
        items = []
        for kind in ("ipk", "deb"):
            asset = self.release["assets"][kind]
            size = f'{asset["size"]:,}'.replace(",", " ")
            sha = escape(asset["sha256"])
            items.append(
                f'<div class="command"><div><strong>{kind.upper()} · {size} B · SHA-256</strong>'
                f'<button type="button" data-copy="{sha}">Kopiuj SHA</button></div>'
                f'<pre><code>{sha}</code></pre></div>'
            )
        return ('<details><summary>Weryfikacja pakietów IPK i DEB</summary>\n'
                + "\n".join(items) + '\n</details>')

    def checksums(self, src):
        if self.slug in DIGEST_BLOCK:
            return re.sub(r'<details class="module">\s*<summary>Weryfikacja pakietów IPK i DEB.*?</details>\n?',
                          '', src, flags=re.S)
        src = re.sub(r'Dla wersji [\w.-]+ oba pakiety mają tę samą sumę SHA-256\. ',
                     'Sprawdź sumę SHA-256 dla wybranego pliku. ', src)
        for kind in ("ipk", "deb"):
            asset = self.release["assets"][kind]
            key = kind.upper()
            size = f'{asset["size"]:,}'.replace(",", " ")
            # Keep the two formats separate even if the previous checksums matched.
            src = re.sub(rf'{key} · [\d ,\.]+ (?:MiB|KiB|B)\b', f'{key} · {size} B', src)
            src = src.replace(f'{key} SHA-256:', f'{key} · {size} B · SHA-256:')
            pattern = rf'(?:SHA-256 — {key}|{key} · [\d ]+ B · SHA-256)[^\n]*'
            src = element(src, pattern,
                          lambda row: re.sub(r'[0-9a-f]{64}', asset["sha256"], row), required=True)
            if asset["sha256"] not in src:
                raise ValueError(f'Nie znaleziono sumy {self.slug} {key}')
        return src

    def change_note(self):
        details = self.release.get("details")
        note = f'<p>{escape(details)}</p>\n' if details and details != self.release["summary"] else ''
        if self.slug in DIGEST_BLOCK:
            note += self.digest_block() + "\n"
        return (f'<section class="module" id="{LATEST}">\n'
                f'<p class="eyebrow"><time datetime="{self.iso}">{date_pl(self.date)}</time></p>\n'
                f'<h2>Wydanie {escape(self.title)}</h2>\n{note}'
                f'<p><a href="{escape(self.news)}">Przeczytaj wpis o wydaniu</a></p>\n</section>')

    def plugin(self, src):
        src = element(src, r'<meta\b[^>]+>', self.meta)
        if not self.image_only:
            src = element(src, r'<title>.*?</title>', lambda _: f'<title>{escape(self.title)} | AIO TunerHub</title>', True)
        start = src.index("<main ")
        end = src.index("</main>", start)
        body = src[start:end]
        if self.image_only:
            # The first visual on each plugin page is its cover. Galleries keep their own images.
            visual = r'<figure\b[^>]*>.*?</figure>|<a [^>]+>\s*<img [^>]+>\s*</a>'
            match = re.search(visual, body, re.S)
            if not match:
                raise ValueError(f'Brak ilustracji {self.slug}')
            return src[:start + match.start()] + self.picture(match[0]) + src[start + match.end():]
        body = re.sub(rf'\n<section class="module" id="{LATEST}">.*?</section>', '', body, flags=re.S)
        body = self.packages(self.checksums(body))
        hero, close, rest = body.partition("</section>")
        if not close or "<h1" not in hero:
            raise ValueError(f"Brak nagłówka {self.slug}")
        if self.slug == "opencamview":
            # The old page used the latest image inside the archive of 2.0.2.
            match = re.search(r'<figure><img [^>]+><figcaption>.*?</figcaption></figure>', rest, re.S)
            if match:
                hero += match[0]
                rest = rest.replace(match[0], '', 1)
        hero = self.picture(hero)
        # Keep the original screenshot version and URLs untouched inside figures.
        hero = element(hero, r'<(?:h1|p|span|a)\b[^>]*>[^<]+</(?:h1|p|span|a)>', self.replace_facts)
        lead = r'<p class="(?:iptvd9-)?lead">.*?</p>'
        if self.slug in {"picon-updater", "opencamview"}:
            lead = r'<p>.*?</p>'
        hero = element(hero, lead, lambda p: p.split(">")[0] + ">" + self.summary + "</p>", True)
        hero = hero.replace('href="#zmiany"', f'href="#{LATEST}"')
        if self.slug in {"neoradio", "e2-doctor"}:
            rest = rest.replace(f'Co nowego w {self.old["version"]}?',
                                f'Wcześniejsze wydanie {self.old["version"]}')
        if self.slug == "aio-panel":
            rest = re.sub(r'href="news\.html#aio-panel-[0-9-]+"', f'href="{escape(self.news)}"', rest)
            rest = element(rest, r'<a href="#(?:nowosci1830|aio-aktualne-wydanie)">Nowości [^<]+</a>',
                           lambda _: f'<a href="#{LATEST}">Nowości {escape(self.version)}</a>', True)
            rest = rest.replace('<h2>Nowości AIO Panel 18.3.0</h2>', '<h2>Wcześniejsze wydanie AIO Panel 18.3.0</h2>')
        # Only the current download/instruction sections carry live version facts.
        # Earlier release notes, screenshot galleries and the HD Satelit edition are independent.
        def section(block):
            if re.search(r'id="(?:informacje|instalacja)"|<h2>(?:Pakiety |Kontrola integralności pobierania|Informacje<)', block):
                return self.replace_facts(block)
            return block
        rest = element(rest, r'<section\b[^>]*>.*?</section>', section)
        rest = element(rest, r'<h2>Jak [^<>]*\?</h2>', self.replace_facts)
        if self.slug == "aio-napisy-pl":
            rest = rest.replace('Wydanie 2.0.0 wykorzystuje', 'Wtyczka wykorzystuje')
        if self.slug == "aio-panel":
            rest = element(rest, r'<(?:p|strong)\b[^>]*>[^<]*(?:nadal|Aktualnie:)[^<]*</(?:p|strong)>', self.replace_facts)
        return src[:start] + hero + close + "\n" + self.change_note() + rest + src[end:]

    def home(self, src):
        def card(block):
            if f'<h3>{self.old["name"]} {self.old["version"]}</h3>' not in block and f'<h3>{self.title}</h3>' not in block:
                return block
            if self.image_only:
                return self.picture(block)
            block = element(block, r'<h3>.*?</h3>', lambda _: f'<h3>{escape(self.title)}</h3>', True)
            block = element(block, r'<time [^>]*>.*?</time>',
                            lambda _: f'<time datetime="{self.iso}">{date_pl(self.date)}</time>', True)
            block = element(block, r'<p class="aio-home-releases__summary">.*?</p>',
                            lambda _: f'<p class="aio-home-releases__summary">{self.summary}</p>', True)
            def action(tag):
                if self.slug == "aio-panel":
                    return attr(attr(tag, "href", self.news), "aria-label", "Zobacz, co nowego w " + self.title)
                if self.slug == "simple-iptv-epg":
                    url = "/" + self.after["ipk"].lstrip("/")
                    return attr(attr(tag, "href", url), "aria-label", "Pobierz darmowy IPK " + self.title)
                return tag
            return self.picture(element(block, r'<a class="aio-home-releases__action"[^>]+>', action, True))

        src = element(src, r'<li class="aio-home-releases__card[^"]*"[^>]*>.*?</li>', card)
        def story(block):
            if self.image_only:
                return self.picture(block)
            block = element(block, r'<b>Wersja [^<]+</b><time [^>]*>.*?</time>',
                            lambda _: f'<b>Wersja {escape(self.version)}</b><time datetime="{self.iso}" title="Aktualizacja">{self.date}</time>')
            block = element(block, r'<span>[^<>]*</span></span></a>',
                            lambda _: f'<span>{self.summary}</span></span></a>')
            return self.picture(block)
        page = re.escape(self.old["page"])
        src = element(src, rf'<a class="aio-live-story" href="{page}">.*?</a>', story)
        return element(src, rf'<a href="{page}"[^>]*><strong>[^<]*</strong>', self.replace_facts)

    def promo(self, block):
        if self.image_only:
            return self.picture(block)
        block = self.replace_facts(block)
        block = element(block, r'<p>[^<]*<a href="news.html#[^"]+">',
                        lambda _: f'<p>{self.summary} <a href="{escape(self.news)}">', True)
        return self.picture(block)


def apply_pages(root: Path, release: dict, old: dict, old_downloads: list, downloads: list):
    update = PageUpdate(release, old, old_downloads, downloads)
    pages = {}

    def edit(path, transform):
        file = root / path
        original = pages[file] if file in pages else file.read_text(encoding="utf-8")
        refreshed = transform(original)
        if refreshed != original:
            pages[file] = refreshed

    edit(old["page"], update.plugin)
    edit("index.html", update.home)
    if update.slug == "aio-panel":
        edit("projects-aio.html", lambda s: element(s, r'<section class="aio-panel18-project-promo".*?</section>', update.promo, True))
    if update.slug == "aio-panel" and not update.image_only:
        edit("start-here.html", lambda s: element(s, r'<a [^>]+href="/api/aio-panel-deb[^"]*"[^>]*>[^<]*</a>|<p>DEB to pakiet [^<]*</p>', update.replace_facts))
        edit("plugin-myupdater.html", lambda s: s.replace(f'MyUpdater i AIO Panel {old["version"]} rozpoznają', 'MyUpdater i AIO Panel rozpoznają'))
    if update.slug in {"aio-panel", "aio-napisy-pl"} and not update.image_only:
        edit("plugin-aio-napisy-pl.html", lambda s: re.sub(
            r'<p class="aio-release-note">AIO Panel .*?</p>',
            '<p class="aio-release-note">Jeżeli AIO Panel proponuje starszą wersję, pobierz aktualny pakiet poniżej. Do lokalnego tłumaczenia skonfiguruj silnik na komputerze.</p>', s))
    if update.slug == "aio-napisy-pl":
        for path in ("projects-aio.html", "plugin-aio-panel.html"):
            edit(path, lambda s: element(s, r'<a href="plugin-aio-napisy-pl.html">[^<]*</a>', update.replace_facts))
    if update.slug == "myupdater" and not update.image_only:
        edit("plugin-aio-panel.html", lambda s: s.replace(f'także w MyUpdater {old["version"]}.', 'także w MyUpdater.'))
    for file, text in pages.items():
        file.write_text(text, encoding="utf-8")
