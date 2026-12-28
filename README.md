# Battle Burrow – Total Mayhem

Rundenbasiertes 2D-Strategiespiel mit buddelnden Wühlern, zerstörbarer Landschaft und 45 verrückten Gegenständen. Figuren, Grafik, Musik, Welten und Texte sind eigens für dieses Spiel entstanden. Grafik und Ton werden vollständig im Code erzeugt.

**Das ganze Spiel steckt in `index.html`.** Die Datei braucht keinen Server-Code, keine Bibliotheken und lädt nichts von außen.

## Auf GitHub Pages veröffentlichen

### Schnellster Weg: nur die eine Datei

1. Auf GitHub ein neues, öffentliches Repository anlegen.
2. **Add file → Upload files** wählen, `index.html` hochladen und mit **Commit changes** bestätigen.
3. **Settings → Pages** öffnen, unter **Source** „Deploy from a branch“ wählen, Branch `main`, Ordner `/ (root)`, dann **Save**.
4. Nach etwa einer Minute läuft das Spiel unter `https://<name>.github.io/<repository>/`.

Optional, für Offline-Betrieb und Installation als App: zusätzlich `service-worker.js`, `manifest.webmanifest` und den Ordner `assets/` hochladen. Browser verlangen dafür eigene Dateien. Ohne sie läuft das Spiel genauso.

### Mit Prüfung und automatischer Veröffentlichung

1. Den gesamten Projektordner in ein Repository mit dem Branch `main` übertragen.
2. **Settings → Pages → Source** auf **GitHub Actions** stellen.
3. Bei jedem Push prüft `.github/workflows/deploy.yml` Daten und Verweise, führt die Tests aus und veröffentlicht die Seite.

## Entwickeln

| Zweck | Befehl |
| --- | --- |
| Lokal starten | `python -m http.server`, dann `http://localhost:8000/dev.html` öffnen |
| Einzeldatei bauen | `python tools/build.py` |
| Nur prüfen | `python tools/build.py --check` |
| Tests | `node tests/run-node.mjs` oder `tests/index.html` im Browser |

`index.html` wird erzeugt. Änderungen gehören in `js/`, `css/` und `data/`, danach neu bauen.

## Dokumentation

- [Benutzerhandbuch](docs/HANDBUCH.md)
- [Technische Dokumentation](docs/TECHNIK.md)
- [Funktionsübersicht, Teststand und bekannte Einschränkungen](docs/FUNKTIONEN.md)

Lizenz: [MIT](LICENSE)
