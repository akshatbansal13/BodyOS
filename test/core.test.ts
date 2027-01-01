import { test } from "node:test";
import assert from "node:assert/strict";
import { Db, addDays, matchScore, regress } from "../src/db.ts";
import { bodyProgress, composition, energyNeeds, lifestyle, logMetric, weightTrend } from "../src/body.ts";
import { allowedFood, days, foods, logMeal, nutritionSummary, searchFoods, suggestFoods, targets } from "../src/nutrition.ts";
import { exerciseProgress, load, logWorkout, muscleDetail, muscleStats, stagnant, suggestTraining, trainingSummary } from "../src/training.ts";
import { QUESTIONS, answer, dailyReport, findings, periodReport } from "../src/analyst.ts";
import { deleteRecord, exportAll, listRecords, restoreRecord, updateRecord } from "../src/records.ts";
import { mapData, mapText, standalone } from "../src/map.ts";
import { demo } from "./sample.ts";

const fresh = () => { const d = new Db(":memory:"); d.setProfile({ timezone: "UTC" }); return d; };
const near = (a: number, b: number, e = 0.06) => assert.ok(Math.abs(a - b) <= e, `${a} is not near ${b}`);
const lift = (db: Db, date: string, exercise: string, sets: any[], unit: "kg" | "lb" = "kg") => logWorkout(db, { date, weight_unit: unit, exercises: [{ exercise, sets }] });

