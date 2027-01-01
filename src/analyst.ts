import { type Db, type Row, addDays, daysBetween, mean, round } from "./db.ts";
import { bodyProgress, energyNeeds, lifestyle, series, weightTrend } from "./body.ts";
import { days, isLow, nutritionSummary, suggestFoods, targets } from "./nutrition.ts";
import { exerciseProgress, firstWorkout, load, muscleStats, readiness, rows, stagnant, trainingSummary, weekly } from "./training.ts";

export type Area = "nutrition" | "training" | "weight" | "recovery" | "lifestyle" | "logging";
export interface Finding { area: Area; priority: number; finding: string; evidence: string[]; period: string; confidence: "high" | "moderate" | "low"; limitations: string; action: string }

const conf = (have: number, want: number): Finding["confidence"] => (have >= want * 0.8 ? "high" : have >= want * 0.45 ? "moderate" : "low");

export function findings(db: Db, n: number, end = db.now().date): { priorities: Finding[]; going_well: string[] } {
  const start = addDays(end, -n + 1), period = `${start} to ${end}`, out: Finding[] = [], good: string[] = [];
  const add = (f: Omit<Finding, "period"> & { period?: string }) => out.push({ period, ...f });
  const nut = nutritionSummary(db, start, end), N = new Map(nut.nutrients.map((x) => [x.key, x])), logged = nut.period.days_logged;
  const foodLimit = `Based on ${logged} of ${n} days with food logged${logged < n ? "; unlogged days may differ" : ""}. Recorded intake is usually below true intake.`;
  const wt = weightTrend(db, addDays(end, -Math.max(n, 28) + 1), end), wg = db.goal("weight_kg");

  // Nutrition
  if (logged >= 3) {
    const c = N.get("calories"), p = N.get("protein_g"), cf = conf(logged, n);
    if (c?.target && c.percent_of_target! > 110) add({ area: "nutrition", priority: wg && wg.target < (wt?.latest.kg ?? 0) ? 85 : 55, finding: "Calorie intake is above target", evidence: [`average ${Math.round(c.daily_average)} kcal against ${c.target} (${c.target_basis})`], confidence: cf, limitations: foodLimit, action: `Trim about ${Math.round((c.daily_average - c.target) / 10) * 10} kcal a day, starting with the meal that contributes most.` });
    else if (c?.target && c.percent_of_target! < 80) add({ area: "nutrition", priority: c.percent_of_target! < 65 ? 80 : 60, finding: "Recorded calories are well below target", evidence: [`average ${Math.round(c.daily_average)} kcal against ${c.target} (${c.target_basis})`], confidence: cf, limitations: foodLimit + " Missed snacks, oils and drinks are a common cause.", action: "First check that everything eaten is being logged. If it is, eat more so training and recovery are supported." });
    else if (c?.target) good.push(`Calories averaged ${Math.round(c.daily_average)} kcal, close to the ${c.target} target.`);
    if (p?.target && p.percent_of_target! < 85) { const s = suggestFoods(db, { nutrient: "protein_g", direction: "more", limit: 4 }).suggestions.map((x) => x.name); add({ area: "nutrition", priority: 78, finding: "Protein is below target", evidence: [`average ${p.daily_average} g against ${p.target} g (${p.target_basis})`, `target met on ${p.days_on_target} logged days`], confidence: cf, limitations: foodLimit, action: `Add about ${Math.round(p.target - p.daily_average)} g a day. Options: ${s.join(", ")}.` }); }
    else if (p?.target) good.push(`Protein averaged ${p.daily_average} g a day.`);
    const low = nut.nutrients.filter((x) => (x.group === "vitamin" || x.group === "mineral" || x.key === "fiber_g") && isLow(x.status) && x.percent_of_target! < 70).sort((a, b) => a.percent_of_target! - b.percent_of_target!).slice(0, 3);
    if (low.length && logged >= 5) add({ area: "nutrition", priority: 52, finding: `Recorded intake is often low in ${low.map((x) => x.label.toLowerCase()).join(", ")}`, evidence: low.map((x) => `${x.label}: ${x.percent_of_target}% of the reference intake, met on ${x.days_on_target} days`), confidence: cf === "high" ? "moderate" : "low", limitations: foodLimit + " This describes food records and is not evidence of a deficiency; only a clinician and tests can assess that.", action: low.map((x) => `${x.label}: ${suggestFoods(db, { nutrient: x.key, direction: "more", limit: 3 }).suggestions.map((s) => s.name).join(", ")}`).join(". ") + "." });
    for (const x of nut.nutrients.filter((x) => x.status === "above limit" && x.percent_of_target! > 110)) add({ area: "nutrition", priority: 45, finding: `${x.label} is above the guide`, evidence: [`average ${x.daily_average} ${x.unit} against a limit of ${x.target} ${x.unit}`], confidence: cf === "high" ? "moderate" : cf, limitations: foodLimit, action: `Find the main sources in recent meals and swap one of them.` });
  } else add({ area: "logging", priority: 50, finding: "There is too little food data to judge nutrition", evidence: [`${logged} of ${n} days have food logged`], confidence: "high", limitations: "None.", action: "Log meals for at least 5 days in a week, including oils and drinks." });

  // Weight
  if (wt && wg && wt.trend.kg_per_week !== undefined) {
    const left = wg.target - wt.latest.kg, want = Math.sign(left), dir = wt.trend.direction, tr = `${wt.trend.kg_per_week! > 0 ? "+" : ""}${wt.trend.kg_per_week} kg a week (±${wt.trend.margin_95})`;
    const c: Finding["confidence"] = wt.trend.entries >= 10 && wt.trend.days_spanned >= 21 ? "high" : "moderate";
    if (Math.abs(left) > 0.5) {
      const ok = (want < 0 && dir === "falling") || (want > 0 && dir === "rising"), pw = Math.abs(wt.trend.percent_per_week!);
      if (!ok) { const e = energyNeeds(db, end), ci = N.get("calories")?.daily_average; add({ area: "weight", priority: 88, finding: `Weight is ${dir === "stable or unclear" ? "not clearly moving" : dir} but the goal is to ${want < 0 ? "lose" : "gain"}`, evidence: [`trend ${tr} over ${wt.trend.days_spanned} days`, `${Math.abs(round(left))} kg from target`, ...(e && ci ? [`logged intake ${Math.round(ci)} kcal; estimated maintenance ${e.kcal} kcal (${e.basis})`] : [])], confidence: c, limitations: "Water, salt, carbohydrate and menstrual cycle can hide 1-2 kg of change for a few weeks.", action: want < 0 ? "If logging is complete, lower intake by 150-250 kcal a day or add steps, then reassess after 2 weeks." : "Add 150-250 kcal a day, then reassess after 2 weeks." }); }
      else if (want < 0 && pw > 1) add({ area: "weight", priority: 82, finding: "Weight is falling quickly", evidence: [`trend ${tr}, ${pw}% of body weight a week`], confidence: c, limitations: "Early loss includes water.", action: "Eat somewhat more to protect muscle and energy; up to about 1% a week is a common ceiling. Ask a doctor if the loss is not intended." });
      else good.push(`Weight is moving toward the target at ${tr}.`);
    } else good.push("Weight is at the target.");
  }

  // Training
  const first = firstWorkout(db), seen = first ? daysBetween(first, end) + 1 : 0, ms = muscleStats(db, n, end);
  const trained = new Set(rows(db, start, end).map((r) => r.date)).size;
  if (trained && seen >= 7) {
    const tc = conf(Math.min(seen, n), n), lim = "Counts logged sets only and uses general set ranges. Muscles worked outside logged exercises are missed.";
    const none = ms.filter((m) => m.status === "not trained" && m.guide[0] >= 4), low = ms.filter((m) => m.status === "low" && m.guide[0] >= 6 && m.per_week < m.guide[0] * 0.6);
    if (none.length) add({ area: "training", priority: 72, finding: `Not trained in this period: ${none.map((m) => m.label.toLowerCase()).join(", ")}`, evidence: none.slice(0, 4).map((m) => `${m.label}: ${m.last_trained ? `last trained ${m.days_since} days ago` : "never logged"}`), confidence: tc, limitations: lim, action: `Add 3-4 sets a week for ${none.slice(0, 2).map((m) => m.label.toLowerCase()).join(" and ")} first.` });
    if (low.length) add({ area: "training", priority: 58, finding: `Low training volume: ${low.slice(0, 4).map((m) => m.label.toLowerCase()).join(", ")}`, evidence: low.slice(0, 4).map((m) => `${m.label}: ${m.per_week} sets a week, guide ${m.guide[0]}-${m.guide[1]}`), confidence: tc, limitations: lim, action: "Raise these by 2-4 sets a week before adding work elsewhere." });
    const push = ms.filter((m) => m.region === "Push").reduce((s, m) => s + m.sets, 0), pull = ms.filter((m) => m.region === "Pull").reduce((s, m) => s + m.sets, 0);
    if (push + pull > 20 && (push > pull * 1.6 || pull > push * 1.8)) add({ area: "training", priority: 48, finding: `${push > pull ? "Pushing" : "Pulling"} work far exceeds ${push > pull ? "pulling" : "pushing"} work`, evidence: [`push ${round(push)} sets, pull ${round(pull)} sets`], confidence: tc, limitations: lim, action: `Swap one ${push > pull ? "press for a row or pulldown" : "row for a press"} each week.` });
    const st = stagnant(db, end); if (st.length) add({ area: "training", priority: 54, period: `${addDays(end, -41)} to ${end}`, finding: `Strength has stalled on ${st.slice(0, 3).map((s) => s.exercise).join(", ")}`, evidence: st.slice(0, 3).map((s) => `${s.exercise}: best estimated 1RM ${s.earlier_best_1rm_kg} then ${s.recent_best_1rm_kg} kg over ${s.sessions} sessions`), confidence: "moderate", limitations: "One-rep max is estimated from sets of 12 reps or fewer. A planned light phase looks the same as a stall.", action: "Change one thing: add a set, change the rep range, or take a lighter week, then check sleep and protein." });
    const l = load(db, end); if (l.change_percent !== null && l.change_percent > 40 && l.sets_last_7_days - l.average_weekly_sets_before! >= 10) add({ area: "recovery", priority: 74, period: `${addDays(end, -34)} to ${end}`, finding: "Training volume jumped this week", evidence: [`${l.sets_last_7_days} sets in 7 days against a usual ${l.average_weekly_sets_before} (+${l.change_percent}%)`], confidence: "moderate", limitations: "Volume alone does not predict injury.", action: "Hold or slightly reduce volume next week." });
    const all = trainingSummary(db, n, end); for (const s of all.left_right_differences.slice(0, 2)) add({ area: "training", priority: 40, finding: `Left and right work is uneven for ${s.muscle.toLowerCase()}`, evidence: [`left ${s.left_sets} sets, right ${s.right_sets} sets`], confidence: "moderate", limitations: "Only sets logged with a side can show a difference.", action: "Match the sets on both sides, starting with the weaker side." });
    const up = all.strength.filter((s) => s.change_percent >= 2).slice(0, 3); if (up.length) good.push(`Strength is up on ${up.map((s) => `${s.exercise} (+${s.change_percent}%)`).join(", ")}.`);
    const wg2 = db.goal("workouts_per_week"); const per = round(trained / (Math.max(7, Math.min(seen, n)) / 7));
    if (wg2 && per < wg2.target * 0.8) add({ area: "training", priority: 62, finding: "Training days are below goal", evidence: [`${per} a week against a goal of ${wg2.target}`], confidence: tc, limitations: "Unlogged workouts are not counted.", action: "Book the next two sessions now, and shorten them if time is the obstacle." });
    else good.push(`Trained ${trained} days in this period.`);
  } else add({ area: "logging", priority: 46, finding: "There is too little workout data to judge training", evidence: [`${trained} training days logged in this period`], confidence: "high", limitations: "None.", action: "Log workouts for at least two weeks." });

  // Recovery and lifestyle
  const life = lifestyle(db, start, end), sl = life.sleep_h, rd = readiness(db, end);
  if (sl?.days_logged >= 4) { if (sl.average < sl.target.value - 0.25) add({ area: "recovery", priority: sl.average < 6 ? 80 : 64, finding: "Sleep is short", evidence: [`average ${sl.average} h against ${sl.target.value} h (${sl.target.basis})`, `${sl.days_on_target} of ${sl.days_logged} nights on target`], confidence: conf(sl.days_logged, n), limitations: "Sleep time is self-reported or device-estimated.", action: "Move bedtime 20-30 minutes earlier and keep the wake time fixed." }); else good.push(`Sleep averaged ${sl.average} h.`); }
  if (life.bedtime?.typical_variation_min > 60) add({ area: "recovery", priority: 42, finding: "Bedtime varies a lot", evidence: [`usual variation of ${life.bedtime.typical_variation_min} minutes around ${life.bedtime.average}`], confidence: conf(life.bedtime.nights, n), limitations: "Uses only nights with a bedtime logged.", action: "Aim for the same one-hour bedtime window every night." });
  if (rd.average_fatigue_7d !== null && rd.average_fatigue_7d >= 6) add({ area: "recovery", priority: 70, period: `${addDays(end, -6)} to ${end}`, finding: "Reported fatigue is high", evidence: [`average ${rd.average_fatigue_7d}/10 over the last week`], confidence: "moderate", limitations: "Self-reported. Fatigue has many causes beyond training.", action: "Take an easier week. See a doctor if it persists despite rest." });
  if (rd.consecutive_training_days >= 6) add({ area: "recovery", priority: 60, finding: "No recent rest day", evidence: [`${rd.consecutive_training_days} training days in a row`], confidence: "high", limitations: "Easy sessions count the same as hard ones here.", action: "Take a rest or light day." });
  const w = life.water_ml, s = life.steps;
  if (w?.days_logged >= 4 && w.average < w.target?.value * 0.75) add({ area: "lifestyle", priority: 36, finding: "Recorded water is below target", evidence: [`average ${w.average} ml against ${w.target.value} ml (${w.target.basis})`], confidence: conf(w.days_logged, n) === "high" ? "moderate" : "low", limitations: "Other drinks and food also provide water and may not be logged.", action: "Add a glass with each meal." });
  if (s?.days_logged >= 4) { if (s.average < s.target.value * 0.8) add({ area: "lifestyle", priority: 44, finding: "Daily steps are below target", evidence: [`average ${s.average} against ${s.target.value} (${s.target.basis})`], confidence: conf(s.days_logged, n), limitations: "Steps taken without the phone or watch are missed.", action: "Add one 10-15 minute walk a day." }); else good.push(`Steps averaged ${s.average} a day.`); }

  return { priorities: out.sort((a, b) => b.priority - a.priority), going_well: good };
}

