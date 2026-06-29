/* ============================================================================
   Greenroom — the whole app. Vanilla JS, no build step.
   State persists to localStorage. AI calls hit /api/ai (your serverless
   function); if that's unreachable, falls back to local suggestions.
============================================================================ */

const TYPES = {
  premise:   { label: "Premise",   color: "var(--premise)"   },
  setup:     { label: "Setup",     color: "var(--setup)"     },
  punchline: { label: "Punchline", color: "var(--punchline)" },
  tag:       { label: "Tag",       color: "var(--tag)"       },
  actout:    { label: "Act-out",   color: "var(--actout)"    },
  callback:  { label: "Callback",  color: "var(--callback)"  },
};
const ORDER = ["premise", "setup", "punchline", "tag", "actout", "callback"];
const STOP = new Set(("the and that with your you they them this then have just like into over only your about there their what when have").split(" "));

const uid = () => Math.random().toString(36).slice(2, 9);
const esc = (s) => (s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const mk = (type, text) => ({ id: uid(), type, text });

/* ---------- seed data (first run only) ---------- */
function seed() {
  const bits = [
    { id: "air", title: "Airport Security", tags: ["travel"], blocks: [
      mk("premise", "Airport security is the only place a grown adult will apologize to a plastic bin."),
      mk("setup", "They make you take your shoes off like the whole operation is theater."),
      mk("punchline", "Then they wave through a guy holding a water bottle — eight ounces of pure menace."),
      mk("actout", "(lifting the bottle, whispering) “I could end everything… but I’m thirsty.”"),
      mk("tag", "TSA: keeping the skies safe from hydration."),
      mk("callback", "And my shoes are still back in the bin, living their best life."),
    ]},
    { id: "self", title: "The Self-Checkout", tags: ["tech"], blocks: [
      mk("premise", "Self-checkout is a machine that makes you do a job and then accuses you of theft."),
      mk("setup", "“Unexpected item in the bagging area.”"),
      mk("punchline", "Ma’am, the unexpected item is my will to live."),
    ]},
    { id: "date", title: "Dating in Your 30s", tags: ["relationships"], blocks: [
      mk("premise", "Dating in your 30s is a background check with appetizers."),
      mk("setup", "Everyone’s profile says they “love to travel.”"),
      mk("punchline", "You went to Cancún once and cried at the swim-up bar."),
      mk("tag", "But sure — wanderlust."),
    ]},
    { id: "chat", title: "Group Chats", tags: ["friends"], blocks: [
      mk("setup", "My group chat has forty-one unread messages."),
      mk("punchline", "Not one of them is load-bearing."),
      mk("actout", "(squinting) “Haha so true” — sent to a photo of a sandwich."),
    ]},
    { id: "dough", title: "My Roommate’s Sourdough", tags: ["home"], blocks: [
      mk("premise", "My roommate has a sourdough starter."),
      mk("setup", "He named it. It has a name."),
      mk("punchline", "It has a name and I don’t have a chair."),
      mk("callback", "The starter gets its own shelf. I sit on a yoga ball."),
    ]},
    { id: "gym", title: "Going to the Gym (Once)", tags: ["health"], blocks: [
      mk("setup", "I bought a gym membership."),
      mk("punchline", "So technically I’m an athlete who’s resting."),
    ]},
  ];
  const sets = [
    { id: "set-friday", title: "Friday — The Stand", items: ["air", "self", "date", "chat", "dough"] },
    { id: "set-open", title: "Open Mic Rotation", items: ["dough", "gym", "self"] },
  ];
  return {
    bits, sets,
    screen: "editor", currentBitId: "air", currentSetId: "set-friday", currentBlockId: null,
    ai: { synonyms: true, punchup: true, funnier: false, premise: false, actout: false, rhythm: true, callback: true },
    aiOpen: true, focus: false,
    settings: { colorCoding: true, face: "serif" },
  };
}

/* ---------- persistence ---------- */
const KEY = "greenroom_v1";
let state;
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.bits) return s;
  } catch {}
  return seed();
}
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => localStorage.setItem(KEY, JSON.stringify(state)), 250);
}

