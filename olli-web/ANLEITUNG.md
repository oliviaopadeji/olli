# OLLi – eigene Webseite einrichten

OLLi läuft in zwei Stufen. Du kannst mit Stufe 1 anfangen und später erweitern.

| Stufe | Was du brauchst | Was geht |
|---|---|---|
| **1 – Lokal** | nur GitHub (kostenlos) | Tagebuch, Fasten, Gewicht, Rezepte, Barcode (über Open Food Facts). Daten bleiben **nur auf dem jeweiligen Handy**. Keine Anmeldung, keine KI. |
| **2 – Cloud** | + Supabase (kostenlos) | Anmeldung per E-Mail-Code, Daten in der Cloud (jede Person sieht nur ihre eigenen), Botschaften an alle. |
| **2 + KI** | + Anthropic-API-Schlüssel (kostet pro Nutzung) | KI-Rezepte, Kalorien-Schätzung per Foto/Text, TikTok-Rezepte, Barcode-Suche im Web. |

---

## Stufe 1: Webseite online stellen (GitHub Pages)

1. Konto auf **github.com** anlegen.
2. Oben rechts **+ → New repository**. Name z. B. `olli`, **Public**, „Create repository“.
3. Auf der Repo-Seite **„uploading an existing file“** anklicken und **den gesamten Inhalt** dieses Ordners hineinziehen (index.html, config.js, sw.js, manifest.webmanifest, die Ordner `lib`, `icons`, `supabase`). → „Commit changes“.
4. **Settings → Pages**: Source „Deploy from a branch“, Branch `main`, Ordner `/ (root)` → Save.
5. Nach 1–2 Minuten ist die Seite erreichbar unter
   `https://DEIN-NAME.github.io/olli/`

Fertig. Diesen Link kannst du jedem schicken.

**Auf dem Handy als App:**
- iPhone (Safari): Teilen-Symbol → „Zum Home-Bildschirm“.
- Android (Chrome): Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.

---

## Stufe 2: Anmeldung und Cloud-Speicher (Supabase)

### 2.1 Projekt anlegen
1. Konto auf **supabase.com** anlegen → **New project**.
2. Region: **Central EU (Frankfurt)**. Ein Datenbank-Passwort vergeben (gut aufheben, wird in OLLi nicht gebraucht).

### 2.2 Datenbank einrichten
1. Links **SQL Editor → New query**.
2. Den kompletten Inhalt von `supabase/schema.sql` hineinkopieren → **Run**.
   Damit entstehen die Tabellen, und die Regeln (RLS) sorgen dafür, dass **jede Person nur ihre eigenen Daten** lesen und schreiben kann.

### 2.3 E-Mail-Anmeldung
1. **Authentication → Sign In / Providers → Email**: aktiviert lassen.
2. **Authentication → URL Configuration**:
   - Site URL: `https://DEIN-NAME.github.io/olli/`
   - Redirect URLs: dieselbe Adresse hinzufügen.
3. **Authentication → Emails → Magic Link**: den Text so ändern, dass der **Code** drinsteht, z. B.:

   ```html
   <h2>Dein OLLi-Code</h2>
   <p>Gib diesen Code in der App ein: <b>{{ .Token }}</b></p>
   <p>Oder tippe hier: <a href="{{ .ConfirmationURL }}">Anmelden</a></p>
   ```

   Der Code ist wichtig: Wer OLLi als App auf dem iPhone-Home-Bildschirm hat, würde sich über den Link nur im Browser anmelden, nicht in der App.

> **Hinweis:** Supabase verschickt mit dem eingebauten Mailserver nur wenige Mails pro Stunde. Für mehr als eine Handvoll Leute unter **Project Settings → Authentication → SMTP** einen eigenen Mail-Anbieter eintragen (z. B. Brevo, Resend, oder das SMTP deines E-Mail-Postfachs).