test("meal totals scale by weight and unit", () => {
  const db = fresh(), r = logMeal(db, { date: "2026-05-01", category: "lunch", items: [{ food: "chicken breast", state: "cooked", quantity: 200, unit: "g" }, { food: "roti", quantity: 2, unit: "pieces" }, { food: "milk", quantity: 240, unit: "ml" }] });
  near(r.meal_totals.protein_g, 62 + 7.84 + 7.8, 0.2); assert.equal(r.items[2].grams, 244);
});
test("state picks raw or cooked; mismatch warns", () => {
  const db = fresh(); assert.match(logMeal(db, { date: "2026-05-01", category: "lunch", items: [{ food: "rice", state: "raw", quantity: 60, unit: "g" }] }).items[0].name, /raw/);
  assert.ok(logMeal(db, { date: "2026-05-01", category: "lunch", items: [{ food: "lentils", state: "raw", quantity: 50, unit: "g" }] }).warnings.length);
});
test("an unknown food saves nothing, even with valid items beside it", () => {
  const db = fresh(); assert.throws(() => logMeal(db, { date: "2026-05-01", category: "lunch", items: [{ food: "rice" }, { food: "dragon stew" }] }), /Nothing was logged/);
  assert.equal(db.all("SELECT * FROM meals").length, 0); assert.throws(() => logMeal(db, { date: "2026-05-01", category: "lunch", items: [{ food: "egg", unit: "bucket" }] }), /no weight for unit/);
});
test("everyday names match, near misses do not", () => {
  const db = fresh(), top = (q: string) => searchFoods(db, q, 1)[0];
  for (const [q, want] of [["oats", "Oats, dry"], ["eggs", "Egg, whole, boiled"], ["dal", "Lentils, cooked"], ["dahi", "Curd, plain"], ["bananas", "Banana"]]) { assert.equal(top(q).food.name, want, q); assert.ok(top(q).score >= 0.75, q); }
  assert.ok(matchScore("peanut butter cookie", "Butter", ["salted butter"]) < 0.75);
});
test("unknown nutrients are not counted as zero", () => {
  const db = fresh(); db.setProfile({ sex: "female", birth_year: 1995 });
  for (let i = 1; i < 8; i++) logMeal(db, { date: `2026-05-0${i}`, category: "lunch", items: [{ food: "restaurant thali", estimated_nutrients: { calories: 900, protein_g: 25 } }] });
  const n = nutritionSummary(db, "2026-05-01", "2026-05-07"); assert.equal(n.nutrients.find((x) => x.key === "iron_mg"), undefined);
  logMeal(db, { date: "2026-05-07", category: "snack", items: [{ food: "apple" }] });
  assert.equal(nutritionSummary(db, "2026-05-01", "2026-05-07").nutrients.find((x) => x.key === "iron_mg")!.status, "not enough data");
  assert.equal(nutritionSummary(db, "2026-05-01", "2026-05-07").calories_by_data_quality.estimated, "100%");
});
test("saved meals can be reused", () => {
  const db = fresh(); logMeal(db, { date: "2026-05-01", category: "breakfast", items: [{ food: "oats", quantity: 50, unit: "g" }, { food: "milk" }], save_as: "Usual" });
  assert.equal(logMeal(db, { date: "2026-05-02", category: "breakfast", saved_meal: "usual" }).items.length, 2);
});
test("food suggestions respect diet and allergies", () => {
  const db = fresh(); db.setProfile({ diet: "vegetarian", allergies: ["peanuts"] });
  const s = suggestFoods(db, { nutrient: "protein_g", direction: "more", limit: 20 }).suggestions.map((x) => x.name).join(); assert.doesNotMatch(s, /chicken|fish|tuna|egg|peanut|beef|prawn/i); assert.match(s, /Paneer|Tofu|Soy/);
  db.setProfile({ diet: "vegan" }); for (const n of ["Ghee", "Paneer", "Whey protein powder", "Egg white, cooked", "Milk, whole", "Honey", "Curd, plain", "Cheddar cheese", "Ice cream, vanilla", "Tea with milk and sugar", "Naan"]) assert.equal(allowedFood(db, foods(db).find((f) => f.name === n)!), false, n);
  const swap = suggestFoods(db, { nutrient: "calories", direction: "less", instead_of: "almonds" }); assert.ok(swap.suggestions.every((x) => x.name !== "Almonds"));
});
test("volume credits primary 1 and secondary 0.5; warm-ups and cardio are left out", () => {
  const db = fresh(); logWorkout(db, { date: "2026-05-10", weight_unit: "kg", exercises: [{ exercise: "bench press", sets: [{ reps: 10, weight: 40, warmup: true }, { count: 4, reps: 8, weight: 80 }] }, { exercise: "running", sets: [{ duration_s: 1800 }] }] });
  const m = Object.fromEntries(muscleStats(db, 7, "2026-05-10").map((x) => [x.id, x])); assert.equal(m.chest.sets, 4); assert.equal(m.triceps.sets, 2); assert.equal(m.quads.sets, 0); assert.equal(m.calves.last_trained, null); assert.equal(m.chest.days_since, 0);
  assert.equal(trainingSummary(db, 7, "2026-05-10").volume_kg, 2560);
});
test("left and right sets are tracked apart", () => {
  const db = fresh(); logWorkout(db, { date: "2026-05-10", weight_unit: "kg", exercises: [{ exercise: "dumbbell row", sets: [{ count: 3, reps: 10, weight: 30, side: "left" }, { count: 6, reps: 10, weight: 30, side: "right" }] }] });
  const l = muscleStats(db, 7, "2026-05-10").find((x) => x.id === "lats")!; assert.deepEqual([l.left, l.right, l.sets], [3, 6, 4.5]); assert.ok(trainingSummary(db, 7, "2026-05-10").left_right_differences.length);
});
test("new lifters are not scaled over days before they started", () => {
  const db = fresh(); lift(db, "2026-05-08", "squat", [{ count: 10, reps: 5, weight: 100 }]); assert.equal(muscleStats(db, 90, "2026-05-10").find((m) => m.id === "quads")!.per_week, 10);
});
test("records, pounds and one-rep max", () => {
  const db = fresh(); assert.equal(lift(db, "2026-05-01", "deadlift", [{ reps: 5, weight: 225 }], "lb").personal_records.length, 0);
  const r = lift(db, "2026-05-08", "deadlift", [{ reps: 5, weight: 110 }]); assert.equal(r.personal_records.length, 2);
  const p = exerciseProgress(db, "deadlift", 90, "2026-05-10"); near(p.sessions[0].top_kg!, 102.058, 0.01); near(p.records.best_estimated_1rm_kg!, 128.3); assert.ok(p.change.change_percent > 7);
});
test("stalls and load jumps are found", () => {
  const db = fresh(), end = "2026-05-31"; for (let i = 5; i >= 0; i--) lift(db, addDays(end, -7 * i), "bench", [{ count: i ? 4 : 16, reps: 8, weight: 80 }]);
  assert.equal(stagnant(db, end)[0].exercise, "Barbell bench press"); assert.equal(load(db, end).change_percent, 300);
});
test("weight trend, goal estimate and plateau", () => {
  const db = fresh(), end = "2026-05-31"; db.insert("goals", { metric: "weight_kg", kind: "target", target: 75, start_value: 82, created: "2026-04-01" });
  for (let i = 28; i >= 0; i--) logMetric(db, { metric: "weight_kg", value: 80 - (28 - i) * 0.07 + (i % 2 ? 0.2 : -0.2), date: addDays(end, -i) });
  const t = weightTrend(db, addDays(end, -29), end)!; near(t.trend.kg_per_week!, -0.49, 0.05); assert.equal(t.trend.direction, "falling"); const e = t.goal!.estimate; assert.ok(e.earliest <= e.likely && e.likely <= e.latest);
  const flat = fresh(); flat.insert("goals", { metric: "weight_kg", kind: "target", target: 75, start_value: 82, created: "2026-04-01" }); for (let i = 28; i >= 0; i--) logMetric(flat, { metric: "weight_kg", value: 80 + (i % 3) * 0.3, date: addDays(end, -i) });
  assert.ok(findings(flat, 30, end).priorities.some((f) => /not clearly moving/.test(f.finding)));
});
test("energy needs: formula first, then the user's own data", () => {
  const db = fresh(), end = "2026-05-31"; assert.equal(energyNeeds(db, end), undefined); db.setProfile({ sex: "male", birth_year: 1996, height_cm: 180, activity_level: "moderate" }); logMetric(db, { metric: "weight_kg", value: 80, date: addDays(end, -27) });
  assert.equal(energyNeeds(db, end)!.kcal, Math.round((800 + 1125 - 150 + 5) * 1.55));
  for (let i = 26; i >= 0; i--) { logMetric(db, { metric: "weight_kg", value: 80 - (27 - i) * 0.05, date: addDays(end, -i) }); logMeal(db, { date: addDays(end, -i - 1), category: "lunch", items: [{ food: "x", estimated_nutrients: { calories: 2200 } }] }); }
  near(energyNeeds(db, end)!.kcal, 2585, 5);
});
test("values outside plausible ranges are refused, daily totals replace, water adds", () => {
  const db = fresh(); assert.throws(() => logMetric(db, { metric: "weight_kg", value: 700, date: "2026-05-01" }), /plausible/);
  logMetric(db, { metric: "steps", value: 4000, date: "2026-05-01" }); assert.equal(logMetric(db, { metric: "steps", value: 9000, date: "2026-05-01" }).replaced, 4000);
  logMetric(db, { metric: "water_ml", value: 500, date: "2026-05-01" }); logMetric(db, { metric: "water_ml", value: 700, date: "2026-05-01" });
  const l = lifestyle(db, "2026-05-01", "2026-05-01"); assert.equal(l.steps.average, 9000); assert.equal(l.water_ml.average, 1200);
});
test("bedtimes across midnight average correctly", () => {
  const db = fresh(); ["23:30", "00:30", "23:50", "00:10"].forEach((bedtime, i) => logMetric(db, { metric: "sleep_h", value: 7, date: `2026-05-0${i + 1}`, data: { bedtime } })); assert.equal(lifestyle(db, "2026-05-01", "2026-05-07").bedtime.average, "00:00");
});
test("composition labels how each value was obtained", () => {
  const db = fresh(); db.setProfile({ sex: "male", height_cm: 180 }); for (const [metric, value] of [["weight_kg", 81], ["waist_cm", 85], ["neck_cm", 38]] as const) logMetric(db, { metric, value, date: "2026-05-01" });
  const c = composition(db, "2026-05-02"); assert.equal(c.bmi.value, 25); assert.equal(c.bmi.type, "calculated"); assert.equal(c.body_fat_tape.type, "estimated"); near(c.body_fat_tape.percent, 16.6, 0.6);
});
test("edit, delete with confirmation, and undo", () => {
  const db = fresh(), id = logMeal(db, { date: "2026-05-01", category: "lunch", items: [{ food: "rice", quantity: 100, unit: "g" }, { food: "dal" }] }).meal_id, item = (listRecords(db, "meal", {})[0] as any).items[0].item_id;
  const u = updateRecord(db, "meal_item", item, { grams: 200 }); near(days(db, "2026-05-01", "2026-05-01")[0].totals.calories, 260 + 232, 1); restoreRecord(db, u.undo_id);
  const before = days(db, "2026-05-01", "2026-05-01"); assert.equal((deleteRecord(db, "meal", id, false) as any).needs_confirmation, true); assert.equal(days(db, "2026-05-01", "2026-05-01").length, 1);
  const d = deleteRecord(db, "meal", id, true) as any; assert.equal(days(db, "2026-05-01", "2026-05-01").length, 0); assert.equal(db.all("SELECT * FROM meal_items").length, 0); restoreRecord(db, d.undo_id); assert.deepEqual(days(db, "2026-05-01", "2026-05-01"), before);
  assert.throws(() => updateRecord(db, "meal", id, { "id=1;--": 1 }), /Editable fields/);
});
test("an empty database gives safe answers everywhere", () => {
  const db = fresh(); assert.doesNotThrow(() => { for (const q of QUESTIONS) JSON.stringify(answer(db, q, 30)); dailyReport(db, "2026-05-01"); periodReport(db, 30, "2026-05-01"); mapText(mapData(db)); bodyProgress(db, "2026-04-01", "2026-05-01"); targets(db); suggestTraining(db, {}); muscleDetail(db, "lats", 30); exportAll(db); });
  assert.ok(findings(db, 30).priorities.every((f) => f.area === "logging"));
});
test("sample history produces the expected findings, with evidence", () => {
  const db = fresh(), end = "2026-06-30"; demo(db, end); const f = findings(db, 30, end), all = f.priorities.map((x) => x.finding).join("\n");
  assert.match(all, /Not trained in this period: .*(abs|calves|hamstrings)/); assert.match(all, /stalled on .*bench/i); assert.match(all, /Sleep is short/); assert.match(all, /Left and right work is uneven/); assert.match(f.going_well.join(), /toward the target/);
  for (const x of f.priorities) assert.ok(x.evidence.length && x.limitations && x.action && x.confidence && x.period); for (let i = 1; i < f.priorities.length; i++) assert.ok(f.priorities[i - 1].priority >= f.priorities[i].priority);
  assert.doesNotMatch(JSON.stringify([f, periodReport(db, 30, end), ...QUESTIONS.map((q) => answer(db, q, 30))]), /NaN|Infinity/);
  assert.match(standalone("x=/*BODYOS_DATA*/null", mapData(db, 30, end)), /^x=\{/);
});
test("regression needs variation in time", () => { assert.equal(regress([[1, 2], [1, 3]]), undefined); });
test("notes that look like JSON are kept as plain text", () => {
  const db = fresh(); logMetric(db, { metric: "weight_kg", value: 80, date: "2026-05-01", notes: "[after gym" });
  assert.equal((listRecords(db, "metric", {})[0] as any).notes, "[after gym"); assert.equal((exportAll(db) as any).profile.timezone, "UTC");
});