/* ---------- selectors ---------- */
const bitById = (id) => state.bits.find(b => b.id === id);
const currentBit = () => bitById(state.currentBitId) || state.bits[0];
const currentSet = () => state.sets.find(s => s.id === state.currentSetId) || state.sets[0];
const currentBlock = () => {
  const b = currentBit();
  return b.blocks.find(x => x.id === state.currentBlockId) || b.blocks[0] || mk("setup", "");
};
function dominant(bit) {
  const c = {}; bit.blocks.forEach(b => c[b.type] = (c[b.type] || 0) + 1);
  return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] || "setup";
}
function bitWords(bit) { return bit.blocks.reduce((n, b) => n + (b.text.trim() ? b.text.trim().split(/\s+/).length : 0), 0); }
function estDur(bit) {
  const sec = Math.round(bitWords(bit) / 110 * 60) + bit.blocks.length * 2; // ~110 wpm + a beat per line
  return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
}
function styleLabel(bit) {
  const t = [...new Set(bit.blocks.map(b => b.type))];
  if (bit.blocks.length <= 2) return "One-liner";
  return t.slice(0, 3).map(x => TYPES[x].label).join(" · ");
}

/* ---------- AI client (real call + offline fallback) ---------- */
async function aiCall(feature, text) {
  const bit = currentBit();
  try {
    const r = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ feature, text, bit: { title: bit.title, blocks: bit.blocks.map(b => ({ type: b.type, text: b.text })) } }),
    });
    if (!r.ok) throw 0;
    const d = await r.json();
    if (Array.isArray(d.result) && d.result.length) return { result: d.result, live: true };
    throw 0;
  } catch {
    return { result: fallback(feature, text), live: false };
  }
}
const THES = {
  theater: ["a charade", "a performance", "pure pageantry", "community theater", "a bit"],
  menace: ["a threat", "a hazard", "a liability", "contraband", "a felony"],
};
function fallback(feature, text) {
  const w = (text || "").trim();
  switch (feature) {
    case "synonyms": return THES[w.toLowerCase()] || ["sharper", "weirder", "more specific", "punchier", "stranger"];
    case "funnier": return ["contraband", "a liability", "weapons-grade", "a felony"];
    case "punchup": return [
      w.replace(/\.$/, "") + " — and somehow that's allowed.",
      "Honestly? " + w.charAt(0).toLowerCase() + w.slice(1),
      w.replace(/\.$/, "") + ". Every single time.",
    ];
    case "premise": return [
      "What if the plastic bins have a union?",
      "Airport announcements, but they're passive-aggressive roommates.",
      "A TSA agent who's clearly going through a breakup.",
    ];
    case "actout": return [
      "Mime the slow belt removal while holding eye contact.",
      "Act out sincerely apologizing to the bin.",
    ];
    default: return [];
  }
}

/* ---------- transient UI state ---------- */
const sugg = { punchup: [], premise: [], actout: [] };
const loading = {};
let selRange = null, selBlockEl = null;

/* ============================================================================
   RENDER
============================================================================ */
const app = () => document.getElementById("app");

function render() {
  applySettings();
  app().innerHTML = `<div class="shell">${state.focus ? "" : rail()}${screen()}</div>`;
  bind();
}
function applySettings() {
  const r = document.documentElement;
  r.style.setProperty("--writeface", state.settings.face === "mono" ? "var(--mono)" : "var(--serif)");
  r.style.setProperty("--writesize", state.settings.face === "mono" ? "15px" : "19px");
}

function rail() {
  const bits = state.bits.slice(0, 8).map(b => `
    <button class="rail-bit ${b.id === state.currentBitId && state.screen === "editor" ? "active" : ""}" data-act="open" data-id="${b.id}">
      <span class="mix">${[...new Set(b.blocks.map(x => x.type))].slice(0, 4).map(t => `<span style="background:${TYPES[t].color}"></span>`).join("")}</span>
      <span class="t">${esc(b.title)}</span>
    </button>`).join("");
  return `<aside class="rail">
    <div class="logo"><div class="mark">G</div><div class="name">Greenroom</div></div>
    <button class="btn-new" data-act="new"><span style="font-size:16px;line-height:1">＋</span> New bit</button>
    <button class="nav ${state.screen === "library" ? "active" : ""}" data-act="go" data-screen="library"><span>▤</span> Library</button>
    <button class="nav ${state.screen === "setbuilder" ? "active" : ""}" data-act="go" data-screen="setbuilder"><span>▦</span> Set Builder</button>
    <div class="eyebrow rail-label">Recent bits</div>
    <div class="rail-list">${bits}</div>
    <div class="rail-foot"><div class="avatar">JD</div><div style="flex:1;min-width:0"><div style="font-size:12.5px;font-weight:600">Jordan</div><div style="font-size:10.5px;color:var(--ink3)">Saved locally</div></div></div>
  </aside>`;
}

