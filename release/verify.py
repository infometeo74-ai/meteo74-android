#!/usr/bin/env python3
"""Check the update channel with the same URLs and headers as the Android app."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import urllib.request

ROOT = Path(__file__).resolve().parents[1]


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise SystemExit("Redirection imprévue du service de mise à jour.")


def verify(apk):
    manifest = json.loads((ROOT / "supabase/functions/meteo74-updates/latest.json").read_text())
    config = (ROOT / "app/src/main/java/fr/meteo74/android/UpdateConfig.java").read_text()
    url = re.search(r'BASE_URL="([^"]+)"', config)[1]
    anon = re.search(r'ANON_KEY="([^"]+)"', config)[1]
    version = re.search(r'VERSION_NAME="([^"]+)"', config)[1]
    code = int(re.search(r'VERSION_CODE=(\d+)', config)[1])
    name = f"Meteo74-{version}.apk"
    if (manifest["versionName"] != version or manifest["versionCode"] != code
            or manifest["packageName"] != "fr.meteo74.android" or manifest["file"] != name
            or not re.fullmatch(r"[a-f0-9]{40}", manifest.get("sourceCommit", ""))):
        raise SystemExit("Le manifeste local ne correspond pas à la version Android.")
    package = apk.read_bytes()
    if len(package) != manifest["size"] or hashlib.sha256(package).hexdigest() != manifest["sha256"]:
        raise SystemExit("Le paquet local ne correspond pas au manifeste.")
    client = urllib.request.build_opener(NoRedirect)
    headers = {"Authorization": "Bearer " + anon, "apikey": anon, "Accept-Encoding": "identity"}

    def fetch(path, **extra):
        request = urllib.request.Request(url + "/" + path, headers={**headers, **extra})
        return client.open(request, timeout=70)

    with fetch("latest.json") as response:
        if response.status != 200 or json.loads(response.read(65536)) != manifest:
            raise SystemExit("Le manifeste en ligne diffère du manifeste local.")
    print(f"Manifeste vérifié pour {version} ({code}).", flush=True)
    with fetch(name) as response:
        if response.status != 200 or response.read(len(package) + 1) != package:
            raise SystemExit("Le téléchargement complet diffère du paquet signé.")
    print(f"APK vérifié, {len(package)} octets, SHA-256 {manifest['sha256']}.", flush=True)
    start = len(package) - 8192
    with fetch(name, Range=f"bytes={start}-") as response:
        if (response.status != 206
                or response.headers.get("Content-Range") != f"bytes {start}-{len(package)-1}/{len(package)}"
                or response.read(8193) != package[start:]):
            raise SystemExit("La reprise du téléchargement a échoué.")
    print("Reprise du téléchargement vérifiée.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("apk", type=Path, nargs="?",
                        default=ROOT / "app/build/outputs/apk/release/app-release.apk")
    verify(parser.parse_args().apk)
