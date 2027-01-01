import { type Db, type Row, UserError, addDays, daysBetween, matchScore, mean, round } from "./db.ts";
import { MUSCLES, MUSCLE } from "./data/muscles.ts";
import { series } from "./body.ts";

export interface Exercise { id: number; name: string; aliases: string[]; primary: string[]; secondary: string[]; equipment: string; pattern: string; category: string; unilateral: boolean }
const toEx = (r: Row): Exercise => ({ id: r.id, name: r.name, aliases: JSON.parse(r.aliases), primary: JSON.parse(r.prim), secondary: JSON.parse(r.sec), equipment: r.equipment, pattern: r.pattern, category: r.category, unilateral: !!r.unilateral });
export const exercises = (db: Db) => db.all("SELECT * FROM exercises").map(toEx);
export function searchExercises(db: Db, a: { query?: string; muscle?: string; equipment?: string; limit?: number }) {
  return exercises(db).map((e) => ({ e, s: a.query ? matchScore(a.query, e.name, e.aliases) : 1 }))
    .filter((x) => x.s > 0.3 && (!a.muscle || x.e.primary.includes(a.muscle) || x.e.secondary.includes(a.muscle)) && (!a.equipment || x.e.equipment === a.equipment))
    .sort((x, y) => y.s - x.s || +y.e.primary.includes(a.muscle ?? "") - +x.e.primary.includes(a.muscle ?? "")).slice(0, a.limit ?? 12).map((x) => ({ ...x.e, aliases: undefined, score: round(x.s, 2) }));
}
export function findExercise(db: Db, q: string): { ex: Exercise; fuzzy: boolean } {
  const c = exercises(db).map((e) => ({ e, s: matchScore(q, e.name, e.aliases) })).filter((x) => x.s > 0.3).sort((a, b) => b.s - a.s);
  if (!c.length || c[0].s < 0.78) throw new UserError(`"${q}" is not a known exercise. ${c.length ? `Closest: ${c.slice(0, 4).map((x) => x.e.name).join("; ")}. ` : ""}Nothing was logged. Use one of these names, or add it with save_exercise first.`);
  return { ex: c[0].e, fuzzy: c[0].s < 0.98 };
}

export interface SetIn { reps?: number; weight?: number; duration_s?: number; distance_km?: number; rest_s?: number; rpe?: number; rir?: number; side?: "left" | "right"; warmup?: boolean; count?: number; notes?: string }
export const LB = 0.45359237;
export const e1rm = (kg: number, reps: number) => (reps === 1 ? kg : kg * (1 + reps / 30));

