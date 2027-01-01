import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { DATA_DIR, type Db, type Row, UserError, addDays, round } from "./db.ts";
import { MUSCLES, MUSCLE_IDS } from "./data/muscles.ts";
import { NUTRIENT, NUTRIENTS, NUTRIENT_KEYS } from "./data/nutrients.ts";
import { MEASUREMENTS, METRICS, bodyProgress, latest, lifestyle, logMetric } from "./body.ts";
import { foodView, frequentFoods, logMeal, nutritionSummary, days, searchFoods, suggestFoods, targets, usdaSearch } from "./nutrition.ts";
import { LB, exerciseProgress, logWorkout, muscleDetail, searchExercises, suggestTraining, trainingSummary } from "./training.ts";
import { QUESTIONS, answer, dailyReport, goalProgress, periodReport } from "./analyst.ts";
import { RECORD_TYPES, deleteRecord, exportAll, listRecords, restoreRecord, updateRecord } from "./records.ts";
import { mapData, mapText, standalone } from "./map.ts";

const INSTRUCTIONS = `BodyOS stores the user's own nutrition, training, body, sleep and lifestyle records. It is the source of truth across conversations.
- Read before answering: call a BodyOS tool for any question about the user's history, progress or plans. Do not rely on earlier chat.
- For "why" or "how am I doing" questions use analyze_health. For a summary of a day, week or month use health_report. To show muscles use show_body_map.
- If get_profile shows missing basics (sex, birth year, height, weight, timezone, goal), offer to fill them in once; do not block on it.
- Logging: turn plain language into one call per meal or workout. Do not invent amounts; if a portion is unclear, assume a typical one, say so, and let the user correct it. If a food is missing from the database, try search_foods with include_usda, then estimated_nutrients.
- After logging, confirm briefly what was saved, and mention any warnings and matches.
- Deleting, and replacing an existing goal, need the user's explicit yes before you pass confirm: true. Edits and deletions return an undo_id for restore_record.
- Lead with at most three recommendations. For each give the evidence, period, confidence and limitation returned by the tool.
- Say whether values are measured, verified, estimated or calculated. Missing data is not zero.
- Training volume is not proof of muscle growth. Food records cannot show a deficiency. Do not diagnose. For sharp or lasting pain, fainting, chest symptoms, disordered eating, pregnancy or medical conditions, point to a health professional.`;

const date = z.string().regex(/^\d{4}-\d\d-\d\d$/).refine((d) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d), "not a real date").describe("YYYY-MM-DD in the user's timezone. Defaults to today.");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).describe("24-hour HH:MM");
const side = z.enum(["left", "right"]);
const muscle = z.enum(MUSCLE_IDS);
const period = z.union([z.literal(7), z.literal(14), z.literal(30), z.literal(90)]);
const nutrientMap = z.record(z.string(), z.number().min(0));
const text = (o: unknown) => ({ content: [{ type: "text" as const, text: typeof o === "string" ? o : JSON.stringify(o) }] });
export const MAP_URI = "ui://bodyos/body-map.html";

export interface Options { html: () => string; local: boolean }

