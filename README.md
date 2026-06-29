# Greenroom

A focused workspace for writing structured comedy — color-coded blocks
(setup / punchline / tag / premise / act-out / callback), drag-to-reorder,
set builder, and optional AI help. Plain HTML/CSS/JS + one serverless
function. **No build step.**

```
greenroom/
├── index.html      ← the app shell
├── styles.css      ← all styling
├── app.js          ← the whole app (editor, library, set builder, AI calls)
├── api/ai.js       ← serverless function — holds your API key (server-side only)
├── package.json
└── README.md
```

Your work saves automatically to the browser (localStorage). The AI features
call `/api/ai`; if no backend is reachable (e.g. opening the file directly),
the app falls back to simple built-in suggestions so it always works.

---

## Deploy in ~5 minutes (Vercel — recommended)

Vercel is free for this and serves `index.html` + `api/ai.js` with zero config.

### 1. Get the code into a Git repo
- Put the `greenroom/` folder in a GitHub repo (or use the Vercel CLI from the folder — see bottom).

### 2. Import to Vercel
- Go to **vercel.com → Add New → Project → Import** your repo.
- Framework preset: **Other**. Root directory: the folder with `index.html`.
- Click **Deploy**. You'll get a live URL — the app already works (AI uses fallback until step 3).

### 3. Add your API key (this is the important part)
In Vercel: **Project → Settings → Environment Variables**, add:

| Name | Value | Notes |
|------|-------|-------|
| `OPENAI_API_KEY` | `sk-…` your key | if using OpenAI |
| `AI_MODEL` | e.g. `gpt-4o` | the model you have access to |
| `PROVIDER` | `openai` | or `anthropic` (see below) |

> **Using Claude/Anthropic instead?** Set `PROVIDER=anthropic`,
> `ANTHROPIC_API_KEY=sk-ant-…`, and `AI_MODEL=claude-3-5-sonnet-latest`
> (or whichever model you have).

Then **Redeploy** (Deployments → ⋯ → Redeploy) so the new env vars take effect.
That's it — the AI buttons now call the real model.

### Why the key goes here and NOT in the code
Anything in `index.html` / `app.js` is downloaded to every visitor's browser and
is fully readable — a key there would be stolen and your bill run up within hours.
`api/ai.js` runs on Vercel's servers; the key sits in `process.env` and never
leaves the server. The browser only ever talks to your own `/api/ai` endpoint.
**Never paste your key into any file in this folder.** Only into Vercel's
Environment Variables screen.

---

## Run it locally (optional)
```bash
npm i -g vercel        # one time
cd greenroom
vercel dev             # serves the site + /api/ai locally
```
Create a `.env` file (Vercel reads it for `vercel dev`) — **do not commit it**:
```
OPENAI_API_KEY=sk-...
AI_MODEL=gpt-4o
PROVIDER=openai
```

---

## Do you need a special "comedy agent"?
No. Use a model directly. The "comedy wrapper" is just the system prompt at the
top of `api/ai.js` — edit that to shape voice, rules, and what each feature does.
Don't fine-tune anything until you've shipped, have real usage, and hit a
specific limit a prompt can't fix.

---

## What's solid vs. what to add next
**Working now:** editable blocks, type/color coding, drag reorder, library, set
builder with runtime estimate, autosave, real AI calls (with offline fallback),
local callback detection, rhythm meter.

**Next upgrades (when you want multi-device / "and others"):**
1. **Database** — localStorage is per-browser. Add Supabase/Firebase (or Vercel
   Postgres) so bits sync across devices. The state shape in `app.js` (`bits`,
   `sets`) maps directly to tables.
2. **Accounts** — add auth (Supabase Auth / Clerk) to make it multi-user.
3. **Sharing & collab** — share a set by URL; real-time rooms later.
4. **Rate limiting** on `/api/ai` so a shared link can't burn your tokens.
