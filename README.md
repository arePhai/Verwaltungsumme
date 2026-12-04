# Summenverwaltung – erste Web-App-Version

Dies ist ein lauffähiges Grundprojekt für eine responsive Web-App. Es verwendet React/Vite und Supabase für Anmeldung und zentrale Datenhaltung.

## 1. Was enthalten ist
- Dunkles, responsives Layout für Handy, Tablet und PC
- E-Mail-/Passwort-Anmeldung über Supabase
- Rollenprofil `admin` und `guest`
- Zwei- und dreistelliges Zahlensystem, führende Nullen bleiben erhalten
- Eingabe-Warteschlange mit „Weiter“ und gemeinsamer finaler Übermittlung
- Flip, Oben/Unten/O/U, Gerade, Flex und 6er-Kombi
- Gast-Statusansicht ohne Summen
- Admin-Übersicht, Zahlensperren, Limits und Verlauf
- Serverseitige Prüfung gesperrter Zahlen und Limits über Datenbankfunktionen
- Append-only Audit-Log

## 2. Supabase einrichten (kostenloser Tarif verfügbar)
1. Erstelle ein Projekt unter https://supabase.com.
2. Öffne **SQL Editor** und führe `supabase/schema.sql` vollständig aus.
3. Unter **Project Settings → API** kopiere Project URL und anon/public key.
4. Kopiere `.env.example` nach `.env` und fülle beide Werte ein.
5. Lege unter **Authentication → Users** deinen Benutzer an.
6. Kopiere dessen UUID. Im SQL Editor ausführen (UUID ersetzen):

```sql
insert into public.profiles(id, role, display_name)
values ('DEINE-USER-UUID', 'admin', 'Admin')
on conflict(id) do update set role='admin', display_name='Admin';
```

7. Lege Gastkonten unter Authentication → Users an und trage sie mit Rolle `guest` in `profiles` ein:

```sql
insert into public.profiles(id, role, display_name)
values ('GAST-USER-UUID', 'guest', 'Gast 1');
```

## 3. Lokal starten
Node.js 20 oder neuer installieren, dann im Projektordner:

```bash
npm install
npm run dev
```

Vite zeigt eine lokale Adresse an, normalerweise http://localhost:5173.

## 4. Kostenlos veröffentlichen
Für einen kostenlosen Start kannst du z. B. Vercel oder Netlify für das Frontend verwenden. Importiere das Projekt aus einem GitHub-Repository und setze dort dieselben zwei Umgebungsvariablen (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`). Supabase bleibt die zentrale Datenbank. Danach bekommst du eine öffentliche Hosting-Adresse. Eine eigene Domain kannst du später verbinden.

## Wichtige Hinweise / nächste Ausbaustufe
- Diese erste Version ist ein MVP-Grundgerüst, noch nicht vollständig abnahmefertig.
- Gastkonten werden zunächst im Supabase-Dashboard angelegt. Eine sichere Admin-Funktion zum Einladen/Zurücksetzen von Gastpasswörtern benötigt eine serverseitige Edge Function mit Supabase-Service-Role-Key; dieser Schlüssel darf niemals im Browser hinterlegt werden.
- Admin-Korrektur/Löschung von Buchungen, Export PDF/Excel, benutzerdefinierte 2-stellige und 3-stellige Nummernverwaltung, 50%-Auswertung und Datumsfilter im Protokoll sind noch auszubauen.
- Die 6er-Kombi wird als berechneter Wert (`Betrag × 6`) in der Buchung gespeichert. Im Dashboard ist die Auswertung daher der gebuchte Ergebniswert.
- Für den Livebetrieb bitte Admin-/Gastrollen und RLS nach dem Setup sorgfältig testen. Niemals den Supabase `service_role` Key in `.env` mit `VITE_`-Präfix setzen.
