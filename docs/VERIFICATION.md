# Prüfprotokoll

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
