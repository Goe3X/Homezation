# Übergabe

Für einen neuen Chat oder eine neue Person: Stand, Entscheidungen und Arbeitsweise.
Zuerst diese Datei lesen, dann `README.md` (Aufbau) und `BACKLOG.md` (offene Punkte).

Das Repository ist öffentlich: keine Passwörter, Secret-Keys, E-Mail-Adressen
oder Namen aus den Daten hier eintragen.

## Stand (02.01.2027)

- Version 0.23: Einkaufsliste, Vorratskammer, Rezepte mit Kochbuch, Essensplan, Einstellungen
- Datenbank: Supabase-Projekt "Homezation" (EU, `qksygeublzzgsyxnptyy`), Migrationen 001 bis 013 eingespielt
- Live: https://goe3x.github.io/Homezation/
- Genutzt von zwei Personen im Haushalt "Zuhause"; dazu "Testhaushalt" mit einem
  Testbenutzer. Zuordnung: Tabelle mitglieder (user_id, haushalt_id), je Benutzer
  ein Haushalt
- 19 Rezepte in der Datenbank, alle auch im Kochbuch
- Andere Supabase-Projekte im selben Konto nicht anfassen

## Arbeitsweise

- Sprache Deutsch, kurze Antworten (Nutzung am iPhone)
- Schrittweise bauen, jeden Schritt testen lassen
- Geänderte Dateien einzeln als Dateien senden (kein ZIP, kein Code im Chat),
  darüber das Verzeichnis im Repository nennen
- Commit und Push macht der Besitzer selbst mit Working Copy
- Zu jeder Fassung ein Commit-Kommentar zum Kopieren: Betreff (max. 50 Zeichen)
  und erweiterter Kommentar, getrennt
- Bei jeder Änderung an der App `js/version.js` erhöhen (nicht bei reinen
  Datenbank- oder Doku-Änderungen)
- HTML und Dialoge einer Ansicht stehen in ihrer Datei in `js/views/`,
  nicht in `index.html`
- Schemaänderungen als neue Datei in `supabase/migrations/`

## Entscheidungen

### Grundlegend
- Neues Konzept statt der früheren React-Einkaufsliste; ohne Build-Schritt
- "Haushalt" umfasst Einkauf, später Aufgaben und Ausgaben
- Ausgaben nur als Überblick, keine Abrechnung
- Aufgaben abwechselnd, können übernommen werden
- Essensvorschläge nur aus eigenen Rezepten, keine KI

### Einkauf
- Gruppiert nach Geschäft, dann Kategorie
- Bearbeiten durch Antippen des Namens (kein Stift-Symbol)
- Einkaufsmodus je Geschäft zeigt auch "Egal wo"
- Abgehaktes liegt im Wagen, bis "Bezahlt"
- Doppelter Artikel: nachfragen (addieren oder ersetzen), umrechnen wo möglich;
  das Geschäft ändert sich nie ungefragt

### Vorrat
- Genaue Mengen, gespeichert in Stk, Pkg, g oder ml
- Gekauftes wird automatisch zugebucht (Datenbank-Trigger)
- Steht etwas noch im Vorrat, wird vor dem Setzen auf die Liste gefragt

### Rezepte
- EL, TL, Prise, ohne Menge sowie Zehen, Zweige, Stiele, Scheiben, Blätter:
  nur prüfen, ob vorhanden
- "nach Geschmack" ist nicht vorausgewählt, ebenso was schon auf der Liste steht
- Fleisch wird auf Wunsch durch vegetarischen Ersatz ersetzt (Hack, Filet, Chicken);
  Fisch bleibt. Lachspäckchen ohne Bacon
- "Gekocht" zeigt vorher, was abgebucht wird (einzeln abwählbar); nur messbare
  Mengen, höchstens bis null; EL, TL und Gewürze bleiben unverändert

### Essensplan
- Sieben Tage ab heute, blätterbar; je Tag ein Rezept oder ein eigener Text
- Auswahl sortiert nach Vorrat: was am wenigsten fehlt, steht oben
- "Fehlendes auf die Einkaufsliste" zählt die Gerichte der Woche zusammen;
  steht ein Artikel schon mit kleinerer Menge auf der Liste, wird aufgestockt
- "Gekocht" bei einem Rezept hakt den heutigen Eintrag ab; er zählt dann nicht mehr
- Rezepte haben eine Kategorie (Nudeln, Fisch, Pfanne, Eintopf & Curry, Aus dem Ofen,
  Süßes & Frühstück), "vegetarisch" und eine Gesamtdauer in Minuten; Filter
  "Vegetarisch" und "Bis 30 Min.". Beim Anlegen neuer Rezepte per SQL mit setzen
  (in der App noch nicht änderbar)
- Offline: sw.js hält die App-Dateien (erst Netz, dann Speicher), js/db.js den letzten
  Datenstand in localStorage. Neue JS-Dateien in sw.js eintragen (tests/offline_test.py
  prüft das). Ab 0.19 werden Änderungen an artikel und produkte ohne Netz gemerkt und
  der Reihe nach gesendet: die spätere Übertragung gewinnt, Gelöschtes bleibt gelöscht,
  gleichnamige neue Artikel werden zusammengeführt (Menge wird ersetzt, nicht addiert).
  Vorrat, Plan, Einstellungen, neue Geschäfte und Kategorien nur mit Netz
