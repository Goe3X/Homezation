# Homezation

Gemeinsame Haushalts-App: Einkaufsliste, Vorratskammer, Rezepte und Essensplan, später Aufgaben und Ausgaben.
Statische Web-App auf GitHub Pages, Daten in Supabase.

## Funktionen

- Anmeldung mit E-Mail und Passwort
- Als App mit eigenem Icon zum Home-Bildschirm hinzufügbar
- Gemeinsame Einkaufsliste mit Live-Sync
- Menge mit Einheit (Stk, Pkg, g, kg, ml, l)
- Nachfrage bei doppelten Artikeln: Mengen addieren (mit Umrechnung) oder ersetzen; bei anderem Geschäft wird gefragt
- Gruppierung nach Geschäft und Kategorie
- "Zuletzt gekauft" zum erneuten Hinzufügen
- Artikel bearbeiten (Namen antippen)
- Neues Passwort setzen über den Link aus der Zurücksetzen-E-Mail
- Einkaufsmodus: Artikel eines Geschäfts samt "Egal wo" abhaken
- Einkaufswagen je Geschäft: Abgehaktes bleibt dort bis "Bezahlt"
- Vorratskammer: Gekauftes wird zugebucht, Bestand von Hand korrigierbar
- Nachfrage, wenn etwas auf die Liste soll, das noch im Vorrat ist
- Artikelstamm: Einheit, Kategorie, Geschäft und Packungsgröße je Artikel
- Rezepte: Zutaten mit dem Vorrat vergleichen und Fehlendes auf die Einkaufsliste setzen
- "Nächste Tage": je Tag, welches Frische wo zu besorgen ist
- Rezepte in der App anlegen, bearbeiten und löschen
- Kochmodus: Zutaten abhaken, Schritt für Schritt kochen, dabei direkt ändern
- Kochbuch für alle Haushalte: Admins nehmen Rezepte auf, jeder Haushalt holt sich eine Kopie
- "Gekocht": verbrauchte Zutaten vom Vorrat abbuchen
- Essensplan: Gerichte je Tag wählen und das Fehlende der Woche auf die Einkaufsliste setzen
- Rezepte nach Kategorien, mit Filtern für vegetarisch und schnell
- Ohne Netz: alles ansehen, Einkaufsliste ändern; gesendet wird, sobald wieder Netz da ist
- Portionen je Tag in halben Schritten, Mengen werden umgerechnet
- Planänderung: Zutaten wieder von der Liste nehmen
- Frischeeinkauf: Frisches erst am Kochtag (oder am Tag davor) besorgen
- Einstellungen: Haushalt und Mitglieder, Tag des Wocheneinkaufs, Zeitpunkt und Artikel für Frisches

## Aufbau

```
index.html            Rahmen und Anmeldung
style.css             Gestaltung
config.js             Supabase-URL und Publishable Key
manifest.webmanifest  Name und Icon für den Home-Bildschirm
icons/                App-Icon
js/app.js             Start, verbindet Anmeldung und Ansichten
js/auth.js            Anmelden und Abmelden
js/db.js              alle Zugriffe auf Supabase
js/ui.js              Helfer für die Oberfläche, hängt Ansichten ein
js/version.js         Versionsnummer, bei jeder Änderung erhöhen
js/mengen.js          Umrechnen und Addieren von Mengen
js/zutaten.js         Zutaten vergleichen und auf die Liste setzen
js/views/einkauf.js   Ansicht Einkaufsliste
js/views/vorrat.js    Ansicht Vorratskammer
js/views/plan.js      Ansicht Essensplan
js/views/einstellungen.js  Ansicht Einstellungen
js/views/rezeptform.js     Formular zum Anlegen und Ändern eines Rezepts
js/views/rezepte.js   Ansicht Rezepte
js/views/kochmodus.js      Kochmodus (aus Rezept und Essensplan)
js/views/tage.js           Übersicht "Nächste Tage" (aus der Einkaufsliste)
supabase/             Migrationen, Setup und Datenbanktests
tests/                Tests für Mengenrechnung und Oberfläche
```

Regel: Nur `js/db.js` spricht mit Supabase. Jede neue Ansicht bekommt eine
eigene Datei in `js/views/` mit ihrem HTML und ihren Dialogen und einen Eintrag
in `js/app.js`. `index.html` bleibt dabei unverändert.

## Einrichtung

1. Supabase-Projekt in einer EU-Region anlegen.
2. Unter Authentication die Registrierung ausschalten und die Benutzer anlegen.
3. Die Dateien in `supabase/migrations/` der Reihe nach im SQL Editor ausführen.
4. `supabase/tests/rls_test.sql` und `vorrat_test.sql`, `plan_test.sql`, `kochbuch_test.sql`, `rezept_test.sql` ausführen. Ohne Fehlermeldung ist der Test bestanden.
5. `supabase/setup_haushalt.sql` mit den eigenen Adressen ausführen.
   Für die Kochbuch-Pflege den Admin eintragen:
   `insert into private.admins select id from auth.users where email = '<adresse>';`
6. URL und Publishable Key in `config.js` eintragen.
7. GitHub Pages aktivieren: Branch `main`, Ordner `/ (root)`.

## Sicherheit

Der Publishable Key in `config.js` darf öffentlich sein. Den Zugriff regelt die
Row Level Security: Daten sieht nur, wer Mitglied des Haushalts ist.

Nie committen: Service-Role- bzw. Secret-Key, Passwörter, E-Mail-Adressen.

## Lokal testen

```
python3 -m http.server 8000
```

Danach `http://localhost:8000` öffnen. Die App arbeitet dabei mit den echten Daten.

Automatische Tests und Projektstand: siehe [UEBERGABE.md](UEBERGABE.md).

## Geplant

Siehe [BACKLOG.md](BACKLOG.md).