function screen() {
  if (state.screen === "library") return library();
  if (state.screen === "setbuilder") return setbuilder();
  return editor() + (state.aiOpen && !state.focus ? aipanel() : "");
}

/* ---------- Library ---------- */
function library() {
  const cards = state.bits.map(b => `
    <div class="card" data-act="open" data-id="${b.id}">
      <div class="bar">${[...new Set(b.blocks.map(x => x.type))].map(t => `<span style="background:${TYPES[t].color}"></span>`).join("")}</div>
      <div class="ct">${esc(b.title)}</div>
      <div class="snip">${esc(b.blocks.find(x => x.type === "punchline")?.text || b.blocks[0]?.text || "Empty bit")}</div>
      <div class="meta"><span class="mono" style="font-size:10.5px;color:var(--ink3)">${styleLabel(b)}</span><span style="flex:1"></span><span style="font-size:11px;color:var(--ink4)">${estDur(b)}</span></div>
    </div>`).join("");
  const setCards = state.sets.map(s => {
    const members = s.items.map(bitById).filter(Boolean);
    const sec = members.reduce((n, m) => n + bitWords(m), 0) / 110 * 60;
    const dur = Math.floor(sec / 60) + ":" + String(Math.round(sec % 60)).padStart(2, "0");
    return `<div class="card-set" data-act="set-open" data-id="${s.id}">
      <div style="display:flex;align-items:center;gap:10px"><div style="font-size:17px;font-weight:700;flex:1;letter-spacing:-.01em">${esc(s.title)}</div><div class="mono" style="font-size:11px;color:#c9bfa9;background:rgba(255,255,255,.08);padding:3px 8px;border-radius:6px">${dur}</div></div>
      <div class="bars">${members.map(m => `<span style="background:${TYPES[dominant(m)].color}"></span>`).join("")}</div>
      <div class="mono" style="font-size:12px;color:#b9b0a0">${members.length} bits in rotation</div>
    </div>`;
  }).join("");
  return `<main class="main">
    <div class="head" style="align-items:flex-end;padding:26px 36px 18px">
      <div style="flex:1"><div class="eyebrow" style="margin-bottom:4px">${state.bits.length} bits · ${state.sets.length} sets</div><div class="title-xl">Library</div></div>
      <div class="search"><span style="color:var(--ink4)">⌕</span><input placeholder="Search bits, tags, lines…" data-search></div>
    </div>
    <div class="chips">${["All","Bits","Sets","#travel","#tech"].map((c,i)=>`<div class="chip ${i===0?"on":""}">${c}</div>`).join("")}</div>
    <div class="lib-body">
      <div class="eyebrow" style="margin-bottom:12px">Bits</div>
      <div class="grid" style="margin-bottom:34px">${cards}</div>
      <div class="eyebrow" style="margin-bottom:12px">Sets</div>
      <div class="grid">${setCards}</div>
    </div>
  </main>`;
}

