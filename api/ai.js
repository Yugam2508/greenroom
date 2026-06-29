// ============================================================================
//  Greenroom AI proxy  —  /api/ai
//  This runs ON THE SERVER. Your API key lives here as an environment variable
//  and is NEVER sent to the browser. The frontend POSTs { feature, text, bit }
//  and gets back { result: [...] }.
//
//  Works on Vercel / Netlify / Cloudflare (Node runtime). Supports OpenAI or
//  Anthropic — pick with the PROVIDER env var.
// ============================================================================

const PROVIDER = process.env.PROVIDER || "openai"; // "openai" | "anthropic"
const MODEL =
  process.env.AI_MODEL ||
  (PROVIDER === "anthropic" ? "claude-3-5-sonnet-latest" : "gpt-4o");

// How each feature should behave. Tweak this prompt to shape the comedy voice —
// this is your "comedy wrapper." No fine-tuning needed.
const SYSTEM = `You are a writing partner for a stand-up comedian. You understand joke architecture: premise, setup, punchline, tag, act-out, callback. You are concrete, surprising, and specific. You never explain the joke. You match the writer's voice and keep it tight. Always reply with ONLY a JSON array of strings, no prose, no markdown.`;

function buildUser(feature, text, bit) {
  const ctx = bit && bit.blocks
    ? "Full bit so far:\n" + bit.blocks.map(b => `[${b.type}] ${b.text}`).join("\n")
    : "";
  switch (feature) {
    case "punchup":
      return `Rewrite this punchline 3 ways, each funnier and tighter. Keep the same target.\nLine: "${text}"\n${ctx}\nReturn a JSON array of 3 strings.`;
    case "funnier":
      return `Give 4 funnier, more specific single-word or short replacements for "${text}" in this line. Concrete nouns/verbs beat generic ones.\nReturn a JSON array of 4 strings.`;
    case "synonyms":
      return `Give 5 synonyms or sharper alternatives for the word "${text}". Return a JSON array of 5 short strings.`;
    case "premise":
      return `Give 3 fresh comedic premises related to this bit. One sentence each, surprising angles.\n${ctx}\nReturn a JSON array of 3 strings.`;
    case "actout":
      return `Give 2 physical act-out ideas (things the comic could mime/perform) for this bit. One sentence each.\n${ctx}\nReturn a JSON array of 2 strings.`;
    default:
      return `Help with: "${text}". Return a JSON array of strings.`;
  }
}

function extractArray(content) {
  if (!content) return [];
  // model sometimes wraps in prose/markdown — grab the first JSON array
  const m = content.match(/\[[\s\S]*\]/);
  try { return JSON.parse(m ? m[0] : content); }
  catch { return content.split("\n").map(s => s.replace(/^[\s\-\d.)"]+/, "").trim()).filter(Boolean).slice(0, 5); }
}

async function callOpenAI(feature, text, bit) {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 1,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: buildUser(feature, text, bit) },
      ],
    }),
  });
  if (!r.ok) throw new Error(`OpenAI ${r.status}: ${await r.text()}`);
  const data = await r.json();
  return extractArray(data.choices?.[0]?.message?.content);
}

async function callAnthropic(feature, text, bit) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 500,
      system: SYSTEM,
      messages: [{ role: "user", content: buildUser(feature, text, bit) }],
    }),
  });
  if (!r.ok) throw new Error(`Anthropic ${r.status}: ${await r.text()}`);
  const data = await r.json();
  return extractArray(data.content?.[0]?.text);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "POST only" });
    return;
  }
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const { feature, text = "", bit = null } = body;
    const result =
      PROVIDER === "anthropic"
        ? await callAnthropic(feature, text, bit)
        : await callOpenAI(feature, text, bit);
    res.status(200).json({ result });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: String(err.message || err) });
  }
}
