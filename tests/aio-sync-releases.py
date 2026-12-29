"""Offline release checks, including a complete GitHub-to-site cycle in a disposable copy."""
from contextlib import redirect_stdout
import hashlib
import io
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

SRC = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SRC / "scripts"))
import aio_sync_releases as sync
from aio_sync_downloads import package_name


def sample(key, version="89.3.2"):
    tag = "v" + version.split("-r")[0]
    repo = sync.read(sync.SOURCES)[key]
    assets = []
    for ext in ("ipk", "deb"):
        name = package_name(key, version, ext)
        if key == "neoradio":
            name = name.replace("_" + version, "")
        url = f"https://github.com/OliOli2013/{repo}/releases/download/{tag}/{name}"
        assets.append(dict(state="uploaded", name=name, browser_download_url=url,
                           size=500, digest="sha256:" + hashlib.sha256(name.encode()).hexdigest()))
    return dict(tag_name=tag, name="Wydanie stabilne", body="PL: Nowy ekran wyboru stacji.\n- Przywrócono sortowanie.\n"
                "Źródło https://test.pl\nEN: New selection.\nDE: Auswahl.", assets=assets, prerelease=False,
                draft=False, published_at="2029-12-31T23:10:00Z")


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.projects = {p["id"]: p for p in sync.read("data/projects.json")}
        self.sources = sync.read(sync.SOURCES)
        self.files = sync.read("data/downloads.json")

    def get(self, k, row):
        return sync.candidate(self.projects[k], self.sources[k], row)

    def test_metadata(self):
        for k in sync.PLUGINS:
            version = "89.3.2-r1" if k == "simple-iptv-epg" else "89.3.2"
            r = self.get(k, sample(k, version))
            self.assertEqual((r["date"], r["version"]), ("01.01.2030", version))
            self.assertEqual(r["summary"], "Nowy ekran wyboru stacji.")
            self.assertEqual(r["details"], "Przywrócono sortowanie.")
        self.assertNotIn("aiohd-next", sync.PLUGINS)
        self.assertNotIn("aio-tvp-live", sync.PLUGINS)
        k = "aio-panel"
        for diff in (dict(prerelease=True), dict(draft=True), dict(name="Beta 99"),
                     dict(tag_name="89.2.1-rc2"), dict(tag_name="89.2.1+hds2"), dict(tag_name="0.0.1")):
            self.assertIsNone(self.get(k, {**sample(k), **diff}))
        for change in (dict(digest=""), dict(size=sync.LIMIT+1), dict(browser_download_url="https://example.test"),
                       dict(name="wrong.deb"), dict(state="new")):
            row = sample(k)
            row["assets"][0].update(change)
            with self.assertRaises(ValueError):
                self.get(k, row)
        with self.assertRaises(ValueError):
            self.get(k, {**sample(k), "assets": []})

    def test_identity_and_digest(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "pkg/DEBIAN").mkdir(parents=True)
            fields = sync.identity("iptv-dream", "89.3.2")
            (root / "pkg/DEBIAN/control").write_text("".join(f"{k}: {v}\n" for k,v in fields.items())
                + "Maintainer: AIO\nDescription: Fixture\n")
            subprocess.run(["dpkg-deb", "--root-owner-group", "-b", "pkg", "fixture.ipk"], cwd=root, check=True)
            blob = (root / "fixture.ipk").read_bytes()
            self.assertEqual(sync.package_identity(blob), fields)
            with patch.object(sync, "fetch", return_value=blob):
                with self.assertRaises(ValueError):
                    sync.checked_blob(dict(url="mock", size=len(blob), sha256="0"*64))
            k = "aio-panel"
            with patch.object(sync, "checked_blob", return_value=blob), self.assertRaises(ValueError):
                sync.plan(self.projects[k], self.sources[k], [sample(k)], self.files, False)

    def test_copy(self):
        notes = "## AIO TunerHub\n- Dodano podgląd.\nwww.example.pl\n[Link](https://a.com)\n" \
                "GitHub oraz iptv-org\n<b>HTML</b>\nŹródła\nLink\n## Dalsze\nNie do publikacji."
        self.assertEqual(sync.notes(notes, "Test", "1.2"), ("Dodano podgląd.", ""))
        self.assertIn("1.2", sync.notes("", "Test", "1.2")[0])
        with self.assertRaises(Exception):
            sync.validate_image(b"invalid image")

    def test_cycle(self):
        with tempfile.TemporaryDirectory() as tmp:
            site = Path(tmp) / "site"
            shutil.copytree(SRC, site, ignore=shutil.ignore_patterns(".git","dist","__pycache__",".wrangler","node_modules"))
            rows = {self.sources[k]: [sample(k,"89.3.2-r1" if k=="simple-iptv-epg" else "89.3.2")]
                    for k in sync.PLUGINS}
            image = (SRC / "assets/img/releases/iptv-dream-9.1.0.webp").read_bytes()
            def api(repo, path, *args, **kwargs):
                if "screenshots" in path:
                    return images.get(repo)
                return json.dumps(rows[repo]).encode()
            def identity(blob):
                for key in sync.PLUGINS:
                    version = "89.3.2-r1" if key=="simple-iptv-epg" else "89.3.2"
                    if ("-" + sync.PACKAGES[key] + "_") in blob:
                        return sync.identity(key, version)
                raise ValueError("Unexpected package")
            images = {}
            # Keep simulated release notices and deliberate failures out of Actions annotations.
            with redirect_stdout(io.StringIO()) as events, \
                 patch.object(sync, "ROOT", site), patch.object(sync, "api", side_effect=api), \
                 patch.object(sync, "checked_blob", side_effect=lambda item:item["name"]), \
                 patch.object(sync, "package_identity", side_effect=identity), \
                 patch.dict(sync.os.environ, {"GITHUB_STEP_SUMMARY":"","GITHUB_OUTPUT":""}):
                self.assertEqual(len(sync.run(True)[0]), 10)
                updates = len(sync.read("data/updates.json"))
                changes, errors = sync.run()
                self.assertFalse(errors)
                self.assertEqual(len(changes), 10)
                self.assertEqual(sync.run(), ([], []))
                projects = {p["id"]: p for p in sync.read("data/projects.json")}
                for k, p in projects.items():
                    if k not in sync.PLUGINS:
                        self.assertEqual(p, self.projects[k])
                        continue
                    self.assertEqual(p["coverVersion"], self.projects[k]["coverVersion"]
                                     if "coverVersion" in self.projects[k] else self.projects[k]["version"])
                    for f in sync.current_downloads(sync.read("data/downloads.json"), p):
                        self.assertEqual(f["version"], p["version"])
                        self.assertIn(f["sha256"], (site / p["page"]).read_text())
                images[self.sources["iptv-dream"]] = image
                self.assertEqual(len(sync.run()[0]), 1)
                self.assertEqual(sync.run(True), ([], []))
                self.assertEqual(len(sync.read("data/updates.json")), updates+10)
                self.assertEqual((site / "assets/img/releases/iptv-dream-89.3.2.webp").read_bytes(), image)
                subprocess.run([sys.executable, "scripts/aio_catalog_v1.py","check"],cwd=site,check=True)
                subprocess.run(["node","--test","tests/aio-plugin-posts-20261229.mjs","tests/aio-panel-release-links.mjs"],
                               cwd=site, check=True)
                row = rows[self.sources["iptv-dream"]][0]
                row["assets"][0]["digest"] = "sha256:"+"a"*64
                self.assertEqual(sync.run(True), ([], ["iptv-dream"]))
                self.assertIn("Odmowa podmiany pakietu", events.getvalue())
                self.assertEqual(len(sync.read("data/updates.json")), updates+10)
                row["assets"].pop()
                self.assertEqual(sync.run(True), ([], ["iptv-dream"]))
                self.assertIn("Brak jednoznacznego pliku deb", events.getvalue())


if __name__ == "__main__":
    unittest.main()
