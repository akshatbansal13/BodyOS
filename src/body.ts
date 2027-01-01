import { type Db, type Row, UserError, addDays, daysBetween, mean, regress, round } from "./db.ts";
import { days } from "./nutrition.ts";

type MetricDef = { label: string; unit: string; min: number; max: number; domain: "body" | "lifestyle"; agg: "last" | "sum" | "mean" };
const M = (label: string, unit: string, min: number, max: number, domain: MetricDef["domain"] = "body", agg: MetricDef["agg"] = "mean"): MetricDef => ({ label, unit, min, max, domain, agg });
export const METRICS: Record<string, MetricDef> = {
  weight_kg: M("Weight", "kg", 20, 400), body_fat_pct: M("Body fat", "%", 2, 70), lean_mass_kg: M("Lean mass", "kg", 15, 200),
  waist_cm: M("Waist", "cm", 40, 250), chest_cm: M("Chest", "cm", 50, 250), shoulders_cm: M("Shoulders", "cm", 60, 250),
  arm_cm: M("Arm", "cm", 12, 80), forearm_cm: M("Forearm", "cm", 10, 60), hips_cm: M("Hips", "cm", 50, 250),
  thigh_cm: M("Thigh", "cm", 25, 130), calf_cm: M("Calf", "cm", 18, 80), neck_cm: M("Neck", "cm", 20, 80),
  sleep_h: M("Sleep", "h", 0, 24, "lifestyle", "last"), sleep_quality: M("Sleep quality", "/10", 1, 10, "lifestyle", "last"),
  sleep_deep_h: M("Deep sleep", "h", 0, 12, "lifestyle", "last"), sleep_rem_h: M("REM sleep", "h", 0, 12, "lifestyle", "last"), sleep_light_h: M("Light sleep", "h", 0, 16, "lifestyle", "last"),
  steps: M("Steps", "steps", 0, 150000, "lifestyle", "last"), distance_km: M("Walking distance", "km", 0, 200, "lifestyle", "last"),
  active_min: M("Active minutes", "min", 0, 1440, "lifestyle", "last"), calories_burned: M("Calories burned", "kcal", 0, 15000, "lifestyle", "last"),
  water_ml: M("Water", "ml", 0, 15000, "lifestyle", "sum"), fatigue: M("Fatigue", "/10", 0, 10, "lifestyle"), soreness: M("Soreness", "/10", 0, 10, "lifestyle"),
  stress: M("Stress", "/10", 0, 10, "lifestyle"), resting_hr: M("Resting heart rate", "bpm", 25, 200, "lifestyle", "last"), hrv_ms: M("HRV", "ms", 1, 400, "lifestyle", "last"),
  rest_day: M("Rest day", "", 0, 1, "lifestyle", "last"), habit: M("Habit", "", 0, 100000, "lifestyle", "last"),
};
export const MEASUREMENTS = ["waist_cm", "chest_cm", "shoulders_cm", "arm_cm", "forearm_cm", "hips_cm", "thigh_cm", "calf_cm", "neck_cm"];

export function logMetric(db: Db, r: { metric: string; value: number; date: string; time?: string; side?: string; label?: string; method?: string; source?: string; notes?: string; data?: Row }) {
  const d = METRICS[r.metric]; if (!d) throw new UserError(`Unknown metric "${r.metric}".`);
  if (!(r.value >= d.min && r.value <= d.max)) throw new UserError(`${d.label} of ${round(r.value, 2)} ${d.unit} is outside the plausible range ${d.min}-${d.max}. Check the value and unit. Nothing was logged.`);
  // Totals replace, water adds
  let replaced: number | undefined;
  if (d.agg === "last") {
    const old = db.all("SELECT * FROM metrics WHERE metric=? AND date=? AND label IS ?", r.metric, r.date, r.label ?? null);
    if (old.length) { replaced = old.at(-1)!.value; trash(db, "metrics", old); for (const o of old) db.run("DELETE FROM metrics WHERE id=?", o.id); }
  }
  const id = db.insert("metrics", { ...r, unit: d.unit, method: r.method ?? "measured" });
  return { id, metric: r.metric, side: r.side, label: r.label, value: round(r.value, 2), unit: d.unit, method: r.method ?? "measured", replaced };
}
// Undo copy
export function trash(db: Db, tbl: string, rows: Row[], children: [string, Row[]][] = []) {
  const all = [[tbl, rows] as [string, Row[]], ...children].flatMap(([t, rs]) => rs.map((r) => ({ t, r })));
  return db.insert("trash", { tbl, rows: JSON.stringify(all), deleted_at: new Date().toISOString() });
}
// One value per day
export function series(db: Db, metric: string, start: string, end: string, f: { side?: string | null; label?: string } = {}) {
  const agg = { last: "MAX(value)", sum: "SUM(value)", mean: "AVG(value)" }[METRICS[metric].agg];
  let w = ""; const p: unknown[] = [];
  if (f.side !== undefined) { w += " AND side IS ?"; p.push(f.side); }
  if (f.label !== undefined) { w += " AND label=?"; p.push(f.label); }
  return db.all(`SELECT date, ${agg} value FROM metrics WHERE metric=? AND date BETWEEN ? AND ?${w} GROUP BY date ORDER BY date`, metric, start, end, ...p) as { date: string; value: number }[];
}
export const latest = (db: Db, metric: string, asOf = "9999") => db.get("SELECT * FROM metrics WHERE metric=? AND date<=? ORDER BY date DESC, COALESCE(time,'') DESC, id DESC LIMIT 1", metric, asOf);

