#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AIO Team – Paweł Pawełek. Jednorazowe dodanie aktualizatora do AIO VPN 1.0.0."""
import base64
import hashlib
import os
import re
import shutil
import signal
import ssl
import stat
import subprocess
import sys
import tempfile
import time
import urllib.request

HOME = "/usr/lib/enigma2/python/Plugins/Extensions/AIOVPN"
BASE = 'https://raw.githubusercontent.com/OliOli2013/aio-iptv-projekt/main/integrity/aio-vpn-updates/v1/'
PKG = "enigma2-plugin-extensions-aiovpn"
FILES = {'ipk': {'size': 405584, 'sha256': 'a23df8fc2d4ffe579a4ecf74a639a5961348a8eda69a506df3616a5a1e57b636', 'encrypted_size': 405616, 'encrypted_sha256': '38f808badd37e0c66a972b3647b7adc1b2f9222282ac75944aeacfe6470b52c2'}, 'deb': {'size': 405512, 'sha256': '0eb08de53c03cedefbb1619d5dabb19a721d252653328619c3b2cae40629ec5d', 'encrypted_size': 405536, 'encrypted_sha256': '7da09ea630e0bcae45ca314ff3f82cd50c4425b5251b241c2eb25653f81beb6d'}}
WRAPPED = 'U2FsdGVkX18SLxwAtUHeDUltPz/k+Ilvix/+MCPLAf+OxPbNmIPzrX1dzYdWWcbcNSZrAlC7LY4/eC0EaEoG6jOP7vpATMQMJ/QlIPRe8PPNyyW91yWmnnr1uDWNEAxF'
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LC_ALL": "C", "DEBIAN_FRONTEND": "noninteractive"}
OLD_ONLY = "Potrzebna jest oryginalna instalacja AIO VPN 1.0.0 bez aktualizatora."


def require(ok, msg=OLD_ONLY):
    if not ok:
        raise SystemExit(msg)