export function dailyReport(db: Db, date: string) {
  const d = days(db, date, date)[0], n = nutritionSummary(db, date, date), t = targets(db);
  const show = (k: string) => { const x = n.nutrients.find((y) => y.key === k); return x && { amount: x.daily_average, unit: x.unit, target: x.target, percent: x.percent_of_target }; };
  const wk = db.all("SELECT * FROM workouts WHERE date=?", date), rs = rows(db, date, date), life = lifestyle(db, date, date), ms = muscleStats(db, 1, date).filter((m) => m.sets);
  return {
    date, nutrition: d ? { meals: d.meals, calories: show("calories"), protein: show("protein_g"), carbs: show("carbs_g"), fat: show("fat_g"), fibre: show("fiber_g"), calories_remaining: t.calories && Math.round(t.calories.value - (d.totals.calories ?? 0)), micronutrients_below_half_of_reference: n.nutrients.filter((x) => (x.group === "vitamin" || x.group === "mineral") && x.target_kind === "min" && x.data_coverage >= 0.7 && x.percent_of_target! < 50).map((x) => `${x.label} ${x.percent_of_target}%`), above_limit: n.nutrients.filter((x) => x.status?.startsWith("above")).map((x) => x.label), data_quality: n.calories_by_data_quality, note: "One day's micronutrients mean little; look at weekly averages." } : "No food logged.",
    training: wk.length ? { workouts: wk.map((w) => ({ id: w.id, name: w.name, type: w.type, duration_min: w.duration_min })), exercises: [...new Set(rs.map((r) => r.name))], muscles_trained: ms.map((m) => ({ muscle: m.label, sets: m.sets })) } : "No workout logged.",
    lifestyle: { sleep_h: life.sleep_h?.average, steps: life.steps?.average, active_min: life.active_min?.average, water_ml: life.water_ml?.average, water_target_ml: life.water_ml?.target?.value, fatigue: life.fatigue?.average, habits: life.habits },
    weight_kg: series(db, "weight_kg", date, date)[0]?.value, goals: goalProgress(db, date),
  };
}
export function goalProgress(db: Db, end: string) {
  return db.goals().map((g) => {
    const b = { metric: g.metric, kind: g.kind, target: g.target, deadline: g.deadline ?? undefined };
    if (g.metric === "weight_kg") return { ...b, ...(weightTrend(db, addDays(end, -41), end)?.goal ?? { status: "no recent weight entries" }) };
    if (g.metric === "workouts_per_week") return { ...b, last_7_days: new Set(rows(db, addDays(end, -6), end).map((r) => r.date)).size };
    const isFood = nutritionKeys.has(g.metric), s = isFood ? days(db, addDays(end, -6), end).filter((d) => d.totals[g.metric] !== undefined).map((d) => d.totals[g.metric]) : undefined;
    if (s) return { ...b, average_7d: s.length ? round(mean(s)) : null, days_logged: s.length };
    const m = series(db, g.metric, addDays(end, -89), end);
    return { ...b, latest: m.at(-1) ?? null, change_90d: m.length > 1 ? round(m.at(-1)!.value - m[0].value) : undefined };
  });
}
import { NUTRIENT as nutritionKeys } from "./data/nutrients.ts";

