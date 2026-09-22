# Änderungsauftrag: Routenübersicht, Chat und Mitgliederbereich

Die bestehende Anwendung wurde gezielt erweitert. Login, Accounts und bestehende Fachbereiche behalten ihre Architektur. PostgreSQL, Session-Authentifizierung, RBAC, dynamische Formulare, Uploads, Bildbetrachter und Audit-Dienst werden weiterverwendet.

## Umsetzung

- `/warden`: fachlich begrenzte API-Abfrage `/api/dashboard?area=warden`, passende Kennzahlen, Warden-Aufgaben, Aktivitäten und zuletzt bearbeitete Routen. Keine Finanzzahlen oder fremden Aktivitäten.
- `/messages`: fünf feste Chats, Nachrichtentext bis 4.000 Zeichen, Absender mit aktuellem Rang, Datum/Uhrzeit, Senden, automatisches Nachladen, Scrollen und ältere Nachrichten. Keine DMs, freien Channels oder zusätzlichen Echtzeitdienste.
- `/member-info`: Informationskarten für Regelwerk, gemeinsame aktive Sanktionsliste, Fahrzeuge, Anwesen und Konzeptlinks. Dezente Verwaltungsaktionen ab Rang 8; vorhandene Upload-/Viewer-Komponenten für Bilder.
- Neue Prisma-Modelle: `ChatChannel`, `ChatMessage`, `MemberRule`, `MemberVehicle`, `MemberProperty`, `MemberConcept`. Ausschließlich additive Migration `202609220003_chat_member_info`; unveränderte bestehende Fachtabellen.
- Die Sanktionsliste liest aus `SanctionCatalogEntry`. Es gibt keine zweite Katalogdatenbank. Der Mitglieder-Endpunkt liefert weder interne Notizen noch personenbezogene Sanktionen.
- Mitgliederinformationen verwenden `memberInfo.view` und `memberInfo.manage` im bestehenden Permission-System. Fachressourcen werden zentral auf diese Rechte aufgelöst. Es gibt keine verstreuten Rangprüfungen im Frontend.
- Normale Chatnachrichten erzeugen keine Audit-Einträge. Informationsänderungen einschließlich Upload und Entfernung bleiben transaktional im vorhandenen Audit-System dokumentiert.

## Zugriffe

| Bereich       | Lesen und Schreiben                                     |
| ------------- | ------------------------------------------------------- |
| Allgemein     | Alle aktiven Accounts, Rang 1–12                        |
| Leitung       | Rang 8–12                                               |
| Leadership    | Vorhandenes `leadership.view`, standardmäßig Rang 10–12 |
| Routenchat    | Vorhandenes `routes.view`                               |
| Sanktionschat | Vorhandenes `sanctions.view`                            |

Mitgliederinformationen: Rang 1–12 lesen; Rang 8–12 erstellen, bearbeiten, archivieren und Dateien verwalten. Reine Leser sehen nur aktive Regeln/Konzepte. Der Sanktionskatalog wird weiterhin über seine bestehenden Fachrechte verwaltet.

## Gezielte Prüfungen

- Migration erfolgreich auf vorhandener lokaler Anwendungsdatenbank und separater Testdatenbank angewendet; Seed erfolgreich.
- `vitest run tests/member-chat.test.ts`: **19 Tests bestanden**. Enthalten sind die Rangmatrix 1–12 für direkte Lese-/Schreibaufrufe, bekannte Channel-IDs, Zusatzfreigaben, Konto-/Rangänderungen, CSRF, Nachrichtenpersistenz und Pagination, keine Chat-Auditflut, Entwurfsfilter, unsichere Konzeptlinks, gemeinsamer Katalog, geschützte Uploads und Warden-Datenfilter.
- `playwright test tests/e2e/member-chat.spec.ts`: **4 gezielte Browserabläufe bestanden**. Chat zwischen zwei angemeldeten Accounts mit Nachladen, älterem Verlauf und Reload; eingeschränkte Navigation; Mitgliederinformationen anlegen/bearbeiten; Fahrzeuge/Anwesen mit bestehendem Viewer; Konzeptlink öffnet neuen Tab; Rang 3 liest ohne Schreib- oder Uploadbuttons; mobile Ansichten.
- TypeScript-Check und Produktionsbuild erfolgreich; ESLint auf den betroffenen TypeScript-Dateien erfolgreich.
- Screenshots: `.runtime/screenshots/chat-mobile.png`, `member-info-mobile.png`, `member-concept.png`.

Die alten Gesamttests wurden für diesen Auftrag nicht erneut ausgeführt. Die lokale Anwendungsdatenbank erhielt keine Testnachrichten oder erfundenen Mitgliederinformationen. Automatische Tests verwenden ausschließlich die separate Datenbank mit Suffix `_test`.
