import { App } from "@modelcontextprotocol/ext-apps";
import type { MapData } from "../map.ts";
import body from "./body-data.json";
import { createBody, type Body3D } from "./gl.ts";

type Data = MapData & { focus?: string | null };
type Lens = "volume" | "recency" | "strength";
type View = "all" | "front" | "back" | "side" | "3d";
const root = document.getElementById("app")!, $ = <T extends Element = HTMLElement>(q: string) => root.querySelector<T>(q)!;
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
let data: Data | null = (window as any).BODYOS_DATA, app: App | null = null, gl3: Body3D | null = null, yaw = 0.45;
const S = { period: 30, lens: "volume" as Lens, view: "all" as View, sel: null as string | null };

const stat = (id: string) => data!.periods[S.period].find((x) => x.id === id)!, mus = (id: string) => data!.muscles.find((x) => x.id === id)!;
const weeks = () => Math.max(7, Math.min(S.period, data!.first_workout ? (Date.parse(data!.as_of) - Date.parse(data!.first_workout)) / 864e5 + 1 : S.period)) / 7;
// Colour and label
function level(id: string, side?: "L" | "R"): { c: string; none?: boolean; t: string } {
  const s = stat(id), m = mus(id), [lo, hi] = m.guide;
  if (S.lens === "recency") { const d = m.days; return d === null ? { c: "none", none: true, t: "No record" } : { c: d <= 2 ? "h4" : d <= 5 ? "h3" : d <= 9 ? "h2" : d <= 14 ? "h1" : "none", none: d > 14, t: d === 0 ? "Today" : d === 1 ? "Yesterday" : `${d} days ago` }; }
  if (S.lens === "strength") { const v = s.str; return v === null ? { c: "none", none: true, t: "No comparison" } : { c: v >= 1.5 ? "up" : v <= -1.5 ? "down" : "flat", t: `${v > 0 ? "+" : ""}${v}%` }; }
  const w = side ? (side === "L" ? s.l : s.r) / weeks() : s.pw;
  return { c: !w ? "none" : w < lo / 2 ? "h1" : w < lo ? "h2" : w <= hi ? "h3" : "h4", none: !w, t: `${Math.round(w * 10) / 10}/wk` };
}
const LEGEND: Record<Lens, [string, string][]> = {
  volume: [["none", "None"], ["h1", "Under half the guide"], ["h2", "Under guide"], ["h3", "In guide range"], ["h4", "Above guide"]],
  recency: [["h4", "0-2 days ago"], ["h3", "3-5"], ["h2", "6-9"], ["h1", "10-14"], ["none", "Longer or never"]],
  strength: [["up", "Stronger"], ["flat", "About the same"], ["down", "Weaker"], ["none", "No comparison"]],
};
const seg = (name: string, label: string, cur: unknown, opts: [unknown, string][]) => `<div class="seg" role="group" aria-label="${label}">${opts.map(([v, t]) => `<button data-${name}="${v}" aria-pressed="${v === cur}">${t}</button>`).join("")}</div>`;