export function periodReport(db: Db, n: number, end: string) {
  const start = addDays(end, -n + 1), pe = addDays(start, -1), ps = addDays(pe, -n + 1), nut = nutritionSummary(db, start, end), prev = nutritionSummary(db, ps, pe), tr = trainingSummary(db, n, end), ptr = trainingSummary(db, n, pe), life = lifestyle(db, start, end), plife = lifestyle(db, ps, pe), f = findings(db, n, end);
  const a = (x: typeof nut, k: string) => x.nutrients.find((y) => y.key === k)?.daily_average ?? null;
  const cmp = (k: string, now: number | null | undefined, before: number | null | undefined) => ({ metric: k, now: now ?? null, previous: before ?? null });
  return {
    period: { start, end, days: n }, top_priorities: f.priorities.slice(0, 3), other_findings: f.priorities.slice(3).map((x) => ({ finding: x.finding, evidence: x.evidence[0], confidence: x.confidence })), going_well: f.going_well,
    compared_with_previous_period: [cmp("calories per logged day", a(nut, "calories"), a(prev, "calories")), cmp("protein_g per logged day", a(nut, "protein_g"), a(prev, "protein_g")), cmp("days with food logged", nut.period.days_logged, prev.period.days_logged), cmp("training days", tr.training_days, ptr.training_days), cmp("working sets", tr.working_sets, ptr.working_sets), cmp("sleep_h", life.sleep_h?.average, plife.sleep_h?.average), cmp("steps", life.steps?.average, plife.steps?.average), cmp("water_ml", life.water_ml?.average, plife.water_ml?.average)],
    nutrition: { consistency: nut.consistency, variety: nut.variety, macros: nut.nutrients.filter((x) => x.group === "macro").map((x) => ({ [x.key]: x.daily_average, target: x.target })), gaps: nut.nutrients.filter((x) => isLow(x.status)).map((x) => `${x.label} ${x.percent_of_target}%`), data_quality: nut.calories_by_data_quality, notes: nut.notes },
    body: bodyProgress(db, start, end), training: { workouts: tr.workouts, sets_by_region: tr.sets_by_region, muscles: tr.muscles.map((m) => ({ muscle: m.label, per_week: m.per_week, status: m.status, days_since: m.days_since })), strength: tr.strength.slice(0, 8), stagnant: tr.stagnant_exercises, load: tr.load }, lifestyle: life, goals: goalProgress(db, end),
  };
}

