# Technische Dokumentation

## Aufbau

| Ordner | Inhalt |
| --- | --- |
| `js/engine` | Simulation (`game.js`), Partie und Aufzeichnung (`match.js`), Eingabe, Speicherung, Daten, Hilfsfunktionen |
| `js/terrain` | Materialraster mit Zerstörung und Abbruch, Kartengenerator |
| `js/physics`, `js/entities` | Körperphysik, Figuren, Objekte und Geschosse |
| `js/ai` | Planung (`think.js`), Web Worker, Umsetzung in Eingaben |
| `js/rendering` | Kamera, Hintergrund, Gelände, Figuren, Symbole, Partikel, Licht, Wasser, Wetter |
| `js/audio` | Synthese von Musik, Effekten, Stimmen und Umgebung |
| `js/ui`, `js/editor` | Menüs, Spielanzeige, Karteneditor, Sandbox |
| `js/campaign`, `js/multiplayer` | Missionsaufbau und Wertung, WebRTC |
| `data` | Gegenstände, Welten, Modi, Missionen, Erfolge als JSON |
| `tools/build.py` | Bündelt alles zu `index.html` und erzeugt Service Worker, Manifest und Icons |

## Grundprinzipien

**Deterministische Simulation.** `Game` rechnet in festen 60 Schritten pro Sekunde, kennt weder DOM noch Uhrzeit und nutzt einen Zufallsgenerator mit Startwert. Der Zustand ist reines JSON plus Geländeraster. Darauf beruhen Spielstände, Wiederholungen, Rückgängig in der Sandbox und der Netzwerkmodus.

**Eine Eingabeform für alle.** Mensch, KI, Netz und Wiederholung liefern `{b, a, c}`: Tastenbits, Zielwinkel, Befehle. Die KI hat keine Sonderrechte.

**Darstellung über Ereignisse.** Die Simulation meldet Ereignisse (`boom`, `hurt`, `ko` …). Grafik, Ton, Anzeige und Statistik hören zu und verändern den Zustand nicht.

**Gelände.** Ein Byte Material und ein Byte Klecks pro Pixel, gezeichnet in Blöcken von 128 × 128. Nur veränderte Blöcke werden neu berechnet. Abgetrennte Stücke findet eine Flächenfüllung.

**KI.** `think()` simuliert Flugbahnen mit derselben Physik, bewertet Schaden, Eigentreffer und Wassernähe und fügt je nach Stufe einen Zielfehler hinzu. Sie läuft im Worker, ersatzweise im Hauptthread.

**Netz.** Der Gastgeber ist maßgeblich, sammelt Eingaben und verteilt sie in Paketen. Alle zwei Sekunden werden Prüfsummen verglichen, bei Abweichung wird der komplette Zustand übertragen. Bricht eine Verbindung ab, übernimmt die KI das Team.

**Speicherung.** Profil und Einstellungen in LocalStorage, Karten, Wiederholungen, Spielstände und Szenarien in IndexedDB.

## Bündelung

`tools/build.py` sortiert die Module nach Abhängigkeit und verpackt jedes in einen Funktionsblock. Unterstützt werden nur `import { a, b as c } from '…'` sowie `export const|let|function|class`. Zirkuläre Importe brechen den Bau ab. Der KI-Worker liegt als Text in der Seite und startet über eine Blob-Adresse.

## Mods

Unter **Einstellungen → Mod laden** lässt sich eine JSON-Datei einlesen. Sie ändert vorhandene Einträge oder ergänzt neue. `base` nennt die Vorlage:

```json
{
  "items": [
    { "id": "superball", "base": "huepfball", "name": "Superball", "desc": "Springt fast ewig.", "ammo": 3, "proj": { "bounce": 0.95 }, "fx": { "r": 60, "dmg": 55 } }
  ],
  "worlds": [
    { "id": "nachtalpen", "base": "alpen", "name": "Nachtalpen", "dark": 0.4 }
  ]
}
```

Die Felder stehen in `data/items.json` und `data/maps.json`. Mods enthalten nur Daten, keinen ausführbaren Code. Für eine Onlinepartie müssen alle dieselben Mods geladen haben.

## Fehlersuche

Die Debug-Anzeige (Einstellungen) zeigt Bildrate, Rechenzeit, KI-Dauer, Objekte und Netzabgleich. In der Konsole liegt die Anwendung unter `BB`.