export function createServer(db: Db, opt: Options) {
  const s = new McpServer({ name: "bodyos", title: "BodyOS", version: "0.1.0" }, { instructions: INSTRUCTIONS });
  const read = { readOnlyHint: true, openWorldHint: false }, write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
  function tool<S extends z.ZodObject>(name: string, title: string, description: string, annotations: Row, inputSchema: S, fn: (a: z.infer<S>) => unknown, _meta?: Row) {
    s.registerTool(name, { title, description, inputSchema, annotations, ...(_meta ? { _meta } : {}) }, (async (a: z.infer<S>) => {
      try { const r = await fn(a); return r && typeof r === "object" && "content" in r ? r : text(r); } catch (e) {
        if (!(e instanceof UserError)) console.error(`[bodyos] ${name}:`, e);
        return { ...text(e instanceof UserError ? e.message : "BodyOS hit an internal error. Nothing was saved by this call."), isError: true };
      }
    }) as any);
  }
  const today = () => db.now().date;
  const noFuture = (d: string) => { if (d > addDays(today(), 1)) throw new UserError(`${d} is in the future. Nothing was logged.`); return d; };
  const range = (a: { start?: string; end?: string; days?: number }, def = 7): [string, string] => { const e = a.end ?? today(), st = a.start ?? addDays(e, -(a.days ?? def) + 1); if (st > e) throw new UserError("start is after end."); return [st, e]; };
  const rangeIn = { start: date.optional().describe("First day, YYYY-MM-DD"), end: date.optional().describe("Last day, YYYY-MM-DD. Defaults to today."), days: z.number().int().min(1).max(730).optional().describe("Length of the period ending at `end`, if start is not given") };

  // Profile and goals
  tool("get_profile", "Get profile and goals", "The user's profile, active goals with progress, daily targets and frequent foods. Good first call in a conversation.", read, z.object({}), () => {
    const p = db.profile(), miss = (["sex", "birth_year", "height_cm", "timezone", "activity_level", "primary_goal", "equipment"] as const).filter((k) => p[k] === undefined), w = latest(db, "weight_kg");
    return { now: db.now(), profile: p, missing: [...miss, ...(w ? [] : ["weight"])], current_weight: w && { kg: round(w.value), date: w.date }, goals: goalProgress(db, today()), daily_targets: Object.fromEntries(Object.entries(targets(db)).filter(([k, v]) => NUTRIENT.get(k)?.group === "macro" || v.basis === "your goal")), frequent_foods: frequentFoods(db, 10), saved_meals: db.all("SELECT name FROM saved_meals").map((r) => r.name) };
  });
  tool("update_profile", "Update profile", "Save profile facts the user has stated. Only pass fields to change. Lists replace the old list.", { ...write, idempotentHint: true }, z.object({
    name: z.string().optional(), sex: z.enum(["male", "female"]).optional().describe("Used only for energy and nutrient reference formulas"), birth_year: z.number().int().min(1900).max(2022).optional(), height_cm: z.number().min(80).max(250).optional(),
    timezone: z.string().optional().describe("IANA name such as Asia/Kolkata"), activity_level: z.enum(["sedentary", "light", "moderate", "active", "very_active"]).optional(), primary_goal: z.string().optional(), experience: z.enum(["beginner", "intermediate", "advanced"]).optional(),
    diet: z.string().optional().describe("For example vegetarian, eggetarian, vegan, none"), allergies: z.array(z.string()).optional(), equipment: z.array(z.string()).optional().describe("Any of barbell, dumbbell, machine, cable, kettlebell, bodyweight"), limitations: z.array(z.string()).optional().describe("Injuries or movements to avoid, in the user's words"),
  }), (a) => { if (a.timezone) try { new Intl.DateTimeFormat("en", { timeZone: a.timezone }); } catch { throw new UserError(`"${a.timezone}" is not a valid timezone name.`); } db.setProfile(a); return { saved: a }; });
  const goalMetrics = ["weight_kg", "workouts_per_week", ...Object.keys(METRICS).filter((k) => !["weight_kg", "habit", "soreness", "rest_day"].includes(k)), ...NUTRIENT_KEYS] as [string, ...string[]];
  tool("set_goal", "Set a goal", "Set one target, such as weight_kg 72, protein_g 140, sleep_h 8, steps 9000 or workouts_per_week 4. If a goal for this metric exists, nothing changes until confirm is true.", write, z.object({
    metric: z.enum(goalMetrics), target: z.number().min(0), kind: z.enum(["min", "max", "target"]).optional().describe("min: at least, max: at most, target: close to. A sensible default is used."), deadline: date.optional().describe("YYYY-MM-DD"), notes: z.string().optional(), confirm: z.boolean().optional().describe("Set true only after the user agrees to replace an existing goal"),
  }), (a) => {
    const d = METRICS[a.metric]; if (d && (a.target < d.min || a.target > d.max)) throw new UserError(`${d.label} target must be between ${d.min} and ${d.max} ${d.unit}.`);
    if (a.metric === "calories" && a.target < 1000) throw new UserError("A calorie target under 1000 kcal needs medical supervision, so BodyOS will not set it.");
    const h = db.profile().height_cm; if (a.metric === "weight_kg" && h && a.target / (h / 100) ** 2 < 18.5) throw new UserError(`${a.target} kg would be a BMI under 18.5 at ${h} cm, which is underweight. BodyOS will not set it; please discuss a target with a health professional.`);
    const old = db.goal(a.metric);
    if (old && old.target !== a.target && !a.confirm) return { saved: false, needs_confirmation: true, current: { target: old.target, kind: old.kind, deadline: old.deadline }, proposed: { target: a.target }, next: "Ask the user, then call again with confirm: true." };
    const isMax = ["sodium_mg", "added_sugar_g", "sat_fat_g", "cholesterol_mg", "fatigue", "stress"].includes(a.metric), isTarget = ["calories", "carbs_g", "fat_g"].includes(a.metric) || METRICS[a.metric]?.domain === "body";
    return db.tx(() => { if (old) db.run("UPDATE goals SET ended=? WHERE id=?", today(), old.id); const kind = a.kind ?? (isMax ? "max" : isTarget ? "target" : "min"); const id = db.insert("goals", { metric: a.metric, kind, target: a.target, start_value: METRICS[a.metric]?.domain === "body" ? latest(db, a.metric)?.value : undefined, deadline: a.deadline, notes: a.notes, created: today() }); return { saved: true, goal_id: id, metric: a.metric, target: a.target, kind, replaced: old && { target: old.target } }; });
  });

  // Nutrition
  tool("search_foods", "Search foods", "Find foods and their nutrition per 100 g. Searches built-in, custom and previously fetched foods. With include_usda the search words are sent to the public USDA FoodData Central service, and results are saved as verified foods.", { ...read, readOnlyHint: false, destructiveHint: false, openWorldHint: true }, z.object({ query: z.string().min(2), state: z.enum(["raw", "cooked", "ready"]).optional(), include_usda: z.boolean().optional(), limit: z.number().int().min(1).max(20).optional() }), async (a) => {
    const usda = a.include_usda ? await usdaSearch(db, a.query, a.limit ?? 5) : [], ids = new Set(usda.map((f) => f.id));
    const r = [...searchFoods(db, a.query, a.limit ?? 5, a.state).map((x) => x.food).filter((f) => !ids.has(f.id)), ...usda].map(foodView);
    return r.length ? { results: r } : { results: [], next: a.include_usda ? "Use estimated_nutrients in log_meal, or save_food from a label." : "Try include_usda: true." };
  });
  tool("save_food", "Save a custom food", "Save a food from its label or a recipe so it can be logged by name. Give nutrients for the stated amount.", write, z.object({
    name: z.string().min(2), nutrients: nutrientMap.describe(`Keys: ${NUTRIENT_KEYS.join(", ")}. Leave out anything unknown.`), amount_g: z.number().positive().describe("Grams (or ml) that the nutrients refer to"), serving_g: z.number().positive().optional(), aliases: z.array(z.string()).optional(), state: z.enum(["raw", "cooked", "ready"]).optional(), from_label: z.boolean().describe("True if copied from a label or official source, false if estimated"),
  }), (a) => {
    const bad = Object.keys(a.nutrients).filter((k) => !NUTRIENT.has(k)); if (bad.length) throw new UserError(`Unknown nutrient keys: ${bad.join(", ")}.`);
    if (a.nutrients.calories === undefined) throw new UserError("calories is required.");
    const per = Object.fromEntries(Object.entries(a.nutrients).map(([k, v]) => [k, round((v / a.amount_g) * 100, 3)]));
    if (per.calories > 905) throw new UserError(`That is ${round(per.calories)} kcal per 100 g, more than pure fat. Check amount_g.`);
    const id = db.insert("foods", { name: a.name, aliases: a.aliases ?? [], state: a.state ?? "ready", units: { serving: a.serving_g ?? a.amount_g }, nutrients: per, quality: a.from_label ? "user" : "estimated", source: a.from_label ? "entered from label" : "user estimate" });
    return { food_id: id, name: a.name, per_100g: per };
  });
  tool("log_meal", "Log a meal", "Record what was eaten. Each item is matched to the food database by name or food_id, or carries estimated_nutrients (totals for the amount eaten) when the food is unknown. If any item cannot be matched, nothing is saved and the closest foods are returned.", write, z.object({
    items: z.array(z.object({ food: z.string().optional(), food_id: z.number().int().optional(), quantity: z.number().positive().optional(), unit: z.string().optional().describe("g, ml, cup, tbsp, tsp, piece, slice, bowl, katori, glass, scoop, serving and so on. Default serving."), state: z.enum(["raw", "cooked", "ready"]).optional(), preparation: z.string().optional().describe("For example grilled, fried in oil"), estimated_nutrients: nutrientMap.optional().describe(`Totals for this item. Keys: ${NUTRIENT_KEYS.slice(0, 11).join(", ")} and others from the nutrient list.`) })).optional(),
    saved_meal: z.string().optional().describe("Name of a saved meal to log"), category: z.enum(["breakfast", "lunch", "dinner", "snack", "pre_workout", "post_workout"]).optional().describe("Guessed from the time if left out"), date: date.optional(), time: time.optional(), notes: z.string().optional(), save_as: z.string().optional().describe("Also save these items under this name for reuse"),
  }), (a) => {
    const n = db.now(), d = noFuture(a.date ?? n.date), t = a.time ?? (d === n.date ? n.time : undefined), h = t ? +t.slice(0, 2) : 12;
    const r = logMeal(db, { ...a, date: d, time: t, category: a.category ?? (h < 11 ? "breakfast" : h < 16 ? "lunch" : h < 19 ? "snack" : "dinner") }), x = days(db, d, d)[0], g = targets(db);
    return { ...r, day_so_far: { calories: Math.round(x.totals.calories ?? 0), calorie_target: g.calories?.value, protein_g: round(x.totals.protein_g ?? 0), protein_target_g: g.protein_g?.value } };
  });
  tool("get_nutrition", "Analyse nutrition", "Average intake of calories, macros, vitamins and minerals against targets, with consistency, variety, gaps and data quality. Use one day for a daily view.", read, z.object({ ...rangeIn, by_day: z.boolean().optional().describe("Add a per-day table of calories and macros") }), (a) => {
    const [st, e] = range(a); return { ...nutritionSummary(db, st, e), by_day: a.by_day ? days(db, st, e).map((d) => ({ date: d.date, meals: d.meals, ...Object.fromEntries(["calories", "protein_g", "carbs_g", "fat_g", "fiber_g", "sodium_mg"].map((k) => [k, d.totals[k] === undefined ? null : round(d.totals[k])])) })) : undefined };
  });
  tool("suggest_foods", "Suggest foods or swaps", "Rank foods that are rich (more) or low (less) in a nutrient per calorie, respecting the saved diet and allergies. With instead_of, suggests swaps within the same food group.", read, z.object({ nutrient: z.enum(NUTRIENT_KEYS as [string, ...string[]]), direction: z.enum(["more", "less"]), instead_of: z.string().optional(), limit: z.number().int().min(1).max(20).optional() }), (a) => suggestFoods(db, a));

  // Training
  tool("search_exercises", "Search exercises", "Find exercises with their muscles, equipment, movement pattern and one- or two-sided type.", read, z.object({ query: z.string().optional(), muscle: muscle.optional(), equipment: z.enum(["barbell", "dumbbell", "machine", "cable", "kettlebell", "bodyweight"]).optional(), limit: z.number().int().min(1).max(40).optional() }), (a) => searchExercises(db, a));
  tool("save_exercise", "Add an exercise", "Add an exercise that is not in the library.", write, z.object({ name: z.string().min(2), primary_muscles: z.array(muscle).min(1), secondary_muscles: z.array(muscle).optional(), equipment: z.enum(["barbell", "dumbbell", "machine", "cable", "kettlebell", "bodyweight"]), pattern: z.string().optional(), category: z.enum(["compound", "isolation", "cardio"]), unilateral: z.boolean().optional(), aliases: z.array(z.string()).optional() }), (a) => {
    if (db.get("SELECT id FROM exercises WHERE name=? COLLATE NOCASE", a.name)) throw new UserError(`"${a.name}" already exists.`);
    return { exercise_id: db.insert("exercises", { name: a.name, aliases: a.aliases ?? [], prim: a.primary_muscles, sec: a.secondary_muscles ?? [], equipment: a.equipment, pattern: a.pattern ?? "", category: a.category, unilateral: !!a.unilateral, custom: 1 }), name: a.name };
  });
  tool("log_workout", "Log a workout", "Record a workout with its exercises and sets. Use count for identical sets, e.g. 3x8 at 60 is one entry with count 3. Returns sets per muscle and any personal records. Cardio uses duration_s and distance_km.", write, z.object({
    name: z.string().optional(), type: z.enum(["strength", "hypertrophy", "cardio", "mobility", "sport", "mixed"]).optional(), date: date.optional(), time: time.optional(), duration_min: z.number().positive().max(1000).optional(), rpe: z.number().min(1).max(10).optional().describe("Whole-session effort"), notes: z.string().optional(), weight_unit: z.enum(["kg", "lb"]).optional().describe("Default kg"),
    exercises: z.array(z.object({ exercise: z.string(), sets: z.array(z.object({ count: z.number().int().min(1).max(30).optional(), reps: z.number().min(0).max(1000).optional(), weight: z.number().min(0).optional().describe("Load used. For dumbbells give the weight of one dumbbell. Leave out for bodyweight."), duration_s: z.number().positive().optional(), distance_km: z.number().positive().optional(), rest_s: z.number().min(0).optional(), rpe: z.number().min(1).max(10).optional(), rir: z.number().min(0).max(20).optional(), side: side.optional().describe("For one-sided work"), warmup: z.boolean().optional(), notes: z.string().optional() })).min(1) })).min(1),
  }), (a) => { const n = db.now(), d = noFuture(a.date ?? n.date); return logWorkout(db, { ...a, date: d, time: a.time ?? (d === n.date ? n.time : undefined), weight_unit: a.weight_unit ?? "kg" }); });
  tool("analyze_training", "Analyse training", "Workouts, weekly volume, sets per muscle against a general guide, strength changes, stalls, left-right differences, load changes and readiness.", read, z.object({ days: z.number().int().min(7).max(365).optional().describe("Default 30"), end: date.optional() }), (a) => trainingSummary(db, a.days ?? 30, a.end));
  tool("exercise_progress", "Exercise progress", "Session-by-session history, records and estimated one-rep max for one exercise.", read, z.object({ exercise: z.string(), days: z.number().int().min(7).max(1095).optional().describe("Default 90") }), (a) => exerciseProgress(db, a.exercise, a.days ?? 90));
  tool("suggest_training", "Suggest training changes", "For undertrained or chosen muscles: how many sets to add and which exercises fit the user's equipment, with soreness, discomfort and limitations to respect.", read, z.object({ muscles: z.array(muscle).optional(), equipment: z.array(z.string()).optional(), days: z.number().int().min(7).max(90).optional() }), (a) => suggestTraining(db, a));

  // Body
  const ui = { ui: { resourceUri: MAP_URI }, "ui/resourceUri": MAP_URI };
  tool("show_body_map", "Show body map", "Show the interactive body map: front, back, side and 3D views shaded by training, with a panel for each muscle. Use whenever the user wants to see their body, muscles, balance or what is neglected.", read, z.object({ days: period.optional().describe("Default 30"), muscle: muscle.optional().describe("Muscle to open first") }), (a) => {
    const d = { ...mapData(db, a.days ?? 30), focus: a.muscle ?? null }; let note = "";
    if (opt.local) try { const f = join(DATA_DIR, "body-map.html"); writeFileSync(f, standalone(opt.html(), d)); note = `\nIf no interactive view appeared, the user can open this file in a browser: ${f}`; } catch (e) { console.error("[bodyos] could not write body-map.html:", e); }
    return { ...text(mapText(d) + note), structuredContent: d };
  }, ui);
  tool("muscle_detail", "Muscle history", "Training history, exercises, strength, weekly sets and related measurements for one muscle group.", read, z.object({ muscle, days: z.number().int().min(7).max(365).optional().describe("Default 30") }), (a) => muscleDetail(db, a.muscle, a.days ?? 30));
  tool("log_body", "Log weight and measurements", "Record weight, body fat, lean mass or tape measurements. State how each was obtained.", write, z.object({
    date: date.optional(), time: time.optional(), method: z.enum(["measured", "estimated", "device"]).optional().describe("measured: scale or tape. device: smart scale, DEXA and so on. estimated: a guess. Default measured, or estimated for body fat."), source: z.string().optional().describe("For example DEXA, smart scale"), notes: z.string().optional(),
    weight: z.number().positive().optional(), weight_unit: z.enum(["kg", "lb"]).optional(), body_fat_pct: z.number().optional(), lean_mass: z.number().positive().optional().describe("In weight_unit"),
    measurements: z.array(z.object({ part: z.enum(MEASUREMENTS.map((m) => m.replace("_cm", "")) as [string, ...string[]]), value: z.number().positive(), side: side.optional() })).optional(), length_unit: z.enum(["cm", "in"]).optional(),
  }), (a) => {
    const d = noFuture(a.date ?? today()), k = a.weight_unit === "lb" ? LB : 1, c = a.length_unit === "in" ? 2.54 : 1, b = { date: d, time: a.time, method: a.method, source: a.source, notes: a.notes };
    const prev = latest(db, "weight_kg", addDays(d, -1));
    const out = db.tx(() => [...(a.weight ? [logMetric(db, { ...b, metric: "weight_kg", value: a.weight * k })] : []), ...(a.body_fat_pct !== undefined ? [logMetric(db, { ...b, metric: "body_fat_pct", value: a.body_fat_pct, method: a.method ?? "estimated" })] : []), ...(a.lean_mass ? [logMetric(db, { ...b, metric: "lean_mass_kg", value: a.lean_mass * k, method: a.method ?? "estimated" })] : []), ...(a.measurements ?? []).map((m) => logMetric(db, { ...b, metric: m.part + "_cm", value: m.value * c, side: m.side }))]);
    if (!out.length) throw new UserError("Nothing to log: give a weight, body_fat_pct, lean_mass or measurements.");
    const jump = a.weight && prev && Math.abs(a.weight * k - prev.value) > 5 && d <= addDays(prev.date, 14);
    return { date: d, logged: out, warning: jump ? `Weight differs by ${round(a.weight! * k - prev.value)} kg from ${prev.date}. Check the value and unit with the user.` : undefined };
  });
  tool("body_progress", "Body progress", "Weight trend with averages and rate, goal estimate, measurements first against latest, body composition with each value marked measured, estimated or calculated, plus photos and posture notes.", read, z.object(rangeIn), (a) => { const [st, e] = range(a, 30); return bodyProgress(db, st, e); });
  tool("log_observation", "Log posture, mobility or discomfort", "Record a posture note, mobility limit, range of motion, left-right movement difference or discomfort. These are observations, not diagnoses.", write, z.object({ kind: z.enum(["posture", "mobility", "range_of_motion", "movement_difference", "discomfort", "recovery"]), area: z.string().describe("For example left shoulder, hips, ankles"), side: z.enum(["left", "right", "both"]).optional(), severity: z.number().min(0).max(10).optional(), value: z.number().optional().describe("Measured value, such as degrees"), unit: z.string().optional(), notes: z.string().optional(), date: date.optional() }), (a) => ({ observation_id: db.insert("observations", { ...a, date: noFuture(a.date ?? today()) }), saved: a, note: a.kind === "discomfort" && (a.severity ?? 0) >= 7 ? "Severe discomfort: suggest stopping the movement and seeing a health professional." : undefined }));
  const photoDir = join(DATA_DIR, "photos");
  tool("log_progress_photo", "Record a progress photo", `Record a progress photo by date and view. To let BodyOS show it later, the user puts the image in the photos folder of the BodyOS data folder and gives its file name. Without a file, notes are still kept.`, write, z.object({ view: z.enum(["front", "back", "side", "other"]), file: z.string().optional().describe("File name only, inside the photos folder"), notes: z.string().optional().describe("Neutral observations such as lighting, pose and visible changes"), date: date.optional() }), (a) => {
    mkdirSync(photoDir, { recursive: true });
    if (a.file && (basename(a.file) !== a.file || !/\.(jpe?g|png|webp)$/i.test(a.file) || !existsSync(join(photoDir, a.file)))) throw new UserError(`"${a.file}" was not found in ${opt.local ? photoDir : "the BodyOS photos folder"}. Images there: ${readdirSync(photoDir).join(", ") || "none"}. Use a jpg, png or webp file name.`);
    return { photo_id: db.insert("photos", { view: a.view, file: a.file, notes: a.notes, date: noFuture(a.date ?? today()) }) };
  });
  tool("view_progress_photos", "View progress photos", "Return saved progress photos of one view, earliest and latest in the period, for visual comparison. Lighting, pose and pump affect how photos look.", read, z.object({ view: z.enum(["front", "back", "side", "other"]), ...rangeIn }), (a) => {
    const [st, e] = range(a, 365), ps = db.all("SELECT * FROM photos WHERE view=? AND date BETWEEN ? AND ? ORDER BY date,id", a.view, st, e); if (!ps.length) return { photos: [], note: "No photos recorded for this view and period." };
    const c: Row[] = [{ type: "text", text: JSON.stringify(ps.map(({ id, date, notes, file }) => ({ id, date, notes, has_image: !!file }))) }];
    for (const p of ps.length > 1 ? [ps[0], ps.at(-1)!] : ps) { if (!p.file) continue; const f = join(photoDir, basename(p.file)); if (existsSync(f) && statSync(f).size < 5e6) c.push({ type: "text", text: p.date }, { type: "image", data: readFileSync(f).toString("base64"), mimeType: { ".png": "image/png", ".webp": "image/webp" }[extname(f).toLowerCase()] ?? "image/jpeg" }); else c.push({ type: "text", text: `${p.date}: image missing or over 5 MB.` }); }
    return { content: c };
  });

  // Lifestyle
  const L = (k: string) => z.number().min(METRICS[k].min).max(METRICS[k].max).optional();
  tool("log_lifestyle", "Log sleep, activity, water and habits", "Record any of these for a day. Water adds to the day's total. Everything else is the day's value and replaces an earlier entry for that date. Sleep belongs to the day the user woke up.", write, z.object({
    date: date.optional(), sleep_h: L("sleep_h").describe("Worked out from bedtime and wake_time if left out"), bedtime: time.optional(), wake_time: time.optional(), sleep_quality: L("sleep_quality"), sleep_deep_h: L("sleep_deep_h"), sleep_rem_h: L("sleep_rem_h"), sleep_light_h: L("sleep_light_h"),
    steps: L("steps").describe("Total for the day so far"), distance_km: L("distance_km"), active_min: L("active_min"), calories_burned: L("calories_burned"), water_ml: L("water_ml").describe("Amount to add"), fatigue: L("fatigue").describe("0 fresh to 10 exhausted"), stress: L("stress"), resting_hr: L("resting_hr"), hrv_ms: L("hrv_ms"),
    soreness: z.array(z.object({ muscle, level: z.number().min(0).max(10) })).optional(), rest_day: z.boolean().optional(), habits: z.array(z.object({ name: z.string().min(1), done: z.boolean().optional(), amount: z.number().min(0).optional() })).optional(), source: z.string().optional().describe("For example watch, phone"), notes: z.string().optional(),
  }), (a) => {
    const d = noFuture(a.date ?? today()), b = { date: d, source: a.source, notes: a.notes, method: a.source ? "device" : "self-reported" };
    let sl = a.sleep_h; const span = a.bedtime && a.wake_time ? (() => { const m = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3); return ((m(a.wake_time!) - m(a.bedtime!) + 1440) % 1440) / 60; })() : undefined; sl ??= span;
    const out = db.tx(() => {
      const r: unknown[] = []; const put = (metric: string, value: number, x: Row = {}) => r.push(logMetric(db, { ...b, metric, value, ...x }));
      if (sl !== undefined) put("sleep_h", sl, a.bedtime || a.wake_time ? { data: { bedtime: a.bedtime, wake_time: a.wake_time } } : {});
      for (const k of ["sleep_quality", "sleep_deep_h", "sleep_rem_h", "sleep_light_h", "steps", "distance_km", "active_min", "calories_burned", "water_ml", "fatigue", "stress", "resting_hr", "hrv_ms"] as const) if (a[k] !== undefined) put(k, a[k]!);
      for (const x of a.soreness ?? []) put("soreness", x.level, { label: x.muscle });
      if (a.rest_day !== undefined) put("rest_day", +a.rest_day);
      for (const h of a.habits ?? []) put("habit", h.amount ?? +(h.done ?? true), { label: h.name.toLowerCase().trim() });
      return r;
    });
    if (!out.length) throw new UserError("Nothing to log.");
    const w = a.water_ml !== undefined ? db.get("SELECT SUM(value) v FROM metrics WHERE metric='water_ml' AND date=?", d)!.v : undefined;
    return { date: d, logged: out, water_total_ml: w };
  });
  tool("get_lifestyle", "Analyse lifestyle", "Sleep, bedtime consistency, steps, activity, water, fatigue, soreness, rest days and habits against targets.", read, z.object(rangeIn), (a) => { const [st, e] = range(a); return lifestyle(db, st, e); });

  // Analyst
  tool("health_report", "Health report", "A daily, weekly or monthly report across nutrition, training, body, sleep and goals. Weekly and monthly reports rank priorities and compare with the previous period.", read, z.object({ period: z.enum(["day", "week", "month"]), date: date.optional().describe("The day, or the last day of the week or month. Defaults to today.") }), (a) => { const d = a.date ?? today(); return a.period === "day" ? dailyReport(db, d) : periodReport(db, a.period === "week" ? 7 : 30, d); });
  tool("analyze_health", "Ask the health analyst", "Gathers the records relevant to a question across all areas and returns ranked findings, each with evidence, period, confidence, limitations and an action. Use for why, how and what-should-I-do questions.", read, z.object({ question: z.enum(QUESTIONS), days: z.number().int().min(7).max(365).optional().describe("Default 30") }), (a) => answer(db, a.question, a.days ?? 30));

  // Records
  tool("list_records", "List records", "Raw saved entries with their ids, newest first. Use to look something up or find an id to correct.", read, z.object({ type: z.enum(RECORD_TYPES), start: date.optional(), end: date.optional(), metric: z.string().optional().describe("For type metric, such as weight_kg or sleep_h"), limit: z.number().int().min(1).max(200).optional() }), (a) => listRecords(db, a.type, a));
  tool("update_record", "Correct a record", "Change fields on a saved entry. Returns before and after values and an undo_id.", { ...write, destructiveHint: true }, z.object({ type: z.enum(RECORD_TYPES), id: z.number().int(), changes: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])) }), (a) => updateRecord(db, a.type, a.id, a.changes));
  tool("delete_record", "Delete a record", "Delete a saved entry. The first call only previews it. Pass confirm: true after the user agrees. Can be undone with restore_record.", { ...write, destructiveHint: true }, z.object({ type: z.enum(RECORD_TYPES), id: z.number().int(), confirm: z.boolean().optional() }), (a) => deleteRecord(db, a.type, a.id, !!a.confirm));
  tool("restore_record", "Undo a change", "Undo an edit or deletion using its undo_id.", write, z.object({ undo_id: z.number().int() }), (a) => restoreRecord(db, a.undo_id));

  // Resources
  const json = (uri: URL, o: unknown) => ({ contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(o) }] });
  const res = (name: string, uri: string, title: string, description: string, fn: () => unknown) => s.registerResource(name, uri, { title, description, mimeType: "application/json" }, async (u) => json(u, fn()));
  res("profile", "bodyos://profile", "Profile and goals", "Profile, goals and daily targets", () => ({ profile: db.profile(), goals: goalProgress(db, today()), targets: targets(db) }));
  res("today", "bodyos://today", "Today", "Today's report", () => dailyReport(db, today()));
  res("week", "bodyos://report/week", "Last 7 days", "Weekly report", () => periodReport(db, 7, today()));
  res("month", "bodyos://report/month", "Last 30 days", "Monthly report", () => periodReport(db, 30, today()));
  res("muscles", "bodyos://reference/muscles", "Muscle groups", "Muscle ids, regions and weekly set guides", () => MUSCLES);
  res("nutrients", "bodyos://reference/nutrients", "Nutrients", "Nutrient keys, units and reference intakes", () => NUTRIENTS.map(({ usda: _u, ...n }) => n));
  res("export", "bodyos://export", "Full export", "All of the user's records as JSON", () => exportAll(db));
  const uiMeta = { ui: { csp: { connectDomains: [], resourceDomains: [] }, prefersBorder: false } };
  s.registerResource("body-map", MAP_URI, { title: "Body map", mimeType: "text/html;profile=mcp-app", _meta: uiMeta }, async () => ({ contents: [{ uri: MAP_URI, mimeType: "text/html;profile=mcp-app", text: opt.html(), _meta: uiMeta }] }));

  // Prompts
  const prompt = (name: string, title: string, description: string, body: string) => s.registerPrompt(name, { title, description }, () => ({ messages: [{ role: "user" as const, content: { type: "text" as const, text: body } }] }));
  prompt("get_started", "Set up BodyOS", "Fill in the profile and first goals", "Help me set up BodyOS. Call get_profile, then ask me for what is missing in one short message: sex, birth year, height, weight, timezone, activity level, main goal, diet and allergies, equipment, and injuries. Save my answers, then suggest calorie, protein, sleep and training goals and set the ones I agree to.");
  prompt("daily_check_in", "Daily check-in", "Log the day and see where it stands", "Run my daily check-in. Get today's health_report, tell me briefly what is logged, ask about anything missing (meals, workout, sleep, water, steps, how I feel), log my answers, then give me the one thing that matters most for the rest of the day.");
  prompt("weekly_review", "Weekly review", "Review the last 7 days", "Review my week. Call health_report for the week and show_body_map with 7 days. Tell me what went well, the top three priorities with evidence, confidence and limits, and a simple plan for next week.");
  prompt("monthly_review", "Monthly review", "Review the last 30 days", "Review my month. Call health_report for the month, body_progress for 30 days and show_body_map with 30 days. Cover weight, measurements, strength, nutrition gaps, sleep and goal progress, and keep training activity separate from actual physical change.");
  prompt("plan_next_workout", "Plan my next workout", "A session based on recent training and recovery", "Plan my next workout. Use suggest_training and analyze_training for 14 days. Respect my equipment, limitations, soreness and recovery. Give exercises, sets, reps and target effort with a one-line reason for each. Offer to log it when I am done.");
  s.registerPrompt("ask_my_data", { title: "Ask about my health data", description: "Answer a question from my records", argsSchema: z.object({ question: z.string() }) }, ({ question }) => ({ messages: [{ role: "user" as const, content: { type: "text" as const, text: `Answer this from my BodyOS records: ${question}\nRetrieve the relevant records first, starting with analyze_health. Say what the evidence supports, how confident you are, and what is missing.` } }] }));
  return s;
}
