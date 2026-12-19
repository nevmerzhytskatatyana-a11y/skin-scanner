// Netlify Edge Function: streams the AI answer back, so long reports don't hit the 10-second function limit.
// Needs the environment variable ANTHROPIC_API_KEY (set in Netlify, never in this file).
// Optional ANTHROPIC_MODEL, e.g. claude-haiku-5-5 for the cheaper model.

export default async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  // Only accept calls coming from this site.
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(req.url).host) {
    return new Response("Forbidden", { status: 403 });
  }

  let body;
  try { body = await req.json(); } catch { return new Response("Bad request", { status: 400 }); }
  const { prompt, image } = body || {};
  if (typeof prompt !== "string" || typeof image !== "string" || prompt.length > 20000 || image.length > 3_000_000) {
    return new Response("Bad request", { status: 400 });
  }

  const key = Netlify.env.get("ANTHROPIC_API_KEY");
  if (!key) return new Response("No API key", { status: 500 });
  const model = Netlify.env.get("ANTHROPIC_MODEL") || "claude-sonnet-5-5";

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model,
      max_tokens: 8000,
      stream: true,
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
          { type: "text", text: prompt },
        ],
      }],
    }),
  });

  if (r.status === 429) return new Response("Busy", { status: 429 });
  if (!r.ok) return new Response("AI error " + r.status + ": " + (await r.text()).slice(0, 300), { status: 502 });

  // Pass the stream of events straight through to the page.
  return new Response(r.body, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } });
};

export const config = { path: "/api/analyze" };