- Portionen je Tag in halben Schritten (0,5 bis 12), Vorgabe laut Rezept; Wochenliste,
  "Frisch für heute", Rücknahme und "Gekocht" rechnen damit. Im Rezept selbst
  wählbar, vorbelegt mit dem heutigen Planwert. Weniger Portionen: nachfragen, was
  von der Liste soll; mehr: "Fehlendes auf die Einkaufsliste" stockt auf
- Gericht getauscht oder entfernt: nachfragen und nur den Anteil von der Liste
  nehmen, den der Plan-Knopf gesetzt hat; Wagen und selbst Eingetragenes bleiben

### Einstellungen
- In der Datenbank (Tabelle `einstellungen`), gelten für den Haushalt; Zahnrad oben
- Einkaufstag: Beginn der Planwoche

### Frischeeinkauf
- Haken "Frisch kaufen" je Artikel (Artikeldialog oder Einstellungen); leer gilt
  die Kategorie ("Obst & Gemüse", "Fleisch & Fisch"). Bewusst ein Haken, keine
  Haltbarkeit in Tagen
- Wochenknopf im Plan lässt Frisches weg (einzeln zuschaltbar)
- In der Einkaufsliste erscheint "Frisch für heute"; Einstellung "am Tag davor"
  nimmt auch die Gerichte von morgen

### Als Nächstes gewünscht
- Kochmodus: Rezept aus der Wochenansicht öffnen und damit kochen
- Tagesübersicht (erst nach Alltagstest von 0.14): in "Einkauf" umschalten auf
  "Nächste Tage"; je Tag mit Einkauf nach Geschäft, aus dem Essensplan, Vorrat
  abgezogen; am Einkaufstag Haltbares, am Kochtag bzw. davor Frisches; Artikel
  ohne Datum bei heute; spätere Tage nur Vorschau. Noch offen: ob spätere Tage
  schon abgehakt werden können

## Grundkonzept: mehrere Haushalte (Stufe 1 fertig: supabase/neuer_haushalt.sql) und Kochbuch (gebaut)

Anlass: Freunde möchten die App nutzen. Die Trennung je Haushalt (`haushalt_id`,
Row Level Security) ist schon vorhanden.

- Stufe 1: Admin legt die Benutzer im Supabase-Dashboard an, ein SQL-Skript
  erstellt Haushalt, Mitgliedschaften, Standard-Kategorien (inklusive Haken
  "frisch") und Geschäfte. Vorher die Trennung mit zwei Haushalten testen
- Stufe 2 (erst wenn sich Stufe 1 bewährt): Registrierung, "Haushalt anlegen"
  (an einen vom Admin vergebenen Code gebunden) oder "Code eingeben"; eigener
  Mailversand (SMTP), Konto und Daten löschen, Datenschutzhinweis
- Kochbuch (seit 0.15, Umschaltung "Unsere | Kochbuch"; Admins stehen in
  `private.admins`, Eintrag per SQL): eigener Bereich ohne Haushalt; alle Angemeldeten lesen, nur Admins
  ändern (in der Datenbank geprüft). Admin übernimmt ein Rezept seines Haushalts
  ins Kochbuch; ein Haushalt holt sich eine Kopie (kein Verknüpfen), fehlende
  Produkte werden angelegt. Spätere Korrekturen erreichen Kopien nicht
- Anleitungen aus fremden Quellen nur in eigenen Worten weitergeben
- Freunden sagen, dass der Betreiber im Dashboard ihre Daten sehen kann

## Offen

- Zubereitung unvollständig: "Wikingertopf" und "Paneer Korma"
  (die PDFs waren abgeschnitten, Screenshots fehlen noch)
- Prüfen, ob in Supabase die Registrierung ausgeschaltet ist
  (Authentication, "Allow new users to sign up")
- Prüfen, ob Site URL und Redirect URL auf die Live-Adresse zeigen
- Angeboten, noch nicht entschieden: Rezepte in der App bearbeiten (Backlog 13),
  ausführlichere Code-Kommentare

## Rezept erfassen (ohne App)

Vom Besitzer als PDF oder Link geschickt, per SQL eingetragen:

1. Fehlende Artikel in `produkte` anlegen (Name je Haushalt eindeutig, ohne
   Groß/Klein). Vorhandene Namen wiederverwenden.
2. `rezepte`: name, portionen, anleitung. Anleitung in eigenen, knappen Worten,
   am Ende "Ca. N Minuten. Quelle: <url>" (die App macht daraus den Link).
3. `rezept_zutaten`: anzahl, einheit (Stk, Pkg, g, kg, ml, l, EL, TL, Prise
   oder leer), hinweis.
4. Anzahl der Zutaten mit der Vorlage vergleichen.

`produkte.einheit` erlaubt nur Stk, Pkg, g, kg, ml, l oder leer.

## Tests

```
node tests/mengen.test.mjs
python3 tests/ui_test.py
```

Datenbank lokal (PostgreSQL 16, leere Datenbank): `tests/stub.sql`, dann alle
Migrationen der Reihe nach, dann `supabase/tests/rls_test.sql` und
`vorrat_test.sql`, `plan_test.sql` und `kochbuch_test.sql`.