function figure(k: "front" | "back" | "side") {
  const v = body.views[k];
  return `<figure style="flex:${v.w} 1 0"><svg viewBox="0 0 ${v.w} ${v.h}" role="img" aria-label="${k} view of the body. The list shows the same values as text."><path d="${v.outline}" fill="var(--body)"/>${v.regions.map((r) => { const l = level(r.m, r.s as "L" | "R"); return `<path class="r ${l.none ? "none" : ""} ${S.sel === r.m ? "sel" : ""}" data-m="${r.m}" d="${r.d}" fill="var(--${l.c})"><title>${esc(mus(r.m).label)}, ${r.s === "L" ? "left" : "right"}: ${esc(l.t)}</title></path>`; }).join("")}<path class="shade" d="${v.shade}"/></svg><figcaption>${{ front: "Front", back: "Back", side: "Left side" }[k]}</figcaption></figure>`;
}
function colors() {
  const cs = getComputedStyle(document.documentElement), rgb = (n: string) => { const h = cs.getPropertyValue("--" + n).trim(); return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); }, out = new Float32Array(144);
  out.set(rgb("body"), 0); body.ids.forEach((id, i) => { out.set(rgb(level(id, "L").c), 3 + i * 6); out.set(rgb(level(id, "R").c), 6 + i * 6); }); return out;
}
function rowsHtml() {
  const regs = ["Push", "Pull", "Core", "Legs"];
  return regs.map((g) => `<p class="region">${g}</p><ul class="rows">${data!.muscles.filter((m) => m.region === g).map((m) => {
    const s = stat(m.id), l = level(m.id), max = 24, pct = (v: number) => Math.min(100, (v / max) * 100);
    const bar = S.lens === "volume" ? `<em style="width:${pct(s.pw)}%;background:var(--${l.c})"></em><u style="left:${pct(m.guide[0])}%;right:${100 - pct(m.guide[1])}%"></u>` : S.lens === "recency" ? `<em style="width:${m.days === null ? 0 : Math.max(0, 100 - (m.days / 15) * 100)}%;background:var(--${l.c})"></em>` : s.str === null ? "" : `<em style="left:${s.str < 0 ? 50 - Math.min(50, -s.str * 2.5) : 50}%;width:${Math.min(50, Math.abs(s.str) * 2.5)}%;background:var(--${l.c})"></em>`;
    return `<li><button class="row" data-m="${m.id}"><b>${m.label}</b><span class="track">${bar}</span><span>${l.t}</span></button></li>`;
  }).join("")}</ul>`).join("");
}
const WORD: Record<string, string> = { "not trained": "Not trained in this period", low: "Below the general guide", "in range": "Within the general guide", high: "Above the general guide" };
const fmt = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
function detail(id: string) {
  const m = mus(id), s = stat(id), sore = data!.soreness.find((x) => x.id === id), mx = Math.max(m.guide[1] * 0.6, ...m.weeks), uneven = Math.abs(s.l - s.r) >= 1;
  const bars = m.weeks.map((w, i) => { const h = w ? Math.max(2, (w / mx) * 68) : 1; return `<g data-w="${i}"><rect x="${i * 25}" y="0" width="25" height="80" fill="transparent"/><rect x="${i * 25 + 3}" y="${72 - h}" width="19" height="${h}" rx="2" fill="var(--${w ? "h3" : "line"})"/></g>`; }).join("");
  const week = (i: number) => { const e = new Date(data!.as_of + "T00:00:00Z"), mon = new Date(+e - ((e.getUTCDay() + 6) % 7) * 864e5 - (11 - i) * 7 * 864e5); return fmt(mon.toISOString().slice(0, 10)); };
  const dl: [string, string][] = [["Sets a week", `${s.pw} (guide ${m.guide[0]}-${m.guide[1]})`], ["Sessions", `${s.n} in ${S.period} days`], ["Last trained", m.last ? `${fmt(m.last)}${m.days ? `, ${m.days} day${m.days === 1 ? "" : "s"} ago` : ", today"}` : "No record"]];
  if (s.prev !== null) dl.push([`Total sets, previous ${S.period} days`, `${s.sets} now, ${s.prev} before`]);
  if (s.str !== null) dl.push(["Estimated strength change", `${s.str > 0 ? "+" : ""}${s.str}%`]);
  if (uneven) dl.push(["Left and right sets", `${s.l} left, ${s.r} right`]);
  setTimeout(() => root.querySelectorAll<SVGGElement>("[data-w]").forEach((g) => { const show = () => { $(".tip").textContent = `Week of ${week(+g.dataset.w!)}: ${m.weeks[+g.dataset.w!]} sets`; }; g.onpointerenter = show; g.onclick = show; }));
  return `<button class="back" data-back>&larr; All muscles</button><p class="big">${m.label}</p><p class="status">${WORD[s.st]}</p>${sore ? `<p class="flag">Soreness ${sore.value}/10 on ${fmt(sore.date!)}</p>` : ""}
  <dl>${dl.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join("")}</dl>
  <h2>Sets per week, last 12 weeks</h2><svg class="chart" viewBox="0 0 300 80" preserveAspectRatio="none" role="img" aria-label="Weekly sets, oldest first: ${m.weeks.join(", ")}">${bars}</svg><p class="tip">${week(0)} to ${week(11)}. Highest week: ${Math.max(...m.weeks)} sets.</p>
  ${m.ex.length ? `<h2>Main exercises, last 90 days</h2><dl>${m.ex.map(([n, v]) => `<dt>${esc(n)}</dt><dd>${v} sets</dd>`).join("")}</dl>` : ""}
  <h2>Body measurements, last 90 days</h2>${m.meas.length ? `<dl>${m.meas.map((x) => `<dt>${x.side ? x.side[0].toUpperCase() + x.side.slice(1) + " " : ""}${x.side ? x.name : x.name[0].toUpperCase() + x.name.slice(1)}</dt><dd>${x.cm} cm${x.change === null ? "" : ` (${x.change > 0 ? "+" : ""}${x.change})`}</dd>`).join("")}</dl>` : `<p class="status">No related measurement logged.</p>`}
  ${app ? `<button class="ask" data-ask="${id}">Ask how to train this</button>` : ""}<p class="note">Sets and strength show training activity. They do not prove muscle growth. Measurements can also change with fat and water.</p>`;
}
function render() {
  if (!data) return;
  const trained = data.periods[S.period].some((x) => x.sets), keep = $(".side")?.scrollTop ?? 0;
  if (!$(".grid")) root.innerHTML = `<header><h1>Body map</h1><div id="per"></div></header><div class="bar"><div id="view" style="display:contents"></div><div id="lens" style="display:contents"></div></div><div class="grid"><section class="stage" aria-label="Body"><div id="stage"></div><div class="legend"></div></section><section class="side" aria-label="Muscles"></section></div>`;
  $("#per").innerHTML = seg("period", "Period", S.period, [[7, "7 days"], [14, "14"], [30, "30"], [90, "90"]]);
  $("#view").innerHTML = seg("view", "View", S.view, [["all", "All"], ["front", "Front"], ["back", "Back"], ["side", "Side"], ["3d", "3D"]]);
  $("#lens").innerHTML = seg("lens", "Colour by", S.lens, [["volume", "Volume"], ["recency", "Last trained"], ["strength", "Strength"]]);
  $(".legend").innerHTML = LEGEND[S.lens].map(([c, t]) => `<span><i class="${c}" style="background:var(--${c})"></i>${t}</span>`).join("");
  $(".side").innerHTML = S.sel ? detail(S.sel) : `${trained ? "" : `<p class="flag">No sets logged in the last ${S.period} days.</p>`}<h2>${{ volume: "Sets per week", recency: "Time since last trained", strength: "Change in estimated strength" }[S.lens]}</h2>${S.lens === "volume" ? `<p class="status" style="margin:0">The marked span on each bar is a general weekly guide.</p>` : ""}${rowsHtml()}<p class="note">This map shows training activity, not muscle size.</p>`;
  $(".side").scrollTop = S.sel ? 0 : keep;
  const st = $("#stage");
  if (S.view === "3d") {
    const paint = () => gl3?.setColors(colors(), S.sel ? body.ids.indexOf(S.sel) + 1 : -1);
    if (!st.querySelector("canvas")) {
      st.innerHTML = `<canvas tabindex="0" role="img" aria-label="3D body. Use the left and right arrow keys to turn it."></canvas><p class="hint">Drag to turn. Tap a muscle for details.</p>`;
      createBody(st.querySelector("canvas")!, body.mesh, yaw, (l) => pick(l ? body.ids[(l - 1) >> 1] : null)).then((g) => { if (S.view !== "3d") return g.destroy(); gl3 = g; paint(); }).catch((e) => { st.innerHTML = `<p class="msg">${esc(e.message)} The other views show the same information.</p>`; });
    } else paint();
  } else {
    if (gl3) { yaw = gl3.yaw; gl3.destroy(); gl3 = null; }
    const v = S.view === "all" ? (["front", "back", "side"] as const) : [S.view]; st.innerHTML = `<div class="figs" style="max-width:${Math.round(((v as ("front" | "back" | "side")[]).reduce((n, k) => n + body.views[k].w, 0) / 182) * 500)}px">${(v as ("front" | "back" | "side")[]).map(figure).join("")}</div>`;
  }
}
const pick = (m: string | null) => { S.sel = m === S.sel ? null : m; render(); };
root.addEventListener("click", (e) => {
  const t = (e.target as Element).closest<HTMLElement>("[data-m],[data-period],[data-view],[data-lens],[data-back],[data-ask]"); if (!t) return; const d = t.dataset;
  if (d.ask) { const m = mus(d.ask).label.toLowerCase(); app?.sendMessage({ role: "user", content: [{ type: "text", text: `How should I train my ${m} over the next two weeks, based on my BodyOS history and recovery?` }] }).catch(() => {}); return; }
  if (d.m) return pick(d.m);
  const sel = d.period ? `[data-period="${d.period}"]` : d.view ? `[data-view="${d.view}"]` : d.lens ? `[data-lens="${d.lens}"]` : ".row";
  if (d.period) S.period = +d.period; if (d.view) S.view = d.view as View; if (d.lens) S.lens = d.lens as Lens; if (d.back !== undefined) S.sel = null;
  render(); $(sel)?.focus({ preventScroll: true });
});
const load = (d: Data) => { data = d; S.period = d.period; S.sel = d.focus ?? null; render(); };
const theme = (t?: string) => { document.documentElement.dataset.theme = t ?? (matchMedia("(prefers-color-scheme:dark)").matches ? "dark" : "light"); render(); };
const fail = (t: string) => { if (!data) root.innerHTML = `<p class="msg" role="alert">${esc(t)}</p>`; };

if (data) { const q = new URLSearchParams(location.hash.slice(1)); if (q.get("view")) S.view = q.get("view") as View; const d = data; theme(q.get("theme") ?? undefined); load(d); matchMedia("(prefers-color-scheme:dark)").onchange = () => theme(); }
else if (window.parent === window) fail("There is no data here. Ask your assistant to show your body map.");
else {
  app = new App({ name: "BodyOS body map", version: "0.1.0" }, {});
  app.addEventListener("toolresult", (r: any) => { if (r.structuredContent?.muscles) load(r.structuredContent); else fail(r.isError ? r.content?.[0]?.text ?? "The body map could not be loaded." : "The body map arrived without data. Ask for it again."); });
  app.addEventListener("hostcontextchanged", (c: any) => { if (c.theme) theme(c.theme); });
  app.connect().then(() => theme(app!.getHostContext()?.theme)).catch(() => fail("The body map could not connect to this app. Ask your assistant for the text version."));
}
