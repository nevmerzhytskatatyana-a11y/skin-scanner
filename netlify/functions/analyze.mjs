// Netlify Function: sends the selfie and quiz to Claude and returns the JSON report.
// Needs the environment variable ANTHROPIC_API_KEY (set in Netlify, never in this file).
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

export default async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  // Only accept calls coming from this site.
  const origin = req.headers.get("origin") || "";
  const allowed = [process.env.URL, process.env.DEPLOY_PRIME_URL, process.env.SITE_NAME && `https://${process.env.SITE_NAME}.netlify.app`].filter(Boolean);
  if (origin && allowed.length && !allowed.some(u => origin === u)) {
    return new Response("Forbidden", { status: 403 });
  }

  let body;
  try { body = await req.json(); } catch { return new Response("Bad request", { status: 400 }); }
  const { prompt, image } = body || {};
  if (typeof prompt !== "string" || typeof image !== "string" || prompt.length > 20000 || image.length > 3_000_000) {
    return new Response("Bad request", { status: 400 });
  }

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 8000,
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
  if (!r.ok) return new Response("AI error " + r.status, { status: 502 });

  const data = await r.json();
  const text = (data.content || []).filter(c => c.type === "text").map(c => c.text).join("");
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  if (start < 0 || end < 0) return new Response("Bad AI answer", { status: 502 });
  try {
    const json = JSON.parse(text.slice(start, end + 1));
    return new Response(JSON.stringify(json), { headers: { "content-type": "application/json" } });
  } catch {
    return new Response("Bad AI answer", { status: 502 });
  }
};
