# Prüfprotokoll

## Ergänzung vom 23. September 2026: Messenger und Formularvalidierung

- Prisma-Schema validiert; Client mit Prisma 6.19.3 generiert. `202609230001_messenger` und `202609230002_messenger_constraints` auf `ouroboros_test` angewendet, erneuter Lauf ohne ausstehende Migrationen. Seed-Wiederholbarkeit getestet.
- Datenbankabgleich: keine Abweichung der neuen Messenger-Tabellen. Der bereits vorher bestehende Unterschied beim UUID-Default von `SanctionPayment.id` (`gen_random_uuid()` in SQL, `uuid()` im Prisma-Client) blieb unverändert; er betrifft diese Änderungen nicht.
- **118 API-/Logiktests bestanden**: `integration`, `member-chat`, `messenger`, `message-notifications`, `query-requests`, `faction-logos`.
- **17 betroffene Browsertests bestanden**, jeweils in den gezielten Läufen von `member-chat.spec.ts` (4), `warden-forms.spec.ts` (6) und `messenger.spec.ts` (7), mit Microsoft Edge, gebautem Client und echter lokaler API.
- Rang 1/8/10/12, gemeinsame Mitgliederliste ohne Verwaltungsdaten, Gruppenchats, gegenseitige DMs, fremde DM- und Medien-IDs, konkurrierende DM-Erstellung, persistente Lesestände und Badges geprüft.
- Alle fünf betroffenen Formulare einschließlich optionaler leerer Referenzen und Vercel-Rewrite-Parametern geprüft. Pflichtreferenzen und ungültige UUIDs bleiben abgewiesen.
- Bildbetrachter mit Zoom, Text ohne HTML-Ausführung, Audio-Dateiupload und Wiedergabe sowie **echter MediaRecorder mit synthetischem Mikrofon** erfolgreich. Mikrofonverweigerung geprüft; reale Mikrofonhardware nicht automatisiert geprüft.
- Web-Audio-Aufrufe und Desktop-Notification-API im Browser instrumentiert: ausdrückliche Freigabe, keine privaten Textinhalte, keine doppelten Benachrichtigungen, kein Ton für eigene/alte Nachrichten und persistenter Ton-Schalter geprüft. Die tatsächliche Desktop-Ausgabe des Betriebssystems wurde nicht manuell geprüft.
- `npm run typecheck`, `npm run lint` und `npm run build` erfolgreich; keine neuen Abhängigkeiten oder Environment Variables.
- Tests veränderten ausschließlich die separate Testdatenbank. Kein Produktionsdeployment ausgeführt. Der bestehende Vercel-Build übernimmt Migration und Seed beim nächsten Deployment; Details in [messenger.md](messenger.md).

Die folgenden Abschnitte dokumentieren die früheren Prüfungen.

Stand: 22. September 2026. Der vollständige fachliche Abgleich mit den 84 Abschnitten des Ausgangsprompts steht in [REQUIREMENTS.md](REQUIREMENTS.md).

## Tatsächlich ausgeführte Prüfungen

| Prüfung | Ergebnis |
| --- | --- |
| Prisma Client generieren | Erfolgreich mit Prisma 6.19.3 |
| PostgreSQL-Migrationen | Beide Migrationen auf der lokalen Anwendungsdatenbank und der getrennten Testdatenbank angewendet; wiederholte Ausführung ohne offene Migrationen |
| Seed | Zwölf Ränge, Rechte und 16 vorgegebene Fraktionen; Wiederholbarkeit und Erhalt bearbeiteter Fraktionen geprüft |
| TypeScript | `npm run typecheck` erfolgreich |
| ESLint | `npm run lint` erfolgreich |
| Produktionsbuild | `npm run build` erfolgreich; Backend und Vite-Client gebaut |
| API-/Datenbanktests | `npm test`: **53 Tests bestanden**, echte PostgreSQL-Datenbank |
| Browserabläufe | `npm run test:e2e`: **10 Tests bestanden**, Chromium/Brave, gebauter Client und echte API |
| Produktionsabhängigkeiten | `npm audit --omit=dev --audit-level=high`: keine bekannten Schwachstellen zum Prüfzeitpunkt |
| Lokaler Bootstrap | Jordann Blackwood mit Rang 12 angelegt; echte Anmeldung, Session-Abfrage und Abmeldung geprüft; Passwortwechsel beim ersten persönlichen Login erforderlich |
| Hintergrundstart | Start, wiederholter Start ohne Doppelprozesse, Stoppen und Neustart der projektspezifischen Prozesse erfolgreich |
| Erreichbarkeit | Frontend unter `http://localhost:5173` antwortet mit HTTP 200; `/api/health` über den Vite-Proxy bestätigt die Datenbankverbindung |

