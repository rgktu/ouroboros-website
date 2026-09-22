# Architekturentscheidungen

React/Vite und Express 5 bilden ein TypeScript-Monorepo. PostgreSQL ist die einzige Quelle für Geschäftsdaten. Prisma verwaltet normalisierte Fachtabellen, Foreign Keys, Indizes und Migrationen. Geldwerte werden als Decimal(14,2) gespeichert. Fachdefinitionen in `shared/resources.ts` liefern konsistente Formularfelder und serverseitige Zod-Validierung. Die generischen CRUD-Services arbeiten ausschließlich mit einer festen Ressourcen-Allowlist; Konten, Authentifizierung, Zahlungen und Uploads haben eigene Services.

## Vertrauensgrenzen

Jeder Request lädt den aktiven Account und seine aktuellen Rechte aus PostgreSQL. Ränge 8 und 9 besitzen gemeinsam die Warden- und Money-Taker-Rechte. Ränge 10–12 besitzen alle Rechte. Ränge 1–7 erhalten zunächst keine internen Verwaltungsrechte. Zusatzrechte sind explizit und kontobezogen; Leadership-, Konto- und Rechteadministration bleiben Leadership vorbehalten. Auswahlfelder geben nur die für eine Zuordnung notwendigen Mitgliedsnamen und Ränge aus.

Zufällige Session-Tokens liegen ausschließlich in HttpOnly-Cookies; die Datenbank speichert SHA-256-Hashes. Cookies sind SameSite=Strict und unter Production Secure. Schreibzugriffe verlangen den konfigurierten Origin und einen sessiongebundenen CSRF-Token. Passwörter werden mit Argon2id gehasht. Reset, Deaktivierung, Passwort- und Rangänderung widerrufen Sessions. Die letzte aktive Führungsperson kann nicht deaktiviert oder herabgestuft werden.

## Daten und Konsistenz

User → Rank → RolePermission → Permission; UserPermission ergänzt individuelle Freigaben. Member kann einen User verknüpfen. Route verknüpft Familien, Zivilisten, Regeln, Kleidung, Kontakte, Abmachungen und Aufgaben. Faction verknüpft Kontakte, Geschäfte, Routen, freie Informationen und Abmachungen. Member verknüpft Wochenabgaben, Sanktionen und Aufgaben. Jede Fachänderung schreibt ihren Audit-Eintrag in derselben Transaktion. Löschaktionen archivieren Fachobjekte. Audit-Daten enthalten niemals Passwort-Hashes oder Session-Geheimnisse.

Anhänge liegen in einem privaten Dateispeicher. Vor jedem Download wird die Berechtigung des zugehörigen Fachobjekts geprüft. Uploads prüfen Magic Bytes und Größe; Bilder werden neu kodiert. Die Storage-Schnittstelle erlaubt später einen S3-Adapter. Anhänge referenzieren polymorph ein validiertes, nicht gelöschtes Fachobjekt; ihr Lebenszyklus wird im Service kontrolliert.

## Bedienoberfläche

Wenige Hauptbereiche mit Unterseiten, progressive Formulare, echte Detailakten und kontextbezogene Verknüpfungen. Alle Seiten verwenden dieselben Fokus-, Lade-, Fehler- und Leerzustände. Deutsche IC-Bezeichnungen, Schwarz/Gold, reduzierte Bewegung bei entsprechender Systemeinstellung. Das vorläufige Vektorzeichen kann durch das Original-Logo ersetzt werden.

## Betrieb

Ein Anwendungsprozess bedient API und gebauten Client; im Development proxyt Vite `/api`. Docker Compose stellt PostgreSQL und optional die Anwendung bereit. Vor Mehrinstanzbetrieb ist der In-Memory-Rate-Limiter durch einen gemeinsamen Store zu ersetzen. Integrationstests verwenden eine ausdrücklich benannte, getrennte PostgreSQL-Testdatenbank, keine Mock-Datenbank.
