# OUROBOROS
[zurzeit deaktiviert]

![OUROBOROS – Projektvorschau](ouroboros-preview.png)

# OUROBOROS VERWALTUNG

Internes Verwaltungssystem für eine fiktive Organisation in Los Santos. React, TypeScript, Express, PostgreSQL und Prisma; deutsche Oberfläche in Schwarz und Gold. Alle Geschäftsdaten werden auf dem Server gespeichert. Es gibt keine öffentliche Registrierung und keine lokale Ersatzdatenbank.

## Enthaltene Bereiche

- **Warden:** Routenakten, Familien, Zivilisten, Kontakte, Abmachungen und Aufgaben.
- **Money Taker:** Wochenabgaben mit Teilzahlungen, Wochenübernahme, Sanktionen, frei pflegbarer Sanktionskatalog und Aufgaben.
- **Leadership:** Mitglieder, erweiterbare Fraktionsakten, Kontakte, Geschäfte, Beziehungen, Routenverknüpfungen, Beschlüsse, Besprechungen, Hinweise und Zugangsverwaltung.
- **System:** geschützte Bilder und PDF-Dokumente, Bildbetrachter mit Vollbild/5× Zoom/Pan, Suche, Filter, Pagination, unveränderlicher Verlauf, persönliche Passwörter und Einstellungen.

Jeder Account gehört einer Person. Rang 8 und 9 erhalten beide operativen Verwaltungsbereiche. Rang 10–12 erhalten alle Rechte. Alle Ränge sehen den Mitgliederbereich und den Allgemein-Chat. Rang 1–7 lesen die Mitgliederinformationen; ab Rang 8 können diese verwaltet werden. Leadership kann gezielte operative Zusatzfreigaben vergeben. Das Backend prüft jede Berechtigung unabhängig von der Navigation.

## Nachrichten und Mitgliederbereich

Die fünf festen Chats sind **Allgemein**, **Leitung**, **Leadership**, **Routenverwaltung** und **Sanktionen**. Allgemein steht allen aktiven Accounts offen, Leitung den Rängen 8–12 und Leadership den Rängen 10–12. Die beiden Fachchats verwenden `routes.view` bzw. `sanctions.view`, einschließlich vorhandener Zusatzfreigaben. Nachrichten liegen mit User-Beziehung in PostgreSQL; die Ansicht aktualisiert sich alle fünf Sekunden und lädt ältere Nachrichten seitenweise. Normale Nachrichten erzeugen keine globalen Audit-Einträge.

Der **Mitgliederbereich** enthält Regelwerk, Sanktionsliste, Fahrzeuge, Anwesen und Konzept. `memberInfo.view` gilt für Rang 1–12, `memberInfo.manage` ausschließlich für Rang 8–12. Die zentralen Rechte schützen auch direkte API-Aufrufe und Uploads. Entwürfe und inaktive Regeln/Konzepte bleiben für reine Leser unsichtbar. Fahrzeug- und Anwesenbilder verwenden den bestehenden privaten Upload und Bildbetrachter. Konzeptlinks akzeptieren ausschließlich HTTP/HTTPS ohne eingebettete Zugangsdaten und öffnen sich in einem neuen Tab.

Die Sanktionsliste zeigt aktive Einträge des bestehenden Katalogs; interne Katalognotizen und persönliche Sanktionen werden dort nicht ausgegeben. Änderungen an Mitgliederinformationen werden im bestehenden Audit Log protokolliert. Regeln und sonstige Inhalte werden von berechtigten Mitgliedern selbst angelegt; es gibt keine vorgegebenen Beispielinhalte in der Anwendungsdatenbank.

Migration `202609220003_chat_member_info` ergänzt die Tabellen, Rechte und festen Chats ohne bestehende Fachdaten zu ersetzen. Der Seed bleibt wiederholbar. Die Routenübersicht lädt ausschließlich Warden-Kennzahlen, Aufgaben, Aktivitäten und zuletzt bearbeitete Routen. Prüfdetails zum Änderungsauftrag stehen in [docs/UPDATE_CHAT_MEMBER_INFO.md](docs/UPDATE_CHAT_MEMBER_INFO.md).

## Voraussetzungen

- Node.js **22 ab 22.12** oder Node.js 24, npm 10 oder neuer.
- PostgreSQL **17**, alternativ Docker mit Compose v2.
- Ein moderner Browser. Für automatisierte Browserprüfungen Chromium bzw. ein Chromium-Browser.
- Für öffentliche Bereitstellung: HTTPS-Reverse-Proxy, persistenter Speicher und regelmäßige Backups.