/* ---------- Editor ---------- */
function editor() {
  const bit = currentBit();
  const legend = ORDER.map(k => `<div class="it"><span class="dot" style="background:${TYPES[k].color}"></span><span class="lb">${TYPES[k].label}</span></div>`).join("");
  const blocks = bit.blocks.map(b => {
    const m = TYPES[b.type];
    return `<div class="block ${state.settings.colorCoding ? "" : "nocolor"} ${b.id === state.currentBlockId ? "sel" : ""}" data-block="${b.id}" style="--c:${m.color};--tint:${tint(b.type)}">
      <div class="grip" draggable="true" data-grip="${b.id}">⠿</div>
      <div class="row"><button class="type-tag" data-act="cycle" data-block="${b.id}" title="Click to change type">${m.label}</button><button class="del" data-act="del" data-block="${b.id}">✕</button></div>
      <div class="txt" contenteditable="true" data-edit="${b.id}" data-ph="Write a ${m.label.toLowerCase()}…">${esc(b.text)}</div>
    </div>`;
  }).join("");
  return `<main class="main">
    <div class="head">
      <div style="flex:1 1 180px;min-width:180px"><div class="eyebrow" style="margin-bottom:3px">Bit · draft · autosaved</div><div class="title-lg" contenteditable="true" data-title style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;outline:none">${esc(bit.title)}</div></div>
      <button class="btn-ghost" data-act="toggle-color" title="Color coding">${state.settings.colorCoding ? "● Colors" : "○ Colors"}</button>
      <button class="btn-ghost" data-act="toggle-face" title="Writing font">${state.settings.face === "mono" ? "Mono" : "Serif"}</button>
      <button class="btn-ghost" data-act="toggle-focus">${state.focus ? "✕ Exit focus" : "□ Focus"}</button>
      <button class="btn-accent" data-act="toggle-panel">${state.aiOpen ? "Hide AI" : "Show AI"}</button>
    </div>
    <div class="doc-wrap"><div class="doc">
      <div class="legend"><span class="eyebrow" style="margin-right:2px">Structure</span>${legend}</div>
      ${blocks}
      <button class="add-line" data-act="add-line">＋ add line</button>
    </div></div>
  </main>`;
}
function tint(type) {
  const map = { premise: "rgba(138,129,117,.06)", setup: "rgba(47,110,79,.07)", punchline: "rgba(196,69,47,.07)", tag: "rgba(176,125,30,.08)", actout: "rgba(47,100,120,.07)", callback: "rgba(122,74,120,.07)" };
  return state.settings.colorCoding ? map[type] : "transparent";
}

