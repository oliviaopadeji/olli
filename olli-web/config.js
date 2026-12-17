// OLLi-Einstellungen
//
// Leer gelassen läuft OLLi ohne Anmeldung: Alle Einträge bleiben nur auf dem jeweiligen Gerät.
// Für Anmeldung per E-Mail und Cloud-Speicher trägst du hier die Daten deines Supabase-Projekts ein
// (Supabase → Project Settings → API). Der "anon"/"publishable" Schlüssel ist öffentlich und darf hier stehen.
// Trag hier NIEMALS den "service_role"-Schlüssel oder deinen Anthropic-API-Schlüssel ein!
window.OLLI_CONFIG = {
  supabaseUrl: "",      // z. B. "https://abcdefghijklmnop.supabase.co"
  supabaseAnonKey: "",  // z. B. "eyJhbGciOi..." oder "sb_publishable_..."
  ai: false             // auf true setzen, sobald die Funktion "olli-ai" in Supabase läuft (siehe ANLEITUNG.md)
};
