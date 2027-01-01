// Sample history; needs an empty BODYOS_HOME
import { Db, addDays } from "../src/db.ts";
import { logMetric } from "../src/body.ts";
import { logMeal } from "../src/nutrition.ts";
import { logWorkout } from "../src/training.ts";
export function demo(db: Db, end = db.now().date, n = 70) {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), j = (v: number, s: number) => v + (rnd() - 0.5) * 2 * s;
  db.setProfile({ sex: "male", birth_year: 1996, height_cm: 176, activity_level: "moderate", primary_goal: "lose fat and keep muscle", equipment: ["barbell", "dumbbell", "cable", "machine"], timezone: "UTC" });
  const goal = (metric: string, kind: string, target: number, start?: number) => db.insert("goals", { metric, kind, target, start_value: start, created: addDays(end, -n) });
  goal("weight_kg", "target", 74, 82); goal("protein_g", "min", 140); goal("workouts_per_week", "min", 4); goal("sleep_h", "min", 7.5);
  for (let i = n; i >= 0; i--) {
    const date = addDays(end, -i), t = n - i, k = 1 + t * 0.0016, kg = (v: number) => Math.round((v * k) / 2.5) * 2.5;
    logMetric(db, { metric: "weight_kg", value: 82 - t * 0.045 + j(0, 0.5), date });
    logMetric(db, { metric: "sleep_h", value: j(6.6, 0.9), date, data: { bedtime: `${String(23 + (rnd() > 0.5 ? 0 : -1)).padStart(2, "0")}:${rnd() > 0.5 ? "45" : "10"}` } });
    logMetric(db, { metric: "steps", value: Math.round(j(7200, 2500)), date }); logMetric(db, { metric: "water_ml", value: Math.round(j(1900, 500)), date });
    if (rnd() > 0.1) {
      logMeal(db, { date, time: "08:30", category: "breakfast", items: [{ food: "oats", quantity: 60, unit: "g" }, { food: "milk", quantity: 1, unit: "glass" }, { food: "banana" }] });
      logMeal(db, { date, time: "13:30", category: "lunch", items: [{ food: "roti", quantity: 3, unit: "piece" }, { food: "dal", quantity: 1, unit: "bowl" }, { food: "chicken curry", quantity: rnd() > 0.5 ? 1 : 0.5, unit: "bowl" }] });
      logMeal(db, { date, time: "20:30", category: "dinner", items: [{ food: "rice", quantity: 1.5, unit: "cup" }, { food: "paneer", quantity: 100, unit: "g" }, { food: "sabzi", quantity: 1, unit: "bowl" }, { food: "ghee", quantity: 1, unit: "tsp" }] });
    }
    const s = (count: number, reps: number, weight?: number, x = {}) => [{ count, reps, weight, rir: 2, ...x }], day = t % 7;
    const W = (name: string, exercises: any[]) => logWorkout(db, { date, name, type: "hypertrophy", duration_min: 60, weight_unit: "kg", exercises });
    if (day === 0) W("Push", [{ exercise: "bench press", sets: s(4, 8, 70) }, { exercise: "incline db press", sets: s(3, 10, kg(24)) }, { exercise: "ohp", sets: s(3, 8, kg(42.5)) }, { exercise: "pushdown", sets: s(3, 12, kg(27.5)) }]);
    if (day === 2) W("Pull", [{ exercise: "lat pulldown", sets: s(4, 10, kg(60)) }, { exercise: "one arm dumbbell row", sets: [...s(3, 10, kg(28), { side: "left" }), ...s(5, 10, kg(28), { side: "right" })] }, { exercise: "barbell curl", sets: s(3, 10, kg(30)) }]);
    if (day === 4 && t < 52) W("Legs", [{ exercise: "squat", sets: s(4, 6, kg(95)) }, { exercise: "leg press", sets: s(3, 12, kg(150)) }]);
    if (day === 5) W("Chest and arms", [{ exercise: "bench", sets: s(4, 8, 70) }, { exercise: "cable fly", sets: s(3, 12, kg(15)) }, { exercise: "hammer curl", sets: s(3, 12, kg(14)) }]);
    if (t % 14 === 0) for (const [m, v, side] of [["waist_cm", 90 - t * 0.05], ["chest_cm", 102 + t * 0.006], ["arm_cm", 35 + t * 0.008, "left"], ["arm_cm", 35.6 + t * 0.009, "right"], ["thigh_cm", 58, "left"], ["thigh_cm", 58.2, "right"], ["neck_cm", 38]] as [string, number, string?][]) logMetric(db, { metric: m, value: v, side, date });
  }
  logMetric(db, { metric: "soreness", label: "lats", value: 5, date: end });
}
if (process.argv[1]?.endsWith("sample.ts")) {
  if (!process.env.BODYOS_HOME) { console.error("Set BODYOS_HOME to an empty folder first, so sample data never mixes with yours."); process.exit(1); }
  const db = new Db(); if (db.get("SELECT 1 FROM metrics LIMIT 1")) { console.error("That folder already has records."); process.exit(1); } demo(db); console.log("Sample data added.");
}