/* ---------- AI panel ---------- */
function aipanel() {
  const blk = currentBlock();
  const m = TYPES[blk.type];
  const feats = [
    ["synonyms", "Synonyms", "Select a word to swap it"],
    ["punchup", "Punch-up", "Alternate punchlines"],
    ["funnier", "Funnier word", "Select a word to sharpen"],
    ["premise", "Premise spark", "Fresh angles"],
    ["actout", "Act-out ideas", "Physical bits"],
    ["rhythm", "Rhythm & timing", "Beats to the laugh"],
    ["callback", "Callback finder", "Threads across the bit"],
  ];
  const toggles = feats.map(([k, n, d]) => `
    <div class="toggle-row"><div class="lab"><div class="n">${n}</div><div class="d">${d}</div></div>
      <button class="switch ${state.ai[k] ? "on" : ""}" data-act="toggle-feat" data-feat="${k}"><span class="knob"></span></button></div>`).join("");

  let body = "";
  if (state.ai.punchup) body += genSection("punchup", "Punch-up", "Generate alternates", "r", (s, i) =>
    `<div class="sugg"><div class="s">${esc(s)}</div><button class="use r" data-act="use" data-feat="punchup" data-i="${i}">Use this</button></div>`);
  if (state.ai.premise) body += genSection("premise", "Premise spark", "Generate premises", "g", (s, i) =>
    `<div class="sugg"><div class="s">${esc(s)}</div><button class="use g" data-act="use" data-feat="premise" data-i="${i}">Add as premise</button></div>`);
  if (state.ai.actout) body += genSection("actout", "Act-out ideas", "Generate act-outs", "b", (s, i) =>
    `<div class="sugg"><div class="s">${esc(s)}</div><button class="use b" data-act="use" data-feat="actout" data-i="${i}">Add act-out</button></div>`);
  if (state.ai.rhythm) body += rhythmSection(blk);
  if (state.ai.callback) body += callbackSection();
  if (state.ai.synonyms || state.ai.funnier) body += `<div class="note"><span class="x">✎</span><div class="t">Select a word in your bit, then choose ${state.ai.synonyms ? "<b>Synonyms</b>" : ""}${state.ai.synonyms && state.ai.funnier ? " or " : ""}${state.ai.funnier ? "<b>Funnier</b>" : ""} to swap it inline.</div></div>`;

  return `<aside class="ai">
    <div class="ai-head"><div class="top"><span class="dot"></span><h3>AI Assist</h3><span style="flex:1"></span><span class="mono" style="font-size:10px;color:var(--ink3)">your key · model</span></div>
      <div class="sub">Turn on only what helps. Nothing runs until you ask.</div></div>
    <div class="ai-body">
      ${toggles}
      <div class="divider"></div>
      <div class="eyebrow" style="margin:0 4px 6px">Working on · ${m.label}</div>
      <div class="working" style="--c:${m.color}">${esc(blk.text) || "<span style='color:var(--ink4)'>empty line</span>"}</div>
      ${body}
    </div>
  </aside>`;
}
function genSection(feat, name, btn, cls, row) {
  const items = sugg[feat] || [];
  const ld = loading[feat];
  return `<div class="mod-h"><span class="n">${name}</span>${items.length ? `<span class="c">${items.length} ideas</span>` : ""}</div>
    <button class="gen" data-act="gen" data-feat="${feat}" ${ld ? "disabled" : ""}>${ld ? `<span class="spinner"></span> Thinking…` : `✦ ${btn}`}</button>
    ${items.map((s, i) => row(s, i)).join("")}
    <div style="height:14px"></div>`;
}
function rhythmSection(blk) {
  const words = (blk.text || "").trim().split(/\s+/).filter(Boolean).length;
  const beats = Math.max(1, Math.round(words / 2.4));
  const tip = words > 15 ? "Long wind-up — trim a couple words before the turn so the laugh lands faster." : words === 0 ? "Write a line to see its timing." : "Tight setup. Clean beat into the punch.";
  return `<div class="mod-h"><span class="n">Rhythm & timing</span></div>
    <div class="meter"><div class="stats">
      <div><div class="num">${words}</div><div class="lb">WORDS</div></div>
      <div><div class="num">${beats}</div><div class="lb">BEATS TO LAUGH</div></div>
    </div><div class="tip">${tip}</div></div>`;
}
function callbackSection() {
  const bit = currentBit();
  const map = {};
  bit.blocks.forEach((b, i) => {
    [...new Set((b.text.toLowerCase().match(/[a-z']{4,}/g) || []))].forEach(w => {
      if (STOP.has(w)) return; (map[w] = map[w] || new Set()).add(i);
    });
  });
  const found = Object.entries(map).filter(([, s]) => s.size >= 2).slice(0, 4).map(([w, s]) => {
    const idx = [...s].sort((a, b) => a - b);
    return `<div class="cb"><span class="ic" style="background:rgba(47,110,79,.12);color:var(--setup)">↩</span><div><div class="a">“${esc(w)}”</div><div class="de">${TYPES[bit.blocks[idx[0]].type].label} → ${TYPES[bit.blocks[idx[idx.length-1]].type].label}, line ${idx[idx.length-1]+1}</div></div></div>`;
  }).join("");
  return `<div class="mod-h"><span class="n">Callback finder</span></div>${found || `<div class="cb"><span class="ic" style="background:rgba(176,125,30,.12);color:var(--tag)">•</span><div><div class="a">No threads yet</div><div class="de">repeat an image to set up a callback</div></div></div>`}<div style="height:14px"></div>`;
}

/* ---------- Set builder ---------- */
function setbuilder() {
  const set = currentSet();
  const members = set.items.map(bitById).filter(Boolean);
  const totalSec = members.reduce((n, m) => n + bitWords(m), 0) / 110 * 60 + members.length * 2;
  const total = Math.floor(totalSec / 60) + ":" + String(Math.round(totalSec % 60)).padStart(2, "0");
  const palette = state.bits.filter(b => !set.items.includes(b.id));

  const cards = members.map((b, i) => {
    const counts = {}; b.blocks.forEach(x => counts[x.type] = (counts[x.type] || 0) + 1);
    const tot = b.blocks.length || 1;
    const mix = Object.entries(counts).map(([t, c]) => `<span style="width:${c / tot * 100}%;background:${TYPES[t].color}"></span>`).join("");
    return `<div class="set-card" data-setitem="${b.id}" data-idx="${i}">
      <div class="num">${i + 1}</div>
      <div class="grip" draggable="true" data-setgrip="${i}">⠿</div>
      <div class="body"><div class="tr"><div class="n">${esc(b.title)}</div><div class="d">${estDur(b)}</div></div><div class="mix">${mix}</div></div>
      <button class="rm" data-act="set-rm" data-id="${b.id}">✕</button>
    </div>`;
  }).join("");

  const pal = palette.length ? palette.map(p => `
    <div class="pal-item" draggable="true" data-palette="${p.id}">
      <span style="color:var(--ink4);font-size:12px;letter-spacing:1px">⠿</span>
      <div class="t"><div class="n">${esc(p.title)}</div><div class="d">${estDur(p)}</div></div>
      <button class="pal-add" data-act="pal-add" data-id="${p.id}">＋</button>
    </div>`).join("") : `<div style="font-size:12px;color:var(--ink4);padding:6px 2px">Every bit is in this set.</div>`;

  return `<main class="main">
    <div class="head" style="padding:22px 32px 18px">
      <div style="flex:1"><div class="eyebrow" style="margin-bottom:3px">Set list · ${members.length} bits</div><div class="title-lg" contenteditable="true" data-settitle style="outline:none">${esc(set.title)}</div></div>
      <div class="pill"><span style="font-size:12px">◷</span><span class="mono" style="font-size:15px;font-weight:700">${total}</span><span style="font-size:11px;color:#b9b0a0">est. runtime</span></div>
    </div>
    <div class="set-shell">
      <aside class="palette"><div class="eyebrow" style="margin-bottom:11px">Bit library · drag in →</div>${pal}<div style="font-size:11px;color:var(--ink4);line-height:1.5;margin-top:8px">Drag a bit in, or tap ＋. Reorder by dragging cards.</div></aside>
      <div class="set-body" data-setdropzone><div class="set-inner">${cards}<div class="dropzone" data-setdropzone>drop a bit here to add it to the set</div></div></div>
    </div>
  </main>`;
}

/* ============================================================================
   EVENTS
============================================================================ */
function bind() {
  // editable block text
  app().querySelectorAll("[data-edit]").forEach(el => {
    el.addEventListener("input", () => { const b = currentBit().blocks.find(x => x.id === el.dataset.edit); if (b) { b.text = el.innerText; save(); refreshPanelSoon(); } });
    el.addEventListener("focus", () => { state.currentBlockId = el.dataset.edit; refreshPanel(); markSelected(el.dataset.edit); });
  });
  const title = app().querySelector("[data-title]");
  if (title) title.addEventListener("input", () => { currentBit().title = title.innerText.trim() || "Untitled"; save(); });
  const stitle = app().querySelector("[data-settitle]");
  if (stitle) stitle.addEventListener("input", () => { currentSet().title = stitle.innerText.trim() || "Untitled set"; save(); });
  const sb = app().querySelector("[data-search]");
  if (sb) sb.addEventListener("input", () => {/* hook for filtering — wired to data store */});

  // block drag reorder
  app().querySelectorAll("[data-grip]").forEach(g => {
    g.addEventListener("dragstart", e => { dragBlock = g.dataset.grip; e.dataTransfer.effectAllowed = "move"; });
  });
  app().querySelectorAll(".block").forEach(bl => {
    bl.addEventListener("dragover", e => { e.preventDefault(); bl.classList.add("drag-over"); });
    bl.addEventListener("dragleave", () => bl.classList.remove("drag-over"));
    bl.addEventListener("drop", e => { e.preventDefault(); bl.classList.remove("drag-over"); reorderBlocks(dragBlock, bl.dataset.block); dragBlock = null; });
  });

  // set builder drag
  app().querySelectorAll("[data-setgrip]").forEach(g => g.addEventListener("dragstart", e => { dragSet = +g.dataset.setgrip; dragPal = null; e.dataTransfer.effectAllowed = "move"; }));
  app().querySelectorAll("[data-palette]").forEach(p => p.addEventListener("dragstart", e => { dragPal = p.dataset.palette; dragSet = null; e.dataTransfer.effectAllowed = "copy"; }));
  app().querySelectorAll(".set-card").forEach(c => {
    c.addEventListener("dragover", e => { e.preventDefault(); c.classList.add("drag-over"); });
    c.addEventListener("dragleave", () => c.classList.remove("drag-over"));
    c.addEventListener("drop", e => { e.preventDefault(); c.classList.remove("drag-over"); onSetDrop(+c.dataset.idx); });
  });
  app().querySelectorAll("[data-setdropzone]").forEach(z => {
    z.addEventListener("dragover", e => { e.preventDefault(); if (z.classList.contains("dropzone")) z.classList.add("over"); });
    z.addEventListener("dragleave", () => z.classList.remove("over"));
    z.addEventListener("drop", e => { e.preventDefault(); z.classList.remove("over"); onSetDrop(currentSet().items.length); });
  });
}
function markSelected(id) {
  app().querySelectorAll(".block").forEach(b => b.classList.toggle("sel", b.dataset.block === id));
}
let panelTimer;
function refreshPanelSoon() { clearTimeout(panelTimer); panelTimer = setTimeout(refreshPanel, 350); }
function refreshPanel() {
  if (state.screen !== "editor" || !state.aiOpen || state.focus) return;
  const old = app().querySelector(".ai");
  if (old) old.outerHTML = aipanel(); // editor doc untouched → caret preserved
  // re-bind only panel buttons handled by global delegation; nothing else needed
}

let dragBlock = null, dragSet = null, dragPal = null;
function reorderBlocks(fromId, toId) {
  if (!fromId || fromId === toId) return;
  const b = currentBit(); const arr = b.blocks;
  const fi = arr.findIndex(x => x.id === fromId), ti = arr.findIndex(x => x.id === toId);
  if (fi < 0 || ti < 0) return;
  const [x] = arr.splice(fi, 1); arr.splice(ti, 0, x); save(); render();
}
function onSetDrop(toIdx) {
  const set = currentSet();
  if (dragPal) { set.items.splice(Math.min(toIdx, set.items.length), 0, dragPal); dragPal = null; save(); render(); return; }
  if (dragSet != null && dragSet !== toIdx) { const [x] = set.items.splice(dragSet, 1); set.items.splice(toIdx, 0, x); dragSet = null; save(); render(); }
}

/* delegated clicks */
document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-act]");
  // synonym popover pick
  const syn = e.target.closest("[data-synpick]");
  if (syn) { applySwap(syn.dataset.synpick); return; }
  if (!t && !e.target.closest(".synpop") && !e.target.closest(".seltool")) hideSyn();
  if (!t) return;
  const act = t.dataset.act;
  if (act === "go") { state.screen = t.dataset.screen; save(); render(); }
  else if (act === "new") { const b = { id: uid(), title: "Untitled bit", tags: [], blocks: [mk("setup", "")] }; state.bits.unshift(b); state.currentBitId = b.id; state.currentBlockId = b.blocks[0].id; state.screen = "editor"; save(); render(); }
  else if (act === "open") { state.currentBitId = t.dataset.id; state.currentBlockId = currentBit().blocks[0]?.id || null; state.screen = "editor"; save(); render(); }
  else if (act === "set-open") { state.currentSetId = t.dataset.id; state.screen = "setbuilder"; save(); render(); }
  else if (act === "cycle") { const b = currentBit().blocks.find(x => x.id === t.dataset.block); if (b) { b.type = ORDER[(ORDER.indexOf(b.type) + 1) % ORDER.length]; save(); render(); } }
  else if (act === "del") { const b = currentBit(); b.blocks = b.blocks.filter(x => x.id !== t.dataset.block); save(); render(); }
  else if (act === "add-line") { const b = currentBit(); const nb = mk("setup", ""); b.blocks.push(nb); state.currentBlockId = nb.id; save(); render(); setTimeout(() => app().querySelector(`[data-edit="${nb.id}"]`)?.focus(), 0); }
  else if (act === "toggle-feat") { state.ai[t.dataset.feat] = !state.ai[t.dataset.feat]; save(); refreshPanel(); }
  else if (act === "toggle-panel") { state.aiOpen = !state.aiOpen; save(); render(); }
  else if (act === "toggle-focus") { state.focus = !state.focus; save(); render(); }
  else if (act === "toggle-color") { state.settings.colorCoding = !state.settings.colorCoding; save(); render(); }
  else if (act === "toggle-face") { state.settings.face = state.settings.face === "mono" ? "serif" : "mono"; save(); render(); }
  else if (act === "gen") { await generate(t.dataset.feat); }
  else if (act === "use") { useSuggestion(t.dataset.feat, +t.dataset.i); }
  else if (act === "pal-add") { currentSet().items.push(t.dataset.id); save(); render(); }
  else if (act === "set-rm") { const s = currentSet(); s.items = s.items.filter(x => x !== t.dataset.id); save(); render(); }
});

