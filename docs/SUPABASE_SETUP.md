# Supabase und Vercel

Das bestehende Backend speichert Accounts, Sessions, Einträge, Zahlungen, Chats und Audit-Logs
über Prisma in PostgreSQL. React nutzt dieselbe `/api` von jedem PC aus. Die vorhandenen
Ränge, Rechte und Oberflächen bleiben bestehen. Chats aktualisieren sich per Polling.

## 1. Supabase vorbereiten

Unter **Connect → Connection String → Session pooler** die PostgreSQL-URI kopieren
(Port `5432`, Datenbank `postgres`) und das echte Datenbankpasswort einsetzen.
Sonderzeichen im Passwort müssen URL-kodiert sein. Für dieses Setup wird dieselbe
`DATABASE_URL` für Prisma und Migrationen verwendet: deshalb Session-Pooler, nicht
Transaction-Pooler auf Port `6543`. Für Supabase ergänzt der Prisma-Client im Backend
und im Seed automatisch `connection_limit=1`, `connect_timeout=30`, `pool_timeout=30`
und `sslmode=require`, soweit diese Parameter noch nicht explizit gesetzt sind.
Host, Port, Datenbank und Zugangsdaten bleiben erhalten. Die Prisma-Migrations-CLI
verwendet weiterhin die unveränderte `DATABASE_URL`.

