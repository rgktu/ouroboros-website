# Messenger und Mitgliederverzeichnis

Die bestehende `ChatChannel`-/`ChatMessage`-Struktur wird erweitert. Gruppen bleiben `GENERAL`, `MANAGEMENT` und `LEADERSHIP` (aktive Accounts ab Rang 1, 8 und 10). Alte `ROUTES`-/`SANCTIONS`-Datensätze bleiben erhalten, werden aber nicht mehr angeboten und sind über die Chat-API nicht zugänglich. Routenordnung und Kleiderordnung sind aus dem aktiven Resource-Katalog entfernt; ihre Tabellen und Dateien werden nicht gelöscht.

Direktchats nutzen zwei `ChatParticipant`-Datensätze und einen eindeutigen, sortierten `pairKey`. Auch Administratoren dürfen fremde Direktchats nicht lesen. Das gemeinsame Mitgliederverzeichnis verwendet die vorhandenen `Member`-Datensätze und gibt ausschließlich öffentliche Mitgliederfelder aus. Schreiben ist nur an aktive verknüpfte Accounts möglich.

`lastReadSequence` wird pro Benutzer und Kanal persistent gespeichert. Der Client markiert nur bereits geladene Nachrichten im sichtbaren, fokussierten Chat am Ende des Verlaufs als gelesen. Polling erfolgt alle fünf Sekunden mit einem Cursor und endet beim Verlassen der Komponente. Globale Ereignisse bleiben aktiv, solange die Anwendung geöffnet ist. Der erste Abruf setzt eine Ausgangsposition ohne historische Benachrichtigungen. Nachrichten-IDs werden tabübergreifend dedupliziert; eigene und serverseitig gelesene Nachrichten erzeugen keine Ereignisse.

Unter **Nachrichten → Benachrichtigungen** lässt sich der Nachrichtenton pro Account speichern. Desktop-Benachrichtigungen werden erst nach dem entsprechenden Klick angefordert. Sie enthalten keine Nachrichtentexte. Mikrofon und Desktop-Benachrichtigungen benötigen HTTPS (oder localhost) und Browserunterstützung. Eine geschlossene Website empfängt keine Push-Nachrichten; es wird kein zusätzlicher Push-Dienst benötigt.

Chat-Anhänge verwenden den vorhandenen privaten Storage. Bilder durchlaufen die bestehende Bildvalidierung und WebP-Aufbereitung. Audio wird anhand von Dateisignatur und MIME-Typ validiert. Pro Nachricht sind maximal eine Datei und optional Text erlaubt. Das Limit beträgt 4 MiB einschließlich einer erneuten Prüfung verarbeiteter Bilder; dadurch bleibt auch ein Multipart-Upload unter dem Vercel-Function-Limit von 4,5 MB. Audiodateien unterstützen WebM/Opus, Ogg, MP3, WAV, M4A und FLAC. Mikrofonaufnahmen enden spätestens nach drei Minuten. Dateien sind ausschließlich über eine authentifizierte API mit erneuter Kanal-/Teilnehmerprüfung erreichbar.

## Deployment

Neue Migrationen:

- `202609230001_messenger`: Kanalart, eindeutiges Benutzerpaar, Nachrichtensequenz, Teilnehmer/Lesestand, Medienmetadaten und persönliche Toneinstellung.
- `202609230002_messenger_constraints`: bestehende Datenbankbedingungen für Direktchats und reine Mediennachrichten erweitern.

Keine neuen Environment Variables. Die vorhandenen PostgreSQL-/Prisma- und privaten Storage-Einstellungen werden weiterverwendet. Der bestehende Vercel-Build `npm run build:vercel` generiert den Prisma Client, wendet Migrationen an und aktualisiert den idempotenten Seed. Bei eigenem Hosting vor dem neuen Serverstart `npm run generate`, `npm run db:migrate`, `npm run db:seed` und `npm run build` ausführen. Kein Datenbank-Reset und keine manuelle Datenmigration erforderlich.

## Gezielte Prüfungen

`tests/messenger.test.ts` prüft Rang 1/8/10/12, öffentliche Mitgliederfelder, administrative Trennung, konkurrierende DM-Erstellung, Teilnehmerzugriff, Medienberechtigungen, Dateivalidierung, Lesestand und Formular-Referenzen einschließlich Vercel-Rewrite-Metadaten. `tests/message-notifications.test.ts` prüft die Deduplizierung und den Ton. `tests/e2e/messenger.spec.ts` prüft Formulare, Verzeichnis, DM, Bildbetrachter, echte Browser-MediaRecorder-Aufnahme mit synthetischem Mikrofon sowie instrumentierte Sound-/Desktop-Notification-Logik. Die tatsächliche Mikrofonhardware und Desktop-Ausgabe hängen zusätzlich vom Browser/Betriebssystem ab.

## Geänderte Dateien nach Bereich

| Bereich | Dateien |
| --- | --- |
| Messenger und Mitgliederliste | `client/src/pages/Chat.tsx`, `MemberDirectory.tsx`, `context/Messenger.tsx`, `hooks/useAudioRecorder.ts`, `services/message-notifications.ts` |
| Einbindung und Darstellung | `client/src/App.tsx`, `layouts/Layout.tsx`, `pages/MemberInfo.tsx`, `styles.css`, `components/ImageViewer.tsx` |
| Formulare und entfernte Bereiche | `client/src/components/RecordForm.tsx`, `wardenFormLayout.ts`, `pages/RecordDetail.tsx`, `shared/validation.ts`, `resources.ts`, `permissions.ts` |
| API, Berechtigungen und Medien | `server/src/routes/chats.ts`, `member-info.ts`, `resources.ts`, `attachments.ts`, `services/chats.ts`, `chat-media.ts`, `app.ts` |
| Gemeinsame Chat-Verträge | `shared/chats.ts`, `chat-media.ts`, `messenger.ts` |
| Datenmodell | `server/prisma/schema.prisma`, die beiden oben genannten Migrationen, `scripts/schema.ts`; der vorhandene Seed verwendet den aktualisierten gemeinsamen Kanalkatalog |
| Tests | `tests/messenger.test.ts`, `message-notifications.test.ts`, `member-chat.test.ts`, `integration.test.ts`, `e2e/messenger.spec.ts`, `e2e/member-chat.spec.ts`, `e2e/warden-forms.spec.ts` |
| Dokumentation | `README.md`, `docs/messenger.md`, `docs/VERIFICATION.md` |