export function logWorkout(db: Db, w: { date: string; time?: string; name?: string; type?: string; duration_min?: number; rpe?: number; notes?: string; weight_unit: "kg" | "lb"; exercises: { exercise: string; sets: SetIn[] }[] }) {
  const res = w.exercises.map((x) => ({ ...findExercise(db, x.exercise), asked: x.exercise, sets: x.sets }));
  const k = w.weight_unit === "lb" ? LB : 1, prs: Row[] = [];
  for (const r of res) for (const s of r.sets) {
    if (s.reps === undefined && s.duration_s === undefined && s.distance_km === undefined) throw new UserError(`A set of ${r.ex.name} has no reps, duration or distance. Nothing was logged.`);
    if ((s.weight ?? 0) * k > 700) throw new UserError(`${s.weight} ${w.weight_unit} on ${r.ex.name} looks wrong. Nothing was logged.`);
  }
  return db.tx(() => {
    const before = new Map(res.map((r) => [r.ex.id, bests(db, r.ex.id)]));
    const id = db.insert("workouts", { date: w.date, time: w.time, name: w.name, type: w.type, duration_min: w.duration_min, rpe: w.rpe, notes: w.notes });
    let i = 0;
    for (const r of res) for (const s of r.sets) for (let n = 0; n < (s.count ?? 1); n++)
      db.insert("sets", { workout_id: id, exercise_id: r.ex.id, idx: i++, reps: s.reps, weight_kg: s.weight === undefined ? undefined : round(s.weight * k, 3), duration_s: s.duration_s, distance_km: s.distance_km, rest_s: s.rest_s, rpe: s.rpe, rir: s.rir, side: s.side, warmup: !!s.warmup, notes: s.notes });
    for (const [eid, b] of before) {
      const a = bests(db, eid), name = res.find((r) => r.ex.id === eid)!.ex.name;
      if (b.weight && a.weight! > b.weight) prs.push({ exercise: name, record: "heaviest weight", kg: round(a.weight!), previous_kg: round(b.weight) });
      if (b.e1rm && a.e1rm! > b.e1rm * 1.001) prs.push({ exercise: name, record: "estimated one-rep max", kg: round(a.e1rm!), previous_kg: round(b.e1rm) });
      if (!a.weight && b.reps && a.reps! > b.reps) prs.push({ exercise: name, record: "most reps", reps: a.reps, previous: b.reps });
    }
    const mus = new Map<string, number>();
    for (const r of rows(db, w.date, w.date).filter((x) => x.workout_id === id)) for (const [m, v] of credit(r)) mus.set(m, (mus.get(m) ?? 0) + v);
    return { workout_id: id, date: w.date, sets_logged: i, muscle_sets: Object.fromEntries([...mus].sort((a, b) => b[1] - a[1]).map(([m, v]) => [m, round(v)])), personal_records: prs, matched: res.filter((r) => r.fuzzy).map((r) => `"${r.asked}" was matched to "${r.ex.name}"`), warnings: res.filter((r) => r.ex.unilateral && !r.sets.some((s) => s.side)).map((r) => `${r.ex.name} is one-sided but no side was given, so its sets count equally for left and right.`) };
  });
}
function bests(db: Db, ex: number): { weight?: number; e1rm?: number; reps?: number } {
  const r = db.get("SELECT MAX(weight_kg) weight, MAX(reps) reps, MAX(CASE WHEN reps BETWEEN 1 AND 12 THEN weight_kg*(CASE WHEN reps=1 THEN 1 ELSE 1+reps/30.0 END) END) e1rm FROM sets WHERE exercise_id=? AND warmup=0", ex)!;
  return { weight: r.weight || undefined, e1rm: r.e1rm || undefined, reps: r.reps || undefined };
}
export interface SetRow { date: string; workout_id: number; ex: number; name: string; prim: string[]; sec: string[]; category: string; reps: number | null; kg: number | null; side: string | null; duration_s: number | null; distance_km: number | null; rpe: number | null; rir: number | null }
export function rows(db: Db, start: string, end: string): SetRow[] {
  return db.all("SELECT w.date, s.workout_id, e.id ex, e.name, e.prim, e.sec, e.category, s.reps, s.weight_kg kg, s.side, s.duration_s, s.distance_km, s.rpe, s.rir FROM sets s JOIN workouts w ON w.id=s.workout_id JOIN exercises e ON e.id=s.exercise_id WHERE s.warmup=0 AND w.date BETWEEN ? AND ? ORDER BY w.date, s.id", start, end)
    .map((r) => ({ ...r, prim: JSON.parse(r.prim), sec: JSON.parse(r.sec) })) as SetRow[];
}
// Primary 1, secondary 0.5, no cardio
function credit(r: SetRow): [string, number][] {
  if (r.category === "cardio") return [];
  // Left + right = one set
  const k = r.side ? 0.5 : 1;
  return [...r.prim.map((m): [string, number] => [m, k]), ...r.sec.map((m): [string, number] => [m, k / 2])];
}
const best = (rs: SetRow[]) => Math.max(0, ...rs.filter((r) => r.kg && r.reps && r.reps <= 12).map((r) => e1rm(r.kg!, r.reps!)));
// Later sessions vs earlier
function strength(rs: SetRow[]) {
  const by = new Map<number, SetRow[]>();
  for (const r of rs) (by.get(r.ex) ?? by.set(r.ex, []).get(r.ex)!).push(r);
  return [...by.values()].flatMap((v) => { const ds = [...new Set(v.map((r) => r.date))], mid = ds[Math.floor(ds.length / 2)], a = best(v.filter((r) => r.date < mid)), b = best(v.filter((r) => r.date >= mid)); return a && b ? [{ exercise: v[0].name, from_kg: round(a), to_kg: round(b), change_percent: round((b / a - 1) * 100) }] : []; });
}
export type Status = "not trained" | "low" | "in range" | "high";
export interface MuscleStat { id: string; label: string; region: string; sets: number; per_week: number; left: number; right: number; previous_sets: number | null; sessions: number; last_trained: string | null; days_since: number | null; status: Status; guide: [number, number]; strength_change_percent: number | null }

