// OLLi-KI: Supabase Edge Function, die Claude für Rezeptvorschläge, den TikTok-Import,
// das Ablesen von Nährwerttabellen, die Produktsuche und die Mahlzeiten-Schätzung aufruft.
// Der Anthropic-Schlüssel liegt nur hier auf dem Server (Supabase-Secret ANTHROPIC_API_KEY), nie in der App.
import Anthropic from "npm:@anthropic-ai/sdk@1.15.0";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const MODEL = Deno.env.get("OLLI_MODEL") ?? "claude-opus-5-5";
const DAILY_LIMIT = Number(Deno.env.get("OLLI_DAILY_LIMIT") ?? "30");
const ORIGIN = Deno.env.get("OLLI_ORIGIN") ?? "*"; // z. B. "https://deinname.github.io"

const anthropic = new Anthropic(); // liest ANTHROPIC_API_KEY aus den Supabase-Secrets

const cors = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const SYSTEM =
  "Du bist der Küchen- und Ernährungsassistent der App OLLi. Antworte ausschließlich mit einem einzigen JSON-Objekt " +
  "in der Form, die die Anfrage vorgibt, ohne Markdown und ohne Text davor oder danach.";

// Holt die Beschreibung eines TikTok-Videos über die öffentliche oEmbed-Schnittstelle von TikTok.
async function tiktokCaption(url: string): Promise<string> {
  if (!/^https:\/\/([a-z0-9-]+\.)*tiktok\.com\//i.test(url)) return "";
  try {
    const r = await fetch("https://www.tiktok.com/oembed?url=" + encodeURIComponent(url), {
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return "";
    const o = await r.json();
    if (typeof o?.title !== "string" || !o.title.trim()) return "";
    const by = typeof o.author_name === "string" ? o.author_name : "unbekannt";
    return `\n\nVideobeschreibung laut TikTok (Kanal: ${by}):\n${o.title.slice(0, 4000)}`;
  } catch {
    return "";
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Nur POST ist erlaubt." }, 405);

  // Nur angemeldete OLLi-Nutzer dürfen die KI verwenden.
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return reply({ error: "Bitte melde dich an." }, 401);

  const { data: used, error: usageError } = await sb.rpc("olli_bump_ai_usage");
  if (usageError) return reply({ error: "Der Nutzungszähler ist nicht erreichbar." }, 500);
  if (Number(used) > DAILY_LIMIT) {
    return reply({ error: `Du hast heute schon ${DAILY_LIMIT} KI-Anfragen gestellt. Morgen geht es weiter.` }, 429);
  }

  let body: { prompt?: unknown; images?: unknown; webSearch?: unknown; tiktok?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply({ error: "Ungültige Anfrage." }, 400);
  }
  let prompt = String(body.prompt ?? "").slice(0, 12000);
  if (!prompt.trim()) return reply({ error: "Die Anfrage ist leer." }, 400);
  prompt += await tiktokCaption(String(body.tiktok ?? ""));

  const images = (Array.isArray(body.images) ? body.images : [])
    .filter((d): d is string => typeof d === "string" && d.length > 0 && d.length < 2_500_000)
    .slice(0, 4);

  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    ...images.map((data) => ({
      type: "image" as const,
      source: { type: "base64" as const, media_type: "image/jpeg" as const, data },
    })),
    { type: "text" as const, text: prompt },
  ];
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content }];
  const tools: Anthropic.Beta.BetaToolUnion[] | undefined = body.webSearch === true
    ? [{ type: "web_search_20260318", name: "web_search", max_uses: 3 }]
    : undefined;

  try {
    let res: Anthropic.Beta.BetaMessage | undefined;
    // Eine Websuche kann mit "pause_turn" pausieren: dann die Antwort zurückschicken, damit der Server weitermacht.
    for (let i = 0; i < 4; i++) {
      res = await anthropic.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        system: SYSTEM,
        output_config: { effort: "medium" },
        // Lehnt das Modell eine harmlose Anfrage fälschlich ab, springt serverseitig ein Ersatzmodell ein.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        messages,
        ...(tools ? { tools } : {}),
      });
      if (res.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: res.content });
    }
    if (!res) return reply({ error: "Keine Antwort von der KI." }, 502);
    if (res.stop_reason === "refusal") return reply({ error: "Diese Anfrage kann OLLi leider nicht beantworten." }, 422);

    const text = res.content.filter((b) => b.type === "text").map((b) => b.type === "text" ? b.text : "").join("");
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return reply({ error: "Die KI hat kein gültiges Ergebnis geliefert. Versuch es noch einmal." }, 502);
    return reply({ result: JSON.parse(match[0]) });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return reply({ error: "Die KI ist gerade ausgelastet. Versuch es gleich noch einmal." }, 429);
    if (e instanceof Anthropic.AuthenticationError) return reply({ error: "Der KI-Schlüssel ist ungültig. Bitte ANTHROPIC_API_KEY prüfen." }, 500);
    if (e instanceof Anthropic.BadRequestError) return reply({ error: "Die KI konnte die Anfrage nicht verarbeiten." }, 400);
    if (e instanceof Anthropic.APIError) return reply({ error: `KI-Fehler (${e.status}). Versuch es später noch einmal.` }, 502);
    if (e instanceof SyntaxError) return reply({ error: "Die KI hat kein gültiges Ergebnis geliefert. Versuch es noch einmal." }, 502);
    return reply({ error: "Unerwarteter Fehler." }, 500);
  }
});