Die portable Windows-Entwicklungsumgebung in `.tools/` und `.runtime/` gehört nur zu diesem lokalen Arbeitsplatz. Diese Verzeichnisse werden weder eingecheckt noch ins Docker-Image kopiert.

## Installation

```sh
npm ci
cp .env.example .env
```

PowerShell verwendet stattdessen `Copy-Item .env.example .env`. Eine bestehende `.env` nicht überschreiben.

Konfiguriere folgende Werte:

| Variable                                            | Bedeutung                                                                                          |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                      | PostgreSQL-Verbindung der Anwendung, mit URL-kodiertem Passwort                                    |
| `TEST_DATABASE_URL`                                 | **Separate** Testdatenbank; ihr Name muss auf `_test` enden                                        |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Zugang für Docker Compose                                                                          |
| `SESSION_SECRET`                                    | Mindestens 32 zufällige Zeichen; z. B. 32 zufällige Bytes als Hex                                  |
| `CLIENT_URL`                                        | Exakter Browser-Origin, lokal `http://localhost:5173`, öffentlich `https://verwaltung.example.org` |
| `PORT`                                              | Backend-Port, standardmäßig `3001`                                                                 |
| `HOST`                                              | Optional; Development bindet an `127.0.0.1`, Production an `0.0.0.0`                               |
| `NODE_ENV`                                          | `development`, `test` oder `production`                                                            |
| `INITIAL_ADMIN_NAME`                                | IC-Name der ersten Führungsperson                                                                  |
| `INITIAL_ADMIN_PASSWORD`                            | Nur für die Ersteinrichtung, mindestens 12 Zeichen                                                 |
| `UPLOAD_DIR`                                        | Privater Dateispeicher, standardmäßig `server/uploads`                                             |
| `TRUST_PROXY`                                       | Zahl vertrauenswürdiger Proxy-Hops; lokal `0`, Compose mit einem Reverse-Proxy `1`                 |

Zufälliges Geheimnis erzeugen:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Keine echten Geheimnisse in Versionsverwaltung, Tickets oder öffentliche Protokolle übernehmen. `.env` ist ausgeschlossen.

## Datenbank, Migration und Seed

Für Docker zunächst `POSTGRES_PASSWORD` setzen und die Verbindung in `DATABASE_URL` dazu passend konfigurieren:

```sh
docker compose up -d db
npm run generate
npm run db:migrate
npm run db:seed
```

Die Migrationen legen sämtliche Tabellen, Foreign Keys, Indizes, Zahlungsbedingungen und den Schutz gegen Änderungen bestehender Audit-Einträge an. `migrate deploy` ist wiederholbar und wendet nur fehlende Migrationen an. Für eine neue Schemaänderung eine zusätzliche Migration erstellen; bereits angewendete Migrationen nicht verändern.

Der Seed legt die zwölf vorgegebenen Ränge, ihre Rechte und die sechzehn Fraktionen einschließlich der **unveränderten Führungseinträge aus der Ausgangsliste** an. Ein Marker verhindert, dass umbenannte Fraktionen erneut als Duplikate angelegt werden. Wiederholtes Seeden überschreibt keine später bearbeiteten Fraktionsangaben. Es entstehen keine erfundenen Mitglieder, Zahlungen oder Sanktionen.

Nur wenn noch kein Account existiert, wird `INITIAL_ADMIN_NAME` mit Rang 12 angelegt. Es gibt kein Standardpasswort. Bei der ersten Anmeldung ist ein Passwortwechsel erforderlich. Danach `INITIAL_ADMIN_PASSWORD` aus der Umgebung entfernen. Weitere Accounts entstehen unter **Leadership → Benutzerverwaltung → Neuer Zugang**. Generierte Passwörter werden ausschließlich einmalig in der Antwort angezeigt; gespeichert wird nur der Argon2id-Hash.

Für den ersten lokalen Zugang ist **Jordann Blackwood** vorgesehen. Sein Passwort ist weder im Repository noch in dieser README hinterlegt.

Jordann Blackwoods Zugang ist als geschützter Administrator mit Rang 12 eingerichtet. Andere Benutzer können ihn weder bearbeiten noch sperren, sein Passwort zurücksetzen, seine Sitzungen beenden oder seine Berechtigungen ändern. Der Schutz ist am Konto gespeichert und kann über die API nicht geändert werden. Eigene Passwortänderungen und Abmelden bleiben möglich.

## Development

```sh
npm run dev
```

