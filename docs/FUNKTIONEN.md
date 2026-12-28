# Funktionen, Teststand und Einschränkungen

## Umfang

- 15 Welten mit eigener Optik, Musik und Besonderheit, dazu 7 freischaltbare Karten und ein Generator mit 9 Reglern und wählbarer Geländeform
- 45 Gegenstände in 4 Kategorien, vollständig über JSON beschrieben
- 2 bis 8 Teams mit 1 bis 8 Figuren, Bündnisse, 6 KI-Stufen, mehrere KI-Strategien
- 12 Spielmodi, dazu Kampagne (50 + 4 Missionen), Turnier, Sandbox und Onlinepartie
- 58 Erfolge, Statistiken, Wiederholungen, Spielstände, Sicherung als Datei
- Karteneditor, Teameditor, Mod-Schnittstelle, 11 einzeln schaltbare Ereignisse
- Tastatur, Maus, Touch und Gamepad, vier Grafikstufen plus Automatik
- Offline-Betrieb und Installation als App (mit den Zusatzdateien)

## Teststand

Geprüft im Chromium-basierten Browser der Entwicklungsumgebung unter Windows:

| Bereich | Ergebnis |
| --- | --- |
| Automatische Tests (27) | alle bestanden, darunter komplette KI-Partien in allen 15 Welten und der Start aller Missionen |
| Alle 45 Gegenstände mit Darstellung und Ton | ohne Fehler ausgeführt |
| Menüs, Editor, Sandbox, Turnier, Kampagne, Ergebnis | durchgespielt bzw. angesehen |
| Wiederholung | Endzustand identisch mit der Originalpartie |
| WebRTC | zwei Instanzen auf demselben Rechner: Verbindung, Züge beider Seiten, Abgleich nach Abweichung, KI-Übernahme bei Abbruch |
| Offline-Betrieb | Neustart bei abgeschaltetem Server erfolgreich |
| Handyformat | Darstellung in 375 × 812 und 760 × 360 geprüft |

**Nicht geprüft:**

- Firefox, Safari und echte Mobilgeräte
- echte Fingerbedienung und Gamepads
- WebRTC zwischen zwei Geräten oder über das Internet und mit mehr als zwei Instanzen
- der GitHub-Workflow und der Testlauf in Node
- 60 Bilder pro Sekunde: Das Testfenster lief gedrosselt. Gemessen wurde nur die Rechenzeit von rund 1 ms je Bild bei mittlerer Qualität, ohne die Arbeit der Grafikkarte
- Klang und Musik nach Gehör, denn geprüft wurde nur, dass sie fehlerfrei laufen
- ob jede Mission und jede Aufgabe in „Geschicklichkeit“ und „Physikrätsel“ mit drei Sternen lösbar und fair ausbalanciert ist

## Bekannte Einschränkungen

- Online ohne STUN-Server meist nur im selben Netzwerk. Strenge Firewalls verhindern die Verbindung auch mit STUN, denn ein Vermittlungsserver (TURN) ist nicht vorgesehen.
- Der Gastgeber muss sein Fenster im Vordergrund lassen, weil Browser Hintergrundseiten anhalten.
- Wiederholungen und Spielstände können nach einem Spielupdate mit geänderter Physik oder geänderten Gegenständen abweichen.
- Turnierpartien ohne eigene Beteiligung werden nach Spielstärke ausgelost, nicht ausgespielt.
- Die Stimmen sind Fantasielaute, die Sprüche erscheinen als Text. Das Spiel gibt es nur auf Deutsch.