const ACT = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 };
// Real data first, then formula
export function energyNeeds(db: Db, asOf = db.now().date): { kcal: number; basis: string; confidence: string; range?: [number, number] } | undefined {
  const start = addDays(asOf, -27), food = days(db, start, asOf).filter((d) => d.date < asOf || d.meals >= 3), wt = series(db, "weight_kg", start, asOf);
  const r = regress(wt.map((w) => [daysBetween(start, w.date), w.value]));
  const span = wt.length ? daysBetween(wt[0].date, wt.at(-1)!.date) : 0;
  const inSpan = food.filter((d) => span && d.date >= wt[0].date && d.date <= wt.at(-1)!.date);
  if (r && span >= 14 && wt.length >= 6 && inSpan.length >= span * 0.7) {
    const kcal = mean(inSpan.map((d) => d.totals.calories ?? 0)) - r.slope * 7700, e = Math.round(r.se * 1.96 * 7700);
    if (kcal > 1000 && kcal < 6000) return { kcal: Math.round(kcal), range: [Math.round(kcal - e), Math.round(kcal + e)], basis: `your logged intake and weight trend over ${span + 1} days`, confidence: e < 250 ? "moderate" : "low" };
  }
  const p = db.profile(), w = latest(db, "weight_kg", asOf)?.value;
  if (!w || !p.height_cm || !p.birth_year || !p.sex) return undefined;
  const bmr = 10 * w + 6.25 * p.height_cm - 5 * (+asOf.slice(0, 4) - p.birth_year) + (p.sex === "male" ? 5 : -161);
  return { kcal: Math.round(bmr * ACT[p.activity_level ?? "light"]), basis: `Mifflin-St Jeor formula at ${p.activity_level ?? "light (assumed)"} activity`, confidence: "low" };
}