### 2.4 OLLi mit Supabase verbinden
1. **Project Settings → API** (bzw. „Data API“ / „API Keys“).
2. Kopiere die **Project URL** und den **anon public** (oder „publishable“) Key.
3. Öffne `config.js` (auf GitHub: Datei anklicken → Stift-Symbol) und trage beides ein:

   ```js
   window.OLLI_CONFIG = {
     supabaseUrl: "https://abcdefgh.supabase.co",
     supabaseAnonKey: "eyJhbGciOi...",
     ai: false
   };
   ```
   → „Commit changes“. Nach einer Minute zeigt OLLi das Anmeldefenster.

> ⚠️ **Niemals** den `service_role`-Key oder deinen Anthropic-Schlüssel in `config.js` eintragen – diese Datei ist öffentlich lesbar. Der anon-Key darf öffentlich sein, die Datenbank-Regeln schützen die Daten.

### 2.5 Dich selbst zur Admin machen (für Botschaften an alle)
Melde dich einmal in OLLi an. Dann im **SQL Editor**:

```sql
insert into olli_admins (user_id)
select id from auth.users where email = 'DEINE@EMAIL.de';
```

Danach siehst du im Profil die Karte „Botschaft an alle“.

---

## Optional: KI-Funktionen

Die KI läuft über eine kleine Server-Funktion bei Supabase. Dein Schlüssel liegt dort geheim, die Nutzer sehen ihn nie.

1. Auf **console.anthropic.com** anmelden, unter **Billing** Guthaben aufladen (z. B. 5–10 €), unter **API Keys** einen Schlüssel erstellen.
2. Auf deinem Computer (Node.js muss installiert sein) im OLLi-Ordner:

   ```bash
   npx supabase login
   ```
   ```bash
   npx supabase link --project-ref DEINE-PROJEKT-ID
   ```
   (Die Projekt-ID ist der Teil `abcdefgh` aus deiner Supabase-URL.)
   ```bash
   npx supabase secrets set ANTHROPIC_API_KEY=dein-schluessel
   ```
   ```bash
   npx supabase functions deploy olli-ai
   ```
3. In `config.js` auf `ai: true` stellen.

**Optionale Einstellungen** (ebenfalls mit `npx supabase secrets set NAME=WERT`):

| Name | Standard | Bedeutung |
|---|---|---|
| `OLLI_DAILY_LIMIT` | `30` | KI-Anfragen pro Person und Tag |
| `OLLI_MODEL` | `claude-opus-5-5` | Günstiger: `claude-sonnet-5-5` |
| `OLLI_ORIGIN` | `*` | Auf `https://DEIN-NAME.github.io` setzen, damit nur deine Seite die Funktion nutzen kann |

**Kosten (ungefähr):** Ein Rezept oder eine Schätzung kostet mit `claude-opus-5-5` etwa 1–5 Cent, mit Web-Suche (Barcode/TikTok) etwas mehr. Mit `claude-sonnet-5-5` etwa die Hälfte. Das Tageslimit schützt vor Überraschungen. In der Anthropic-Konsole kannst du zusätzlich ein Monatslimit setzen.

---

## Datenschutz – bitte lesen

- Ernährungs- und Gewichtsdaten können als **Gesundheitsdaten** gelten (DSGVO Art. 9).
- Für einen kleinen privaten Kreis (Familie, Freunde) ist das meist unkritisch. Sobald die Seite **öffentlich beworben** wird, brauchst du ein **Impressum** und eine **Datenschutzerklärung**, und solltest dich rechtlich beraten lassen.
- Supabase in Frankfurt speichert in der EU. Bei KI-Anfragen werden die Inhalte (Text/Foto) an Anthropic (USA) geschickt.
- In Stufe 1 (lokal) verlassen die Daten das Handy nicht – außer bei der Barcode-Abfrage an Open Food Facts.

---

## Dateien im Überblick

| Datei | Zweck |
|---|---|
| `index.html` | Die ganze App |
| `config.js` | Deine Einstellungen (Supabase, KI an/aus) |
| `manifest.webmanifest`, `sw.js`, `icons/` | Installierbar als App, funktioniert auch kurz offline |
| `lib/` | Supabase- und Barcode-Bibliothek (lokal, kein externes CDN) |
| `supabase/schema.sql` | Datenbank-Tabellen und Regeln |
| `supabase/functions/olli-ai/` | Server-Funktion für die KI |