Die lokalen Prüfungen liefen mit Node.js 22.23.2 und PostgreSQL 17.11 unter Windows. Integrations- und Browsertests verwenden ausschließlich `ouroboros_test`; die lokale Ersteinrichtung liegt in `ouroboros`.

## Abgedeckte Risiken und Abläufe

- Authentifizierung, Erstwechsel, falsche Zugangsdaten, CSRF, Session-Widerruf, Passwortreset, Aktivierung/Sperre, normalisierte eindeutige Namen und Schutz des letzten aktiven Leadership-Accounts.
- Berechtigungen für alle zwölf Ränge gegen sämtliche Fachressourcen, Warden-/Money-Taker-Zugriff, gezielte Zusatzfreigaben, unzulässige direkte Aufrufe, ausgeblendete Navigation und begrenzte Mitgliederauswahl.
- Erstellen, Lesen, Ändern und Archivieren aller Fachressourcen, echte Fremdschlüssel, Fraktionsunterakten, Filter, Suche, Pagination und leere bzw. fehlerhafte Ansichten.
- Teilzahlungen, Soll-/Ist-/Restbeträge, Zahlungsjournal, neue Kalenderwoche, Duplikatvermeidung, ISO-Wochen, unzulässige Beträge und Kalenderdaten. Gleichzeitige Empfangsbuchungen erzeugen keine doppelte Zahlung.
- Atomare Audit-Einträge, Vorher-/Nachher-Werte, Fraktionsverlauf mit Untereinträgen, SQL-Schutz gegen nachträgliche Änderungen. Ein absichtlich provozierter Audit-Schreibfehler rollt die gesamte Fachänderung zurück.
- Bild-Neukodierung, Dateigrößenbegrenzung, MIME-Manipulation, geschützte Bild-/PDF-Abrufe, Dateientfernung sowie Bildbetrachter mit 500 % Zoom, Pan, Reset, Vollbild und Escape.
- Einmalige Initialpasswortanzeige und beide Kopierfunktionen; Sanktionskatalogübernahme, Wochenabgaben, Fraktionskontakte/-geschäfte/-informationen und Routenverknüpfungen direkt im Browser.
- Desktop (1440 × 1000), Tablet (834 × 1112) und Mobil (390 × 844): kein horizontaler Seitenüberlauf, einklappbare Navigation, Dialog-Escape und Fokuswiederherstellung. Screenshots unter `.runtime/screenshots` wurden zusätzlich visuell geprüft.

Der erweiterte Browsertest fand einen Fehler beim Vollbildaufruf auf einem nativen Dialog. Der Viewer fordert Vollbild jetzt auf dem Dokumentelement an und beendet einen selbst geöffneten Vollbildmodus beim Schließen. Der korrigierte Ablauf wurde anschließend erfolgreich im Browser geprüft.

## Grenzen dieses Prüfstands

- Das originale Logo wurde nicht geliefert. `client/src/assets/logo.svg` ist ein austauschbares vorläufiges Zeichen.
- Eine Docker-Engine steht auf diesem Arbeitsplatz nicht bereit. Dockerfile und Compose-Konfiguration sind vorhanden, der Containerbetrieb wurde hier nicht ausgeführt.
- Die CI-Konfiguration ist vorhanden; ein entfernter CI-Lauf wurde nicht ausgeführt.
- Es erfolgte keine öffentliche Bereitstellung und kein Test eines externen HTTPS-Reverse-Proxys. Domain, TLS und Hosting müssen vor einem öffentlichen Betrieb eingerichtet werden.
- Backup und Wiederherstellung sind dokumentiert; ein vollständiger Wiederherstellungstest auf einem unabhängigen Zielsystem wurde nicht durchgeführt.
- Automatisierte Browserprüfungen liefen mit Chromium/Brave. Safari und Firefox wurden nicht separat geprüft.

Testabdeckung belegt die aufgeführten Abläufe; sie ist keine Zusicherung absoluter Fehlerfreiheit oder eine unabhängige Sicherheitsprüfung.