export function firstWorkout(db: Db) { return db.get("SELECT MIN(date) d FROM workouts")?.d as string | null; }
export function muscleStats(db: Db, n: number, end = db.now().date): MuscleStat[] {
  const start = addDays(end, -n + 1), all = rows(db, "0000", end), cur = all.filter((r) => r.date >= start), prevStart = addDays(start, -n), prev = all.filter((r) => r.date >= prevStart && r.date < start);
  const first = firstWorkout(db), weeks = Math.max(7, Math.min(n, first && first <= end ? daysBetween(first, end) + 1 : n)) / 7;
  return MUSCLES.map((m) => {
    let L = 0, R = 0, p = 0, last: string | null = null; const d = new Set<string>();
    for (const r of cur) for (const [k, v] of credit(r)) if (k === m.id) { if (r.side !== "right") L += r.side ? v * 2 : v; if (r.side !== "left") R += r.side ? v * 2 : v; d.add(r.date); }
    for (const r of prev) for (const [k, v] of credit(r)) if (k === m.id) p += v;
    for (const r of all) if (r.date > (last ?? "") && credit(r).some(([k]) => k === m.id)) last = r.date;
    const sets = (L + R) / 2, pw = sets / weeks, st = strength(cur.filter((r) => r.prim.includes(m.id)));
    return { id: m.id, label: m.label, region: m.region, sets: round(sets), per_week: round(pw), left: round(L), right: round(R), previous_sets: first && first < start ? round(p) : null, sessions: d.size, last_trained: last, days_since: last ? daysBetween(last, end) : null, status: !sets ? "not trained" : pw < m.weekly[0] ? "low" : pw > m.weekly[1] ? "high" : "in range", guide: m.weekly, strength_change_percent: st.length ? round(mean(st.map((s) => s.change_percent))) : null };
  });
}
export const weekStart = (d: string) => addDays(d, -((new Date(d).getUTCDay() + 6) % 7));
export function weekly(db: Db, weeks: number, end: string, muscle?: string) {
  const w0 = addDays(weekStart(end), -7 * (weeks - 1)), rs = rows(db, w0, end);
  return Array.from({ length: weeks }, (_, i) => {
    const s = addDays(w0, i * 7), x = rs.filter((r) => r.date >= s && r.date < addDays(s, 7));
    const sets = muscle ? x.reduce((t, r) => t + credit(r).filter(([k]) => k === muscle).reduce((a, [, v]) => a + v, 0), 0) : x.filter((r) => r.category !== "cardio").reduce((t, r) => t + (r.side ? 0.5 : 1), 0);
    return { week: s, sets: round(sets), volume_kg: muscle ? undefined : Math.round(x.reduce((t, r) => t + (r.kg ?? 0) * (r.reps ?? 0), 0)), workouts: new Set(x.map((r) => r.workout_id)).size };
  });
}
export function muscleDetail(db: Db, id: string, n: number, end = db.now().date) {
  const m = MUSCLE.get(id); if (!m) throw new UserError(`Unknown muscle "${id}". Valid: ${MUSCLES.map((x) => x.id).join(", ")}`);
  const start = addDays(end, -n + 1), rs = rows(db, start, end).filter((r) => credit(r).some(([k]) => k === id)), by = new Map<string, Row>();
  for (const r of rs) { const e = by.get(r.name) ?? { exercise: r.name, role: r.prim.includes(id) ? "primary" : "secondary", sets: 0, volume_kg: 0, best_kg: null, last: r.date }; e.sets += r.side ? 0.5 : 1; e.volume_kg += (r.kg ?? 0) * (r.reps ?? 0); if (r.kg) e.best_kg = Math.max(e.best_kg ?? 0, r.kg); e.last = r.date; by.set(r.name, e); }
  const mk = m.measure + "_cm", meas = [null, "left", "right"].flatMap((side) => { const s = series(db, mk, addDays(end, -364), end, { side }); return s.length ? [{ measurement: mk, side: side ?? undefined, first: { date: s[0].date, cm: round(s[0].value) }, latest: { date: s.at(-1)!.date, cm: round(s.at(-1)!.value) }, change_cm: s.length > 1 ? round(s.at(-1)!.value - s[0].value) : null }] : []; });
  return {
    training_exposure: muscleStats(db, n, end).find((x) => x.id === id)!, period_days: n,
    exercises: [...by.values()].sort((a, b) => b.sets - a.sets).map((e) => ({ ...e, volume_kg: Math.round(e.volume_kg), sets: round(e.sets) })), strength: strength(rs.filter((r) => r.prim.includes(id))), weekly_sets: weekly(db, 12, end, id).map((w) => ({ week: w.week, sets: w.sets })),
    related_body_measurements: meas, soreness: db.all("SELECT date,value FROM metrics WHERE metric='soreness' AND label=? AND date>=? ORDER BY date DESC LIMIT 3", id, addDays(end, -14)),
    interpretation_note: "Sets and strength show training activity. They do not prove muscle growth; repeated measurements and photos over months are better evidence, and a measurement also changes with fat and water.",
  };
}
export function trainingSummary(db: Db, n: number, end = db.now().date) {
  const start = addDays(end, -n + 1), rs = rows(db, start, end), ws = db.all("SELECT * FROM workouts WHERE date BETWEEN ? AND ? ORDER BY date", start, end), pw = weekly(db, Math.max(2, Math.ceil(n / 7)), end);
  const ms = muscleStats(db, n, end), lift = rs.filter((r) => r.category !== "cardio"), region: Row = {}; for (const m of ms) region[m.region] = round((region[m.region] ?? 0) + m.sets);
  const sides = ms.filter((m) => Math.abs(m.left - m.right) >= 2 && Math.abs(m.left - m.right) / Math.max(m.left, m.right) > 0.15).map((m) => ({ muscle: m.label, left_sets: m.left, right_sets: m.right }));
  return {
    period: { start, end, days: n }, workouts: ws.length, training_days: new Set(ws.map((w) => w.date)).size, total_minutes: Math.round(ws.reduce((s, w) => s + (w.duration_min ?? 0), 0)), working_sets: lift.length, volume_kg: Math.round(lift.reduce((s, r) => s + (r.kg ?? 0) * (r.reps ?? 0), 0)),
    weekly: pw, sets_by_region: region, muscles: ms.map(({ region: _r, ...m }) => m), left_right_differences: sides, strength: strength(rs).sort((a, b) => b.change_percent - a.change_percent), stagnant_exercises: stagnant(db, end), load: load(db, end), readiness: readiness(db, end),
    cardio: [...new Set(rs.filter((r) => r.category === "cardio").map((r) => r.name))].map((c) => { const x = rs.filter((r) => r.name === c); return { exercise: c, sessions: new Set(x.map((r) => r.workout_id)).size, minutes: Math.round(x.reduce((s, r) => s + (r.duration_s ?? 0), 0) / 60), km: round(x.reduce((s, r) => s + (r.distance_km ?? 0), 0)) }; }),
    counting: "Each working set counts 1 for primary and 0.5 for secondary muscles. Warm-ups and cardio are excluded. One-sided sets count toward their side.",
  };
}
export function exerciseProgress(db: Db, q: string, n: number, end = db.now().date) {
  const { ex } = findExercise(db, q), all = rows(db, "0000", end).filter((r) => r.ex === ex.id), by = new Map<string, SetRow[]>();
  for (const r of all) (by.get(r.date) ?? by.set(r.date, []).get(r.date)!).push(r);
  const sess = [...by].map(([date, v]) => ({ date, sets: v.length, top_kg: Math.max(0, ...v.map((r) => r.kg ?? 0)) || null, top_reps: Math.max(0, ...v.map((r) => r.reps ?? 0)) || null, volume_kg: Math.round(v.reduce((s, r) => s + (r.kg ?? 0) * (r.reps ?? 0), 0)), estimated_1rm_kg: round(best(v)) || null }));
  const b = bests(db, ex.id), start = addDays(end, -n + 1);
  return { exercise: { ...ex, aliases: undefined }, sessions: sess.filter((s) => s.date >= start), all_time_sessions: sess.length, records: { heaviest_kg: b.weight && round(b.weight), best_estimated_1rm_kg: b.e1rm && round(b.e1rm), most_reps: b.reps }, change: strength(all.filter((r) => r.date >= start))[0], note: "Estimated one-rep max uses the Epley formula on sets of 12 reps or fewer." };
}
export function stagnant(db: Db, end: string) {
  const start = addDays(end, -41), by = new Map<number, SetRow[]>();
  for (const r of rows(db, start, end)) if (r.kg && r.reps) (by.get(r.ex) ?? by.set(r.ex, []).get(r.ex)!).push(r);
  return [...by.values()].flatMap((v) => {
    const ds = [...new Set(v.map((r) => r.date))]; if (ds.length < 5 || daysBetween(ds[0], ds.at(-1)!) < 21) return [];
    const cut = ds[Math.floor(ds.length / 2)], a = best(v.filter((r) => r.date < cut)), b = best(v.filter((r) => r.date >= cut));
    return a && b && b <= a * 1.01 ? [{ exercise: v[0].name, sessions: ds.length, over_days: daysBetween(ds[0], ds.at(-1)!) + 1, earlier_best_1rm_kg: round(a), recent_best_1rm_kg: round(b) }] : [];
  }).sort((a, b) => b.sessions - a.sessions);
}
export function load(db: Db, end: string) {
  const cnt = (a: string, b: string) => rows(db, a, b).filter((r) => r.category !== "cardio").length;
  const now = cnt(addDays(end, -6), end), base = [1, 2, 3, 4].map((i) => cnt(addDays(end, -6 - 7 * i), addDays(end, -7 * i))), first = firstWorkout(db), avail = first ? base.filter((_, i) => first <= addDays(end, -6 - 7 * i)) : [], avg = avail.length ? mean(avail) : 0;
  return { sets_last_7_days: now, average_weekly_sets_before: avail.length >= 2 ? round(avg) : null, change_percent: avail.length >= 2 && avg ? Math.round((now / avg - 1) * 100) : null };
}
export function readiness(db: Db, end: string) {
  const lastW = db.get("SELECT * FROM workouts WHERE date<=? ORDER BY date DESC, id DESC LIMIT 1", end), dates = new Set(db.all("SELECT DISTINCT date FROM workouts WHERE date>=? AND date<=?", addDays(end, -20), end).map((r) => r.date));
  let streak = 0; for (let d = dates.has(end) ? end : addDays(end, -1); dates.has(d); d = addDays(d, -1)) streak++;
  const avg = (k: string) => { const s = series(db, k, addDays(end, -6), end); return s.length ? round(mean(s.map((x) => x.value))) : null; };
  return { days_since_last_workout: lastW ? daysBetween(lastW.date, end) : null, consecutive_training_days: streak, average_sleep_h_7d: avg("sleep_h"), average_fatigue_7d: avg("fatigue"), sore_muscles: db.all("SELECT label muscle, value, MAX(date) date FROM metrics WHERE metric='soreness' AND date>=? AND date<=? GROUP BY label HAVING value>=4", addDays(end, -2), end), trained_in_last_48h: muscleStats(db, 7, end).filter((m) => m.days_since !== null && m.days_since < 2).map((m) => m.label) };
}
export function suggestTraining(db: Db, a: { muscles?: string[]; equipment?: string[]; days?: number }) {
  const end = db.now().date, n = a.days ?? 14, ms = muscleStats(db, n, end), p = db.profile(), eq = a.equipment ?? p.equipment, rd = readiness(db, end), sore = new Set(rd.sore_muscles.map((s) => s.muscle));
  const pool = a.muscles?.length ? ms.filter((m) => a.muscles!.includes(m.id)) : ms.filter((m) => m.status === "low" || m.status === "not trained").sort((x, y) => y.guide[0] - y.per_week - (x.guide[0] - x.per_week)).slice(0, 5);
  const used = new Map<string, string>(); for (const r of rows(db, addDays(end, -60), end)) used.set(r.name, r.date);
  return {
    basis: `last ${n} days of logged training`, equipment_filter: eq ?? "none set",
    suggestions: pool.map((m) => ({ muscle: m.label, sets_per_week_now: m.per_week, guide: m.guide, extra_sets_per_week: Math.max(0, Math.ceil(Math.min(m.guide[0] - m.per_week, Math.max(4, m.per_week * 0.5)))), caution: sore.has(m.id) ? "reported sore in the last 2 days" : m.days_since !== null && m.days_since < 2 ? "trained in the last 48 hours" : undefined,
      exercises: exercises(db).filter((e) => e.primary.includes(m.id) && (!eq?.length || e.equipment === "bodyweight" || eq.some((q) => q.toLowerCase().includes(e.equipment)) )).sort((x, y) => +used.has(y.name) - +used.has(x.name) || +(y.category === "compound") - +(x.category === "compound")).slice(0, 4).map((e) => ({ name: e.name, equipment: e.equipment, done_recently: used.get(e.name) })) })),
    limitations_to_respect: p.limitations ?? [], recent_discomfort: db.all("SELECT date,area,side,severity,notes FROM observations WHERE kind='discomfort' AND date>=? ORDER BY date DESC LIMIT 5", addDays(end, -30)), readiness: rd,
    note: "Exercises are filtered by equipment only. Check each against the limitations and discomfort listed here. Pain that is sharp, lasting or getting worse needs a health professional.",
  };
}
