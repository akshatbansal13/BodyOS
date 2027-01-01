import { type Db, addDays, round } from "./db.ts";
import { latest, measurementChanges } from "./body.ts";
import { MUSCLES } from "./data/muscles.ts";
import { firstWorkout, muscleStats, rows, weekly } from "./training.ts";

export const PERIODS = [7, 14, 30, 90] as const;
// Data for all four periods
export function mapData(db: Db, period = 30, end = db.now().date) {
  const stats = Object.fromEntries(PERIODS.map((n) => [n, muscleStats(db, n, end).map((m) => ({ id: m.id, sets: m.sets, pw: m.per_week, l: m.left, r: m.right, prev: m.previous_sets, n: m.sessions, st: m.status, str: m.strength_change_percent }))]));
  const base = muscleStats(db, 7, end), all = rows(db, addDays(end, -89), end), meas = measurementChanges(db, addDays(end, -89), end);
  return {
    as_of: end, period, first_workout: firstWorkout(db), periods: stats,
    muscles: MUSCLES.map((m, i) => {
      const ex = new Map<string, number>();
      for (const r of all) if (r.category !== "cardio") { const c = r.prim.includes(m.id) ? 1 : r.sec.includes(m.id) ? 0.5 : 0; if (c) ex.set(r.name, (ex.get(r.name) ?? 0) + c * (r.side ? 0.5 : 1)); }
      return { id: m.id, label: m.label, region: m.region, guide: m.weekly, last: base[i].last_trained, days: base[i].days_since, weeks: weekly(db, 12, end, m.id).map((w) => w.sets), ex: [...ex].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n, s]) => [n, round(s)]), meas: meas.filter((x) => x.measurement === m.measure + "_cm").map((x) => ({ name: x.measurement.replace("_cm", ""), side: x.side ?? null, cm: x.latest.cm, change: x.change_cm ?? null })) };
    }),
    soreness: db.all("SELECT label id, value, MAX(date) date FROM metrics WHERE metric='soreness' AND date>=? GROUP BY label", addDays(end, -3)),
    discomfort: db.all("SELECT area, side, severity, MAX(date) date FROM observations WHERE kind='discomfort' AND date>=? GROUP BY area, side", addDays(end, -30)),
    weight_kg: latest(db, "weight_kg")?.value ?? null,
  };
}
export type MapData = ReturnType<typeof mapData>;
export const standalone = (html: string, d: MapData) => html.replace("/*BODYOS_DATA*/null", () => JSON.stringify(d).replace(/</g, "\\u003c"));
export function mapText(d: MapData) {
  const s = d.periods[d.period], l = (id: string) => d.muscles.find((m) => m.id === id)!;
  const pick = (st: string) => s.filter((x) => x.st === st).sort((a, b) => b.pw - a.pw).map((x) => `${l(x.id).label} ${x.pw}/wk`).join(", ") || "none";
  return [`Body map, last ${d.period} days to ${d.as_of}. Weekly sets per muscle (primary 1, secondary 0.5).`, `Above guide: ${pick("high")}`, `In range: ${pick("in range")}`, `Low: ${pick("low")}`, `Not trained: ${s.filter((x) => x.st === "not trained").map((x) => `${l(x.id).label} (${l(x.id).days === null ? "no record" : `${l(x.id).days} days ago`})`).join(", ") || "none"}`, "This shows training exposure, not muscle growth."].join("\n");
}