def local_file(name):
    fd = os.open(os.path.join(HOME, name), os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as f:
        info = os.fstat(fd)
        require(stat.S_ISREG(info.st_mode) and info.st_uid == 0 and not info.st_mode & 0o022)
        data = f.read(131073)
        require(0 < len(data) <= 131072)
        return data


def previous():
    require(os.geteuid() == 0, "Uruchom skrypt jako root na tunerze.")
    require(os.path.isdir(HOME))
    info = os.lstat(HOME)
    require(stat.S_ISDIR(info.st_mode) and info.st_uid == 0 and not info.st_mode & 0o022)
    require(not any(os.path.lexists(os.path.join(HOME, f)) for f in
                    ("channel.dat", "publisher.pub", "installer.py", "update_worker.py", "updates.py")),
            "Wtyczka ma już aktualizator. Użyj niebieskiego przycisku w AIO VPN.")
    init = local_file("__init__.py")
    require(re.findall(rb'(?m)^VERSION\s*=\s*"([^"]+)"\s*$', init) == [b"1.0.0"] and b"BUILD" not in init)
    local_file("plugin.py")
    material = local_file("control.py")
    managers = []
    for fmt, name, option in (("ipk", "opkg", "status"), ("deb", "dpkg", "-s")):
        path = shutil.which(name, path=ENV["PATH"])
        if not path:
            continue
        state = subprocess.run([path, option, PKG], cwd="/", env=ENV, stdin=subprocess.DEVNULL,
                               stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        if state.returncode:
            continue
        for record in state.stdout.decode("utf-8", "replace").split("\n\n"):
            fields = dict(x.split(": ", 1) for x in record.splitlines() if ": " in x)
            if fields.get("Package") == PKG and fields.get("Status", "").endswith(" installed"):
                require(fields.get("Version") == "1.0.0")
                managers.append((fmt, path))
    require(len(managers) == 1, "Nie udało się potwierdzić instalacji w opkg lub dpkg.")
    return managers[0], hashlib.sha256(material).hexdigest().encode("ascii") + b"\n"


def open_box(work, data, password):
    exe = shutil.which("openssl", path="/usr/bin:/bin")
    require(exe, "Brak OpenSSL. Zainstaluj openssl-bin lub openssl.")
    helptext = subprocess.run([exe, "enc", "-help"], cwd="/", env=ENV, stdin=subprocess.DEVNULL,
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=10).stdout
    args = [exe, "enc", "-aes-256-cbc", "-pbkdf2", "-iter", "100000", "-md", "sha256"]
    if b"-saltlen" in helptext:
        args += ["-saltlen", "8"]
    fd, path = tempfile.mkstemp(dir=work)
    with os.fdopen(fd, "wb") as out:
        out.write(data)
    result = subprocess.run(args + ["-d", "-in", path, "-pass", "stdin"], input=password,
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=ENV, cwd="/", timeout=45)
    require(result.returncode == 0, "Nie można potwierdzić starej instalacji. Sprawdź też wersję OpenSSL.")
    return result.stdout


class Direct(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def retrieve(item):
    size = item["encrypted_size"]
    url = BASE + item["encrypted_sha256"] + ".bin"
    client = urllib.request.build_opener(urllib.request.ProxyHandler({}), Direct(),
                                         urllib.request.HTTPSHandler(context=ssl.create_default_context()))
    req = urllib.request.Request(url, headers={"Accept-Encoding": "identity", "User-Agent": "AIO-VPN-Bridge/1"})
    end = time.monotonic() + 90
    with client.open(req, timeout=15) as result:
        require(result.getcode() == 200 and result.geturl() == url, "Nieprawidłowa odpowiedź GitHuba.")
        data = bytearray()
        while len(data) <= size:
            require(time.monotonic() < end, "Przekroczono czas pobierania.")
            chunk = result.read(min(65536, size + 1 - len(data)))
            if not chunk:
                break
            data.extend(chunk)
    require(len(data) == size and hashlib.sha256(data).hexdigest() == item["encrypted_sha256"],
            "Niekompletny lub zmieniony plik z GitHuba. Przerwano.")
    return data


def main():
    (fmt, manager), secret = previous()
    with tempfile.TemporaryDirectory(prefix="aio-vpn-start-", dir="/tmp") as work:
        key = open_box(work, base64.b64decode(WRAPPED, validate=True), secret)
        require(re.fullmatch(rb"[0-9a-f]{64}\n", key))
        print("AIO VPN 1.0.0 • AIO Team – Paweł Pawełek")
        print("Dodanie aktualizatora z GitHuba. Wersja pozostanie 1.0.0.")
        print("Nie wyłączaj tunera podczas instalacji. Profile i ustawienia zostaną zachowane.")
        if input("Pobrać i zainstalować pakiet %s? Wpisz TAK i naciśnij Enter. " % fmt.upper()).strip().upper() != "TAK":
            print("Anulowano.")
            return
        print("Pobieranie i sprawdzanie pakietu…")
        item = FILES[fmt]
        package = open_box(work, retrieve(item), key)
        require(len(package) == item["size"] and hashlib.sha256(package).hexdigest() == item["sha256"],
                "Niezgodna suma pakietu. Przerwano.")
        path = os.path.join(work, PKG + "." + fmt)
        fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_WRONLY, 0o600)
        with os.fdopen(fd, "wb") as f:
            f.write(package)
        require(previous() == ((fmt, manager), secret), "Stan wtyczki zmienił się. Przerwano.")
        args = ["--force-reinstall", "install"] if fmt == "ipk" else ["-i"]
        print("Trwa instalacja…")
        signal.signal(signal.SIGINT, signal.SIG_IGN)
        result = subprocess.run([manager] + args + [path], stdin=subprocess.DEVNULL,
                                start_new_session=True, cwd="/", env=ENV)
        require(result.returncode == 0, "Instalacja nie powiodła się. Sprawdź zależności i wolne miejsce.")
        print("Gotowe. Po zakończeniu nagrań uruchom ponownie interfejs Enigma2.")
        print("AIO VPN → niebieski przycisk → Aktualizacja z GitHuba")


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        sys.exit("Anulowano.")
    except (OSError, ValueError, subprocess.SubprocessError):
        sys.exit("Sprawdź instalację AIO VPN, wolne miejsce, internet, certyfikaty i zegar tunera.")