Der Seed baut die Verbindung vor dem Schreiben auf. Bei vorübergehenden Prisma-
Verbindungsfehlern P1001/P1002 versucht er dies höchstens dreimal. Schreibtransaktionen
werden nicht automatisch wiederholt. Grunddaten werden gesammelt geschrieben;
parallele Seeds werden per Datenbanksperre nacheinander ausgeführt.
Siehe [Supabase: Prisma-Verbindungsfehler](https://supabase.com/docs/guides/database/prisma/prisma-troubleshooting).

Siehe [Supabase-Verbindungen](https://supabase.com/docs/guides/database/connecting-to-postgres).

Für dieses ausschließlich über Prisma angebundene Projekt die **Data API** in den
Supabase-API-Einstellungen deaktivieren. Dadurch entsteht kein zusätzlicher öffentlicher
REST-Zugriff auf Account- und Geschäftstabellen neben der geschützten Anwendung.
Das entspricht der [Supabase-Anleitung für Prisma](https://supabase.com/docs/guides/database/prisma).

Unter **Storage** einen **privaten** Bucket `private-uploads` erstellen.
Den serverseitigen Secret-/Service-Role-Key aus den Projekteinstellungen verwenden.
Die Anwendung prüft Upload- und Download-Rechte vor dem Zugriff auf diesen Bucket.
In Produktion sind beide Storage-Variablen Pflicht; es gibt keinen stillen Dateisystem-Fallback.
Bestehende lokale Dateien werden dadurch nicht automatisch nach Supabase kopiert.

## 2. Vercel-Variablen setzen

Im betreffenden Projekt unter **Settings → Environment Variables** für **Production**:

| Name | Wert |
| --- | --- |
| `DATABASE_URL` | PostgreSQL-URI des Session-Poolers, siehe oben |
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Serverseitiger Secret-/Service-Role-Key |
| `SESSION_SECRET` | Neu erzeugtes zufälliges Geheimnis, mindestens 32 Zeichen |
| `CLIENT_URL` | Exakte öffentliche Adresse, z. B. `https://<projekt>.vercel.app` |
| `NODE_ENV` | `production` |
| `INITIAL_ADMIN_NAME` | Gewünschter IC-Name, nur bei einer Datenbank ohne Accounts nötig |
| `INITIAL_ADMIN_PASSWORD` | Neues Passwort mit mindestens 12 Zeichen, nur beim ersten Seed nötig |

`CLIENT_URL` kann auf Vercel entfallen: Die Anwendung nutzt dann die von Vercel gesetzte
Produktionsdomain bzw. bei Preview-Deployments deren Vorschauadresse. Ein expliziter Wert
hat Vorrang; einen versehentlich eingetragenen `http://localhost:5173`-Wert in Vercel entfernen.
Siehe [Vercel-Systemvariablen](https://vercel.com/docs/environment-variables/system-environment-variables).
`SUPABASE_URL` kann bei den Standard-Supabase-Verbindungsstrings ebenfalls entfallen: Sie
wird aus der Projektkennung in `DATABASE_URL` ermittelt. Der private
`SUPABASE_SERVICE_ROLE_KEY` muss weiterhin in Vercel eingetragen werden; weder die
Datenbank-URL noch ein Publishable-Key ersetzen diesen Schlüssel.

Ein zufälliges Session-Geheimnis lokal erzeugen:

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Den erzeugten Wert in Vercel eintragen, nicht in Git oder den Chat. Derselbe Wert muss
für alle laufenden Instanzen gelten. Ein öffentlich dokumentierter Beispielwert ist kein Geheimnis.
`TRUST_PROXY` wird auf Vercel automatisch auf `1` gesetzt; einen alten expliziten Wert `0`
dort entfernen. Bei anderen Hosts passend zur tatsächlichen Proxy-Konfiguration setzen.

Keine dieser Zugangsdaten als `VITE_*` setzen. `.env` ist nur für lokale Ausführung und wird
nicht hochgeladen; Vercel braucht eigene Environment Variables. Preview-Deployments brauchen
eigene passende Variablen und eine separate Datenbank, damit ihre Migrationen keine
Produktionsdaten verändern. Nach Variablenänderungen neu deployen.

## 3. Deployment

Die versionierte `vercel.json` enthält:

```text
Root Directory: ./
Build Command: npm run build:vercel
Output Directory: client/dist
Install Command: npm install
```

Alte Build-Command-Overrides in Vercel entfernen oder auf `npm run build:vercel` setzen.
Der Build prüft die Produktionsvariablen, generiert Prisma, führt `migrate deploy` und den
wiederholbaren Seed aus und baut React. API-Aufrufe bleiben bei der Vercel Function;
Unterseiten erhalten den SPA-Fallback für direkte Aufrufe und Neuladen.
Siehe [Vite auf Vercel](https://vercel.com/docs/frameworks/frontend/vite).

Der Seed setzt vorhandene Account-Passwörter nicht zurück. Nach dem ersten Login ist ein
Passwortwechsel Pflicht. `INITIAL_ADMIN_PASSWORD` kann nach erfolgreichem Bootstrap entfernt werden.

Für eine manuelle Einrichtung mit Supabase-Werten in der lokalen `.env`:

```sh
npm run check:deployment
npm run generate
npm run db:migrate
npm run db:seed
```

`migrate resolve --rolled-back` wird nicht mehr automatisch bei jedem Build ausgeführt.
Falls Prisma eine fehlgeschlagene Migration meldet, erst deren Logs und tatsächlichen
Datenbankzustand prüfen. Bereits angewandte Migrationen nicht pauschal zurücksetzen.

## 4. Online prüfen

1. `https://<öffentliche-domain>/api/health` muss `{"status":"ok"}` liefern.
   Das bestätigt eine Datenbankabfrage, noch keinen vollständigen Funktionstest.
2. Als Leadership anmelden, Initialpasswort ändern und einen Zugang über IC-Name/Rang erstellen.
3. In einem zweiten Browserprofil damit anmelden. Eine Änderung des ersten Benutzers nach
   Neuladen auch dort sehen; eine Chatnachricht muss nach dem nächsten Poll erscheinen.
4. Ein Bild hochladen, im zweiten berechtigten Browser öffnen und nach erneutem Deployment
   wieder öffnen. Im privaten Bucket muss das Objekt existieren.
5. Unberechtigte Konten dürfen geschützte API-Aktionen und Dateien weiterhin nicht abrufen.

Lokale Tests (`npm test`) verwenden ausschließlich die separate `TEST_DATABASE_URL` und
lokale Test-Uploads. Sie beweisen keinen Zugriff auf die produktive Supabase-Datenbank.
Die vorhandenen Login-Limits sind pro Serverprozess gespeichert; für ein globales Limit
über alle Vercel-Instanzen hinweg ist zusätzlich eine Plattformregel oder ein geteilter Store nötig.