export const QUESTIONS = ["weight_not_changing", "enough_calories_and_protein", "missing_nutrients", "neglected_muscles", "training_volume", "strength", "body_change", "recovery", "diet_fits_goals", "improve_this_week", "weight_goal_progress", "overall"] as const;
// Evidence for one question
export function answer(db: Db, q: (typeof QUESTIONS)[number], n: number) {
  const end = db.now().date, start = addDays(end, -n + 1), f = findings(db, n, end), only = (...a: Area[]) => f.priorities.filter((x) => a.includes(x.area));
  const nut = () => nutritionSummary(db, start, end), brief = () => { const x = nut(); return { period: x.period, macros: x.nutrients.filter((y) => y.group === "macro"), notes: x.notes }; };
  const energy = () => {
    const need = energyNeeds(db, end), ds = days(db, start, end), w = weightTrend(db, start, end), intake = ds.length ? Math.round(mean(ds.map((d) => d.totals.calories ?? 0))) : null;
    const exp = need && intake ? round(((intake - need.kcal) * 7) / 7700, 2) : null;
    return { maintenance: need ?? "Needs weight, height, birth year and sex, or 2+ weeks of food and weight logs.", average_logged_intake: intake, days_logged: `${ds.length}/${n}`, expected_kg_per_week_from_logged_intake: need?.basis.startsWith("your logged") ? null : exp, observed_kg_per_week: w?.trend.kg_per_week ?? null, how_to_read: "If logged intake predicts faster change than observed, the likeliest causes are unlogged food, a maintenance estimate that is off, or short-term water shifts. This data cannot tell them apart." };
  };
  const ev = (): Row => {
    switch (q) {
      case "weight_not_changing": return { energy_balance: energy(), weight: weightTrend(db, start, end) ?? null, waist_and_others: bodyProgress(db, start, end).measurements, activity: { steps: lifestyle(db, start, end).steps, workouts: weekly(db, Math.ceil(n / 7), end) } };
      case "enough_calories_and_protein": return { energy_balance: energy(), nutrition: brief() };
      case "missing_nutrients": { const x = nut(); return { period: x.period, low: x.nutrients.filter((y) => isLow(y.status)), not_enough_data: x.nutrients.filter((y) => y.status === "not enough data").map((y) => y.label), variety: x.variety, notes: x.notes }; }
      case "neglected_muscles": return { muscles: muscleStats(db, n, end).sort((a, b) => a.per_week / a.guide[0] - b.per_week / b.guide[0]) };
      case "training_volume": return { weekly: weekly(db, Math.max(4, Math.ceil(n / 7)), end), load: load(db, end) };
      case "strength": { const t = trainingSummary(db, n, end); return { changes: t.strength, stagnant: t.stagnant_exercises, recent: t.strength.slice(0, 3).map((s) => exerciseProgress(db, s.exercise, n, end)) }; }
      case "body_change": return bodyProgress(db, start, end);
      case "recovery": return { readiness: readiness(db, end), load: load(db, end), lifestyle: lifestyle(db, start, end) };
      case "diet_fits_goals": return { goals: goalProgress(db, end), primary_goal: db.profile().primary_goal ?? null, nutrition: nut(), energy_balance: energy() };
      case "weight_goal_progress": return { weight: weightTrend(db, start, end) ?? null, energy_balance: energy() };
      default: return { goals: goalProgress(db, end), nutrition: brief(), training: muscleStats(db, n, end).map((m) => ({ muscle: m.label, per_week: m.per_week, status: m.status })), recovery: readiness(db, end), weight: weightTrend(db, start, end)?.trend ?? null };
    }
  };
  const area: Record<string, Area[]> = { weight_not_changing: ["weight", "nutrition", "logging"], enough_calories_and_protein: ["nutrition", "logging"], missing_nutrients: ["nutrition", "logging"], neglected_muscles: ["training", "logging"], training_volume: ["training", "recovery"], strength: ["training", "recovery", "nutrition"], body_change: ["weight", "training"], recovery: ["recovery", "lifestyle"], diet_fits_goals: ["nutrition", "weight"], weight_goal_progress: ["weight", "nutrition"] };
  return { question: q, period: { start, end, days: n }, findings: (area[q] ? only(...area[q]) : f.priorities).slice(0, 4), going_well: f.going_well, evidence: ev() };
}