async function generate(feat) {
  loading[feat] = true; refreshPanel();
  const text = currentBlock().text;
  const { result, live } = await aiCall(feat, text);
  sugg[feat] = result; loading[feat] = false; refreshPanel();
  if (!live) toast("Offline suggestions — deploy the API to get live AI");
}
function useSuggestion(feat, i) {
  const s = sugg[feat]?.[i]; if (s == null) return;
  const bit = currentBit();
  if (feat === "punchup") { const b = bit.blocks.find(x => x.id === state.currentBlockId) || bit.blocks[0]; if (b) b.text = s; }
  else if (feat === "premise") { bit.blocks.unshift(mk("premise", s)); }
  else if (feat === "actout") { const idx = bit.blocks.findIndex(x => x.id === state.currentBlockId); bit.blocks.splice(idx < 0 ? bit.blocks.length : idx + 1, 0, mk("actout", s)); }
  save(); render();
}

/* ---------- selection toolbar + synonym swap ---------- */
const seltool = document.createElement("div");
seltool.className = "seltool"; seltool.style.display = "none";
document.body.appendChild(seltool);
let synpop = null;

document.addEventListener("mouseup", (e) => {
  if (e.target.closest(".seltool") || e.target.closest(".synpop")) return;
  setTimeout(() => {
    const sel = window.getSelection();
    const within = e.target.closest && e.target.closest("[data-edit]");
    if (!sel || sel.isCollapsed || !within || !sel.toString().trim() || (!state.ai.synonyms && !state.ai.funnier)) { seltool.style.display = "none"; return; }
    selRange = sel.getRangeAt(0).cloneRange(); selBlockEl = within;
    const r = selRange.getBoundingClientRect();
    seltool.innerHTML = (state.ai.synonyms ? `<button data-seltool="synonyms">Synonyms</button>` : "") + (state.ai.funnier ? `<button data-seltool="funnier">Funnier</button>` : "");
    seltool.style.left = (r.left + r.width / 2) + "px";
    seltool.style.top = (r.top - 8) + "px";
    seltool.style.display = "flex";
  }, 0);
});
seltool.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-seltool]"); if (!b) return;
  const word = selRange.toString().trim();
  seltool.style.display = "none";
  const r = selRange.getBoundingClientRect();
  openSyn(r, "Thinking…", []);
  const { result } = await aiCall(b.dataset.seltool, word);
  openSyn(r, word, result);
});
function openSyn(rect, word, opts) {
  hideSyn();
  synpop = document.createElement("div");
  synpop.className = "synpop";
  synpop.style.left = (rect.left + rect.width / 2 - 92) + "px";
  synpop.style.top = (rect.bottom + 6) + "px";
  synpop.innerHTML = `<div class="h">Swap · ${esc(word)}</div>` + (opts.length ? opts.map(o => `<button data-synpick="${esc(o)}">${esc(o)}</button>`).join("") : `<div class="empty">…</div>`);
  document.body.appendChild(synpop);
}
function hideSyn() { if (synpop) { synpop.remove(); synpop = null; } }
function applySwap(text) {
  if (!selRange || !selBlockEl) return hideSyn();
  try {
    selRange.deleteContents();
    selRange.insertNode(document.createTextNode(text));
    const b = currentBit().blocks.find(x => x.id === selBlockEl.dataset.edit);
    if (b) { b.text = selBlockEl.innerText; save(); }
  } catch {}
  hideSyn(); refreshPanel();
}

/* ---------- toast ---------- */
let toastEl;
function toast(msg) {
  if (toastEl) toastEl.remove();
  toastEl = document.createElement("div"); toastEl.className = "toast"; toastEl.textContent = msg;
  document.body.appendChild(toastEl);
  setTimeout(() => { toastEl?.remove(); toastEl = null; }, 2600);
}

/* ---------- go ---------- */
state = load();
render();