export function weightTrend(db: Db, start: string, end: string) {
  const s = series(db, "weight_kg", start, end); if (!s.length) return undefined;
  const r = regress(s.map((x) => [daysBetween(start, x.date), x.value])), span = daysBetween(s[0].date, s.at(-1)!.date);
  const enough = !!r && s.length >= 4 && span >= 10;
  const perWeek = enough ? r.slope * 7 : undefined, margin = enough ? r.se * 7 * 1.96 : undefined;
  const dir = perWeek === undefined ? "not enough data" : Math.abs(perWeek) <= Math.max(0.1, margin!) ? "stable or unclear" : perWeek < 0 ? "falling" : "rising";
  const first = db.get("SELECT * FROM metrics WHERE metric='weight_kg' ORDER BY date, id LIMIT 1")!;
  const cur = enough ? r.at(daysBetween(start, s.at(-1)!.date)) : s.at(-1)!.value;
  const g = db.goal("weight_kg"); let goal: Row | undefined;
  if (g) {
    const from = g.start_value ?? first.value, total = g.target - from, left = g.target - cur;
    goal = { target_kg: g.target, start_kg: from, remaining_kg: round(left), progress_percent: total ? Math.max(0, Math.min(100, Math.round(((cur - from) / total) * 100))) : 100, deadline: g.deadline };
    if (enough && Math.abs(left) > 0.3) {
      const fast = Math.abs(perWeek!) + margin!, slow = Math.abs(perWeek!) - margin!;
      if (Math.sign(perWeek!) !== Math.sign(left) || dir === "stable or unclear") goal.estimate = "The current trend does not reach the target.";
      else goal.estimate = { earliest: addDays(end, Math.round((Math.abs(left) / fast) * 7)), likely: addDays(end, Math.round(left / perWeek! * 7)), latest: slow > 0.02 ? addDays(end, Math.min(3650, Math.round((Math.abs(left) / slow) * 7))) : "open-ended", note: "Assumes the recent rate holds. Weight loss and gain usually slow down over time." };
    }
  }
  const avg = (n: number) => { const x = s.filter((v) => v.date > addDays(end, -n)); return x.length ? round(mean(x.map((v) => v.value)), 2) : undefined; };
  const wk = new Map<string, number[]>(); for (const x of s) { const k = addDays(x.date, -((new Date(x.date).getUTCDay() + 6) % 7)); (wk.get(k) ?? wk.set(k, []).get(k)!).push(x.value); }
  const mo = new Map<string, number[]>(); for (const x of s) { const k = x.date.slice(0, 7); (mo.get(k) ?? mo.set(k, []).get(k)!).push(x.value); }
  return {
    latest: { date: s.at(-1)!.date, kg: round(s.at(-1)!.value, 2), change_from_previous_entry: s.length > 1 ? round(s.at(-1)!.value - s.at(-2)!.value, 2) : undefined },
    first_recorded: { date: first.date, kg: round(first.value, 2) }, average_7d: avg(7), average_30d: avg(30),
    trend: { direction: dir, kg_per_week: perWeek === undefined ? undefined : round(perWeek, 2), margin_95: margin === undefined ? undefined : round(margin, 2), percent_per_week: perWeek === undefined ? undefined : round((perWeek / cur) * 100, 2), entries: s.length, days_spanned: span + 1 },
    weekly_averages: [...wk].map(([week, v]) => ({ week, kg: round(mean(v), 2) })), monthly_averages: [...mo].map(([month, v]) => ({ month, kg: round(mean(v), 2) })), goal,
  };
}

export function measurementChanges(db: Db, start: string, end: string) {
  const rows = db.all(`SELECT * FROM metrics WHERE metric IN (${MEASUREMENTS.map(() => "?").join(",")}) AND date BETWEEN ? AND ? ORDER BY date,id`, ...MEASUREMENTS, start, end);
  const by = new Map<string, Row[]>(); for (const r of rows) { const k = r.metric + "|" + (r.side ?? ""); (by.get(k) ?? by.set(k, []).get(k)!).push(r); }
  return [...by.values()].map((v) => {
    const a = v[0], b = v.at(-1)!, ch = b.value - a.value;
    return { measurement: a.metric, side: a.side ?? undefined, first: { date: a.date, cm: round(a.value) }, latest: { date: b.date, cm: round(b.value) }, entries: v.length, change_cm: v.length > 1 ? round(ch) : undefined, note: v.length > 1 && Math.abs(ch) < 0.5 ? "within normal tape-measure error" : undefined };
  });
}
export function composition(db: Db, asOf = db.now().date) {
  const p = db.profile(), w = latest(db, "weight_kg", asOf), bf = latest(db, "body_fat_pct", asOf), out: Row = {};
  if (w && p.height_cm) out.bmi = { value: round(w.value / (p.height_cm / 100) ** 2), type: "calculated", from: "weight and height", note: "BMI does not separate muscle from fat." };
  if (bf) out.body_fat = { percent: round(bf.value), date: bf.date, type: bf.method, source: bf.source ?? undefined };
  const waist = latest(db, "waist_cm", asOf)?.value, neck = latest(db, "neck_cm", asOf)?.value, hips = latest(db, "hips_cm", asOf)?.value, h = p.height_cm;
  if (waist && neck && h && p.sex && waist > neck && (p.sex === "male" || hips)) {
    const v = p.sex === "male" ? 495 / (1.0324 - 0.19077 * Math.log10(waist - neck) + 0.15456 * Math.log10(h)) - 450 : 495 / (1.29579 - 0.35004 * Math.log10(waist + hips! - neck) + 0.221 * Math.log10(h)) - 450;
    if (v > 2 && v < 60) out.body_fat_tape = { percent: round(v), type: "estimated", from: "US Navy tape formula", note: "Typically within 3-4 percentage points." };
  }
  const pct = bf?.value ?? out.body_fat_tape?.percent;
  if (w && pct) { const fat = (w.value * pct) / 100, kind = { type: "calculated", from: `weight and ${bf ? bf.method : "tape-estimated"} body fat` }; out.fat_mass = { kg: round(fat), ...kind }; out.lean_mass = { kg: round(w.value - fat), ...kind }; }
  const lm = latest(db, "lean_mass_kg", asOf); if (lm) out.lean_mass_recorded = { kg: round(lm.value), date: lm.date, type: lm.method, source: lm.source ?? undefined };
  return out;
}
export function bodyProgress(db: Db, start: string, end: string) {
  const bf = series(db, "body_fat_pct", start, end);
  return {
    period: { start, end }, weight: weightTrend(db, start, end) ?? "No weight entries in this period.", measurements: measurementChanges(db, start, end), composition: composition(db, end),
    body_fat_trend: bf.length > 1 ? { first: bf[0], latest: bf.at(-1), change_points: round(bf.at(-1)!.value - bf[0].value) } : undefined, maintenance_calories: energyNeeds(db, end),
    photos: db.all("SELECT id,date,view,notes FROM photos WHERE date BETWEEN ? AND ? ORDER BY date", start, end),
    posture_and_mobility: db.all("SELECT id,date,kind,area,side,severity,value,unit,notes FROM observations WHERE date BETWEEN ? AND ? ORDER BY date", start, end),
  };
}