Öffne **http://localhost:5173**. Vite leitet `/api` an das Backend auf Port 3001 weiter. `CLIENT_URL` muss exakt diesem Origin entsprechen: `localhost` und `127.0.0.1` sind unterschiedliche Origins.

Auf diesem Windows-Arbeitsplatz sind Node und PostgreSQL portabel installiert. Falls Node nicht im PATH liegt:

```powershell
$env:Path = (Join-Path $PWD '.tools\node-v22.23.2-win-x64') + ';' + $env:Path
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-local.ps1
npm.cmd run dev
```

`setup-local.ps1` arbeitet ausschließlich unter dem Projektordner, erhält vorhandene Daten und startet PostgreSQL auf `127.0.0.1:55432`. Es installiert keinen Windows-Dienst. Es setzt die bereits vorbereiteten PostgreSQL-Binaries unter `.tools/postgres-win/pgsql/bin` voraus.

Alternativ startet `scripts/start-local.ps1` Backend und Frontend im Hintergrund. `scripts/stop-local.ps1` beendet die von diesem Projekt gestarteten Anwendungsprozesse. PostgreSQL wird separat mit `pg_ctl -D .runtime/pgdata -m fast stop` sauber beendet.

## Build und Production

```sh
npm run typecheck
npm run lint
npm run build
npm run db:migrate
npm run db:seed
npm start
```

Das gebaute Backend liefert den Client direkt aus `client/dist`. In Production `NODE_ENV=production`, einen zufälligen `SESSION_SECRET` und eine HTTPS-Adresse als `CLIENT_URL` setzen. Sichere Cookies erfordern den Zugriff über HTTPS. Der Proxy muss den ursprünglichen Host und das ursprüngliche Protokoll korrekt weiterreichen. Der Backend-Port bleibt nur intern erreichbar.

### Vollständiger Compose-Betrieb

```sh
docker compose --profile app up -d --build
docker compose logs -f app
```

Compose wartet auf PostgreSQL, führt Migration und Seed aus und startet anschließend die Anwendung. Die Datenbank und Uploads liegen in persistenten Volumes. Die Anwendung läuft als unprivilegierter Benutzer. Ein externer Reverse-Proxy übernimmt TLS und leitet auf `127.0.0.1:3001` weiter. `TRUST_PROXY=1` setzt genau diesen einen vertrauenswürdigen Proxy voraus.

`CLIENT_URL` muss auf die öffentliche HTTPS-Adresse zeigen. Nicht mit `NODE_ENV=production` direkt über unverschlüsseltes HTTP anmelden. Nach erfolgreichem Bootstrap das Initialpasswort aus `.env` entfernen und den App-Container neu erstellen. Für Updates zuerst ein Backup erstellen, anschließend `docker compose --profile app up -d --build` ausführen.

Diese Architektur sieht einen Anwendungsprozess vor. Vor horizontaler Skalierung müssen Rate-Limits einen gemeinsamen Store und Uploads einen gemeinsamen privaten Objektspeicher verwenden.

## Automatisierte Prüfungen

Die Tests verlangen ausdrücklich eine separate PostgreSQL-Datenbank mit dem Namenssuffix `_test`. Integrationstests und Browserprüfungen setzen **diese Datenbank vollständig zurück**. Sie dürfen nicht parallel gegeneinander laufen. Niemals produktive Daten in die Testdatenbank übernehmen.

Eine leere Testdatenbank mit dem PostgreSQL-Werkzeug `createdb` oder über Docker anlegen:

```sh
docker compose exec db createdb -U ouroboros ouroboros_test
npm test
```

`npm test` wendet zuerst die Migrationen auf `TEST_DATABASE_URL` an und prüft danach die echten API-/Datenbankabläufe: Bootstrap, Argon2, Login, CSRF, deaktivierte Accounts, alle Ränge 1–12, Konten, Referenzen, CRUD, Zahlungen, Wochenwechsel, Audit-Transaktionen, Dateiprüfung, Download-Rechte und Sessions.

Browserprüfungen:

```sh
npm run build
npx playwright install chromium
npm run test:e2e
```

Die Browserprüfung startet einen eigenen Server auf Port 3101 und verwendet den gebauten Client. Sie prüft echte Oberflächenabläufe einschließlich Erstlogin, Kontenerstellung, Pflichtfeldern, Zuordnungen, Sanktionskatalog, Zahlungen, Bildzoom, Navigation, Fehlerzuständen und Tablet-/Mobilansicht. Für einen vorhandenen Chromium-Browser kann `BROWSER_EXECUTABLE` dessen vollständigen Pfad enthalten. Lokal wurde Brave verwendet. Screenshots liegen unter `.runtime/screenshots`, Fehlerberichte unter `test-results`.

Die CI-Konfiguration unter `.github/workflows/verify.yml` enthält dieselben Prüfungen mit PostgreSQL und Chromium. Ein lokaler Testlauf ist keine Bestätigung eines ausgeführten CI- oder Docker-Laufs; die tatsächlich ausgeführten Prüfungen stehen in `docs/VERIFICATION.md`.

## Dateien und Bildbetrachter

Unter **Routen → + Route** lassen sich Routenname, optionaler Standort, mehrere Bilder und eine Notiz gemeinsam eintragen. Status und Beschreibung bleiben unter **Weitere Angaben** verfügbar. Die Übersicht zeigt große Bildkarten mit direktem Bearbeiten und Löschen; ein Klick auf das Bild öffnet den vorhandenen Bildbetrachter, ein Klick auf den Namen die vollständige Akte. Löschen archiviert die Route mit erhaltenem Verlauf. Falls ein Bild-Upload fehlschlägt, bleiben die noch fehlenden Bilder im Formular; erneutes Speichern setzt denselben Eintrag fort.

Migration `202609220004_optional_route_location` macht ausschließlich den Standort einer Route optional und erhält vorhandene Werte. Die gezielte Browserprüfung `npx playwright test tests/e2e/route-form.spec.ts` deckt diesen Ablauf einschließlich Mehrfachbildern, Bearbeiten, Leserechten, Archivieren und Upload-Wiederholung ab.

Familien, Zivilisten, Kontakte und Abmachungen verwenden ebenfalls kompakte Formulare. Routenzuordnung und freie Vereinbarungen stehen direkt im Formular; zusätzliche bestehende Angaben bleiben unter **Weitere Angaben** erhalten. „Sie geben euch / Ihr bekommt“ nutzt `ourShare`, die Gegenleistung `theirShare`; „Abgabe / Vereinbarung“ bei Zivilisten nutzt das bestehende Textfeld `agreement`. Numerische Beträge bleiben davon getrennt. Bei einer neuen Abmachung dient die Gegenpartei als Titel, sofern kein eigener Titel angegeben wird. Zivilistenbilder können vor dem ersten Speichern ausgewählt werden. Routenordnung und Kleidung werden nicht mehr als Bereiche angeboten; bestehende Daten bleiben erhalten. Gezielte Tests: `npx playwright test tests/e2e/warden-forms.spec.ts`.

Der gemeinsame Mitgliederbereich enthält ein öffentliches internes Mitgliederverzeichnis. Der Messenger unterstützt Allgemein, Verwaltung, Leadership und private Direktnachrichten mit Text, Bildern, Audio und persistentem Lesestand. Berechtigungen, Migrationen und Deployment sind in [docs/messenger.md](docs/messenger.md) beschrieben. Für Chat-Dateien gilt ein eigenes Limit von 4 MiB.

Erlaubt sind JPEG, PNG, WEBP und PDF, höchstens 10 MB pro Datei. Der Server prüft MIME-Type und Magic Bytes. Bilder werden unter zufälligen Dateinamen neu als WEBP kodiert; Metadaten werden entfernt. Es gibt keine öffentlich zugängliche Upload-Route. Jeder Abruf prüft die Anmeldung und die Berechtigung der zugehörigen Akte. PDFs werden als Download ausgeliefert. Auch das Entfernen einer einzelnen Datei wird protokolliert.

Der Viewer unterstützt Mausrad-Zoom, Schaltflächen bis 500 %, Verschieben per Ziehen, Rücksetzen, Bildwechsel, Vollbild und Escape. Der Dateispeicher ist hinter `FileStorage` gekapselt, um später S3-kompatiblen Speicher anzubinden. Upload-Verzeichnis und Datenbank gemeinsam sichern.

`client/src/assets/logo.png` enthält das originale Ouroboros-Logo für Login, Sidebar und Browser-Symbol. Schriftarten werden lokal mitgeliefert; es gibt keine externen Schriftanfragen.

## Backups und Wiederherstellung

Vor einem konsistenten gemeinsamen Backup die Anwendung anhalten, die Datenbank weiterlaufen lassen. Vermeide Binärumleitungen mit älterer PowerShell; schreibe das PostgreSQL-Archiv innerhalb des Containers und kopiere es anschließend heraus.

```sh
docker compose stop app
docker compose exec db pg_dump -U ouroboros -d ouroboros -Fc -f /tmp/ouroboros.dump
docker compose cp db:/tmp/ouroboros.dump ./ouroboros.dump
```

Für das Upload-Archiv einen benannten Sicherungscontainer verwenden, damit sich die Datei anschließend kopieren lässt:

```sh
docker compose run --name ouroboros-upload-backup --no-deps --entrypoint tar app -czf /tmp/uploads.tar.gz -C /app/server uploads
docker cp ouroboros-upload-backup:/tmp/uploads.tar.gz ./uploads.tar.gz
docker rm ouroboros-upload-backup
docker compose start app
```

Backup-Dateien vertraulich und außerhalb des Servers aufbewahren. Wiederherstellung zunächst in einer getrennten Umgebung testen.

Beispiel für die Datenbankwiederherstellung bei angehaltener Anwendung, in eine **neue leere** Datenbank:

```sh
docker compose cp ./ouroboros.dump db:/tmp/ouroboros.dump
docker compose exec db createdb -U ouroboros ouroboros_restored
docker compose exec db pg_restore -U ouroboros -d ouroboros_restored --no-owner --exit-on-error /tmp/ouroboros.dump
```

Danach die Anwendung auf diese Datenbank umstellen und das dazugehörige Upload-Archiv in das leere Upload-Volume der Wiederherstellungsumgebung einspielen:

```sh
docker compose run -d --name ouroboros-upload-restore --no-deps --entrypoint sleep app infinity
docker cp ./uploads.tar.gz ouroboros-upload-restore:/tmp/uploads.tar.gz
docker exec --user node ouroboros-upload-restore tar --no-same-owner -xzf /tmp/uploads.tar.gz -C /app/server
docker rm -f ouroboros-upload-restore
```

Erst nach Stichproben von Login, Akten, Zahlungen und Bildern den Zugriff wieder freigeben. Neue Migrationen erst nach der Wiederherstellung einspielen. Das unveränderliche Audit Log bleibt Teil des Backups.

Ohne Docker funktionieren dieselben `pg_dump -Fc -f ...`- und `pg_restore`-Befehle mit Host, Port und Benutzer aus `DATABASE_URL`. Das Passwort über eine geschützte `.pgpass`/`pgpass.conf`-Datei oder eine nur für den Prozess gesetzte `PGPASSWORD`-Variable übergeben, nicht als Kommandozeilenargument. `server/uploads` zusammen mit dem Dump archivieren.

## Projektaufbau

```text
client/src/          Oberfläche, Seiten, Formulare, Viewer, Kontext und Design
server/src/          Authentifizierung, API, Services, Rechte, Dateispeicher
server/prisma/       Schema, versionierte Migrationen und idempotenter Seed
shared/             Ränge, Rechte, Fachdefinitionen und Zod-Validierung
tests/              PostgreSQL-Integrationstests und Browserprüfungen
scripts/            Schemawerkzeug, Testmigration und lokale Windows-Helfer
docs/               Architektur, Anforderungsabgleich und Prüfprotokoll
```

Das Schemawerkzeug `npx tsx scripts/schema.ts` aktualisiert die expliziten Prisma-Modelle aus dem zentralen Feldkatalog. Anschließend `npx prisma format --schema server/prisma/schema.prisma`, eine neue Migration und `npm run generate` ausführen. Änderungen an Geschäftsfeldern sollen immer zusammen mit passenden Migrations- und Integrationstests erfolgen. `npm run format` formatiert den Quellcode.

## Häufige Ursachen bei Problemen

- **Anmeldung verweigert / Origin-Fehler:** `CLIENT_URL` mit der tatsächlichen Browseradresse vergleichen; Protokoll, Host und Port müssen passen.
- **Leere bzw. unerreichbare Verbindung:** PostgreSQL-Prozess, Port, Datenbankname und `DATABASE_URL` prüfen; `/api/health` prüft die Datenbankverbindung.
- **Ersteinrichtung meldet fehlenden Account:** Beide Bootstrap-Variablen setzen. Existiert bereits ein Account, werden diese Variablen nicht zum Zurücksetzen verwendet.
- **Zugriff nach Rangänderung endet:** Absichtlich: Rangwechsel, Passwortreset und Deaktivierung widerrufen bestehende Sessions.
- **Upload fehlt nach Wiederherstellung:** Dump und Upload-Sicherung müssen zusammengehören; Dateien gehören nicht in die Datenbank.
- **Gesperrtes letztes Leadership-Konto:** Die Anwendung verhindert dessen Deaktivierung oder Herabstufung. Zuerst einen zweiten aktiven Leadership-Zugang anlegen.