export function lifestyle(db: Db, start: string, end: string) {
  const span = daysBetween(start, end) + 1, out: Row = { period: { start, end, days: span } };
  const defaults: Record<string, { v: number; kind: string; basis: string }> = { sleep_h: { v: 7, kind: "min", basis: "general adult guide" }, steps: { v: 7000, kind: "min", basis: "general guide" } };
  const w = latest(db, "weight_kg")?.value; if (w) defaults.water_ml = { v: Math.round((w * 30) / 100) * 100, kind: "min", basis: "rough guide of 30 ml per kg" };
  for (const k of Object.keys(METRICS).filter((k) => METRICS[k].domain === "lifestyle" && !["habit", "soreness", "rest_day"].includes(k))) {
    const s = series(db, k, start, end); if (!s.length) continue;
    const g = db.goal(k), t = g ? { v: g.target, kind: g.kind, basis: "your goal" } : defaults[k];
    const v = s.map((x) => x.value), half = Math.floor(v.length / 2);
    out[k] = { average: round(mean(v), v.some((x) => x < 20) ? 1 : 0), min: round(Math.min(...v)), max: round(Math.max(...v)), unit: METRICS[k].unit, days_logged: s.length, latest: s.at(-1), target: t && { value: t.v, basis: t.basis }, days_on_target: t && v.filter((x) => (t.kind === "max" ? x <= t.v : x >= t.v)).length, second_half_vs_first: v.length >= 6 ? round(mean(v.slice(half)) - mean(v.slice(0, half)), 1) : undefined };
  }
  const beds = db.all("SELECT data FROM metrics WHERE metric='sleep_h' AND data IS NOT NULL AND date BETWEEN ? AND ?", start, end).map((r) => JSON.parse(r.data)).filter((d) => d.bedtime);
  if (beds.length >= 3) {
    const mins = beds.map((d) => { const [h, m] = d.bedtime.split(":").map(Number); return ((h * 60 + m + 720) % 1440) - 720; });
    const mm = mean(mins); out.bedtime = { average: hm(mm), typical_variation_min: Math.round(Math.sqrt(mean(mins.map((x) => (x - mm) ** 2)))), nights: beds.length };
  }
  const sore = db.all("SELECT label muscle, date, value FROM metrics WHERE metric='soreness' AND date BETWEEN ? AND ? ORDER BY date DESC LIMIT 20", start, end); if (sore.length) out.soreness = sore;
  const habits = db.all("SELECT label, COUNT(*) logged, SUM(value>0) done, MAX(date) last FROM metrics WHERE metric='habit' AND date BETWEEN ? AND ? GROUP BY label", start, end);
  if (habits.length) out.habits = habits.map((h) => ({ habit: h.label, days_done: h.done, out_of_days: span, last_logged: h.last }));
  const trained = db.get("SELECT COUNT(DISTINCT date) n FROM workouts WHERE date BETWEEN ? AND ?", start, end)!.n;
  out.days = { trained, marked_as_rest: db.get("SELECT COUNT(DISTINCT date) n FROM metrics WHERE metric='rest_day' AND value=1 AND date BETWEEN ? AND ?", start, end)!.n, without_a_workout_logged: span - trained };
  return out;
}
const hm = (m: number) => { const x = Math.round((m + 1440) % 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };
