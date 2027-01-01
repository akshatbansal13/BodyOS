import { type Db, type Row, UserError, daysBetween, matchScore, mean, round, sd } from "./db.ts";
import { NUTRIENT, NUTRIENTS, NUTRIENT_KEYS, referenceIntake } from "./data/nutrients.ts";
import { energyNeeds, latest } from "./body.ts";

export interface Food { id: number; name: string; aliases: string[]; group: string; state: string; units: Record<string, number>; nutrients: Record<string, number>; quality: string; source: string }
const MASS: Record<string, number> = { g: 1, gram: 1, grams: 1, kg: 1000, oz: 28.35, lb: 453.6, mg: 0.001 };
const VOL: Record<string, number> = { ml: 1, l: 1000, litre: 1000, liter: 1000 };

const toFood = (r: Row): Food => ({ id: r.id, name: r.name, aliases: JSON.parse(r.aliases), group: r.grp, state: r.state, units: JSON.parse(r.units), nutrients: JSON.parse(r.nutrients), quality: r.quality, source: r.source });
export const foods = (db: Db) => db.all("SELECT * FROM foods").map(toFood);

export function searchFoods(db: Db, q: string, limit = 8, state?: string) {
  const rank: Record<string, number> = { user: 0.03, verified: 0.02, estimated: 0 };
  return foods(db).map((f) => ({ food: f, score: matchScore(q, f.name, f.aliases), bonus: (rank[f.quality] ?? 0) + (state && f.state === state ? 0.05 : 0) }))
    .filter((x) => x.score > 0.3).sort((a, b) => b.score + b.bonus - a.score - a.bonus).slice(0, limit);
}
export function foodView(f: Food) {
  return { food_id: f.id, name: f.name, state: f.state, units_in_grams: f.units, data_quality: f.quality, source: f.source, per_100g: f.nutrients };
}
export function frequentFoods(db: Db, limit = 15) {
  return db.all("SELECT name, food_id, COUNT(*) times, ROUND(AVG(grams)) avg_grams FROM meal_items GROUP BY name ORDER BY times DESC, name LIMIT ?", limit);
}

export interface ItemIn { food?: string; food_id?: number; quantity?: number; unit?: string; state?: string; preparation?: string; estimated_nutrients?: Record<string, number> }

function toGrams(f: Food, qty: number, unit: string): number {
  const u = unit.toLowerCase().trim();
  const own = f.units[u] ?? f.units[u.replace(/s$/, "")] ?? f.units[u.replace(/es$/, "")];
  if (own) return qty * own;
  if (MASS[u]) return qty * MASS[u];
  if (VOL[u]) {
    // Density from cup weight, else water
    const d = f.units.cup ? f.units.cup / 240 : f.units.tbsp ? f.units.tbsp / 14.8 : 1;
    return qty * VOL[u] * d;
  }
  throw new UserError(`"${f.name}" has no weight for unit "${unit}". Use grams or one of: ${Object.keys(f.units).join(", ")}.`);
}

function resolveItem(db: Db, it: ItemIn) {
  const warnings: string[] = [];
  if (it.estimated_nutrients) {
    if (!it.food) throw new UserError("Items with estimated_nutrients also need a food name.");
    const bad = Object.keys(it.estimated_nutrients).filter((k) => !NUTRIENT.has(k));
    if (bad.length) throw new UserError(`Unknown nutrient keys: ${bad.join(", ")}. Valid: ${NUTRIENT_KEYS.join(", ")}`);
    const g = it.unit && MASS[it.unit.toLowerCase()] ? (it.quantity ?? 1) * MASS[it.unit.toLowerCase()] : null;
    return { row: { food_id: null, name: it.food, quantity: it.quantity ?? 1, unit: it.unit ?? "serving", grams: g, state: it.state, preparation: it.preparation, nutrients: it.estimated_nutrients, quality: "estimated" }, warnings };
  }
  let f: Food | undefined;
  if (it.food_id) {
    const r = db.get("SELECT * FROM foods WHERE id=?", it.food_id);
    if (!r) throw new UserError(`No food with id ${it.food_id}.`);
    f = toFood(r);
  } else {
    if (!it.food) throw new UserError("Each item needs food, food_id or estimated_nutrients.");
    const c = searchFoods(db, it.food, 5, it.state);
    if (!c.length || c[0].score < 0.75)
      throw new UserError(`"${it.food}" is not in the food database. ${c.length ? `Closest: ${c.map((x) => `${x.food.name} (id ${x.food.id})`).join("; ")}. ` : ""}Nothing was logged. Retry with a food_id, look it up with search_foods (include_usda), or pass estimated_nutrients with totals for the amount eaten.`);
    f = c[0].food;
    // Prefer the stated raw/cooked form
    if (it.state && f.state !== it.state) { const base = (n: string) => n.replace(/,\s*(raw|cooked|dry|boiled)$/i, ""), b = base(f.name); f = foods(db).find((x) => x.state === it.state && base(x.name) === b) ?? f; }
    if (c[0].score < 0.98) warnings.push(`"${it.food}" was matched to "${f.name}".`);
  }
  if (it.state && it.state !== f.state && ["raw", "cooked"].includes(it.state) && ["raw", "cooked"].includes(f.state))
    warnings.push(`${f.name} values are for the ${f.state} state but the item was logged as ${it.state}; weight changes in cooking, so this can be off by 25% or more.`);
  const unit = it.unit ?? "serving", qty = it.quantity ?? 1;
  const grams = toGrams(f, qty, unit);
  if (!(grams > 0) || grams > 5000) throw new UserError(`${qty} ${unit} of ${f.name} is ${round(grams)} g, which looks wrong. Nothing was logged.`);
  const nutrients = Object.fromEntries(Object.entries(f.nutrients).map(([k, v]) => [k, round((v * grams) / 100, 3)]));
  return { row: { food_id: f.id, name: f.name, quantity: qty, unit, grams: round(grams), state: it.state ?? f.state, preparation: it.preparation, nutrients, quality: f.quality }, warnings };
}

export function logMeal(db: Db, m: { items?: ItemIn[]; saved_meal?: string; category: string; date: string; time?: string; notes?: string; save_as?: string }) {
  let items = m.items ?? [];
  if (m.saved_meal) {
    const s = db.get("SELECT * FROM saved_meals WHERE name=?", m.saved_meal);
    if (!s) throw new UserError(`No saved meal "${m.saved_meal}". Saved: ${db.all("SELECT name FROM saved_meals").map((r) => r.name).join(", ") || "none"}.`);
    items = [...JSON.parse(s.items), ...items];
  }
  if (!items.length) throw new UserError("Nothing to log: give items or a saved_meal.");
  const resolved = items.map((i) => resolveItem(db, i));
  return db.tx(() => {
    const id = db.insert("meals", { date: m.date, time: m.time, category: m.category, notes: m.notes });
    for (const r of resolved) db.insert("meal_items", { meal_id: id, ...r.row });
    if (m.save_as) db.run("INSERT INTO saved_meals(name,items) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET items=excluded.items", m.save_as, JSON.stringify(items));
    const totals = sum(resolved.map((r) => r.row.nutrients));
    return {
      meal_id: id, date: m.date, category: m.category,
      items: resolved.map((r) => ({ name: r.row.name, amount: `${r.row.quantity} ${r.row.unit}`, grams: r.row.grams, calories: round(r.row.nutrients.calories ?? 0, 0), protein_g: round(r.row.nutrients.protein_g ?? 0), data_quality: r.row.quality })),
      meal_totals: pick(totals, ["calories", "protein_g", "carbs_g", "fat_g", "fiber_g"]),
      saved_as: m.save_as, warnings: resolved.flatMap((r) => r.warnings),
    };
  });
}
export const sum = (xs: Record<string, number>[]) => { const t: Record<string, number> = {}; for (const x of xs) for (const k in x) t[k] = (t[k] ?? 0) + x[k]; return t; };
const pick = (o: Record<string, number>, ks: string[]) => Object.fromEntries(ks.filter((k) => o[k] !== undefined).map((k) => [k, round(o[k], k === "calories" ? 0 : 1)]));

export interface Day { date: string; meals: number; totals: Record<string, number>; known: Record<string, number>; quality: Record<string, number> }
// known: calorie share with data
export function days(db: Db, start: string, end: string): Day[] {
  const rows = db.all("SELECT m.date, m.id mid, i.nutrients, i.quality FROM meals m JOIN meal_items i ON i.meal_id=m.id WHERE m.date BETWEEN ? AND ? ORDER BY m.date", start, end);
  const by = new Map<string, { n: Record<string, number>; q: string; mid: number }[]>();
  for (const r of rows) (by.get(r.date) ?? by.set(r.date, []).get(r.date)!).push({ n: JSON.parse(r.nutrients), q: r.quality, mid: r.mid });
  return [...by].map(([date, its]) => {
    const totals = sum(its.map((i) => i.n)), cal = Math.max(1, totals.calories ?? 0);
    const known: Record<string, number> = {};
    for (const k of NUTRIENT_KEYS) known[k] = Math.min(1, its.reduce((s, i) => s + (i.n[k] !== undefined ? (i.n.calories ?? 0) : 0), 0) / cal);
    const quality: Record<string, number> = {};
    for (const i of its) quality[i.q] = (quality[i.q] ?? 0) + (i.n.calories ?? 0) / cal;
    return { date, meals: new Set(its.map((i) => i.mid)).size, totals, known, quality };
  });
}

export function targets(db: Db): Record<string, { kind: string; value: number; basis: string }> {
  const p = db.profile(), age = p.birth_year ? +db.now().date.slice(0, 4) - p.birth_year : undefined;
  const out: Record<string, { kind: string; value: number; basis: string }> = {};
  const need = energyNeeds(db), w = latest(db, "weight_kg")?.value, gw = db.goal("weight_kg");
  if (need) {
    const dir = gw && w ? Math.sign(Math.abs(gw.target - w) < 0.5 ? 0 : gw.target - w) : 0;
    out.calories = { kind: "target", value: Math.round((need.kcal * (dir < 0 ? 0.85 : dir > 0 ? 1.08 : 1)) / 10) * 10, basis: `estimated: ${need.basis}${dir ? `, adjusted for a weight ${dir < 0 ? "loss" : "gain"} goal` : ""}` };
  }
  if (w) out.protein_g = { kind: "min", value: Math.round(w * 1.6), basis: "general guide for people who lift, 1.6 g per kg body weight" };
  for (const d of NUTRIENTS) {
    const r = referenceIntake(d.key, p.sex, age);
    if (r !== undefined) out[d.key] = { kind: "min", value: r, basis: `adult reference intake${p.sex ? "" : " (sex not set, higher value used)"}` };
    if (d.limit) out[d.key] = { kind: "max", value: d.limit, basis: "general upper guide" };
  }
  const cal = db.goal("calories")?.target ?? out.calories?.value;
  if (cal) out.sat_fat_g = { kind: "max", value: Math.round((cal * 0.1) / 9), basis: "under 10% of calories" };
  for (const g of db.goals()) if (NUTRIENT.has(g.metric)) out[g.metric] = { kind: g.kind, value: g.target, basis: "your goal" };
  return out;
}

const MIN_KNOWN = 0.7;
export function nutritionSummary(db: Db, start: string, end: string) {
  const ds = days(db, start, end), span = daysBetween(start, end) + 1, t = targets(db);
  const nutrients = NUTRIENTS.flatMap((d) => {
    const use = ds.filter((x) => x.totals[d.key] !== undefined);
    if (!use.length) return [];
    const avg = mean(use.map((x) => x.totals[d.key])), known = mean(ds.map((x) => x.known[d.key])), g = t[d.key];
    const met = g && use.filter((x) => { const v = x.totals[d.key]; return g.kind === "min" ? v >= g.value : g.kind === "max" ? v <= g.value : Math.abs(v - g.value) <= g.value * 0.1; }).length;
    let status: string | undefined;
    if (g) {
      const r = avg / g.value;
      // Partial data can only show "above"
      if (g.kind === "max") status = r > 1 ? "above limit" : known < MIN_KNOWN ? "not enough data" : "within limit";
      else if (g.kind === "target" && r > 1.1) status = "above target";
      else if (r >= (g.kind === "target" ? 0.9 : 1)) status = "met";
      else status = known < MIN_KNOWN ? "not enough data" : r < 0.7 ? "low" : "slightly low";
      if (d.ul && avg > d.ul) status = "above safe upper level";
    }
    return [{ key: d.key, label: d.label, unit: d.unit, group: d.group, daily_average: round(avg, avg < 10 ? 2 : 1), target: g?.value, target_kind: g?.kind, target_basis: g?.basis, percent_of_target: g && Math.round((avg / g.value) * 100), days_on_target: g && `${met}/${use.length}`, status, data_coverage: round(known, 2) }];
  });
  const cals = ds.map((d) => d.totals.calories ?? 0);
  const quality = sum(ds.map((d) => d.quality));
  const ids = db.all("SELECT DISTINCT i.name, f.grp FROM meal_items i JOIN meals m ON m.id=i.meal_id LEFT JOIN foods f ON f.id=i.food_id WHERE m.date BETWEEN ? AND ?", start, end);
  const groups = [...new Set(ids.map((r) => r.grp).filter(Boolean))];
  const byCat = db.all("SELECT m.category, COUNT(DISTINCT m.id) meals, SUM(json_extract(i.nutrients,'$.calories')) kcal FROM meals m JOIN meal_items i ON i.meal_id=m.id WHERE m.date BETWEEN ? AND ? GROUP BY m.category", start, end);
  const dow = [0, 6]; const we = ds.filter((d) => dow.includes(new Date(d.date).getUTCDay())).map((d) => d.totals.calories ?? 0), wd = ds.filter((d) => !dow.includes(new Date(d.date).getUTCDay())).map((d) => d.totals.calories ?? 0);
  return {
    period: { start, end, days: span, days_logged: ds.length }, nutrients,
    consistency: ds.length > 1 ? { calorie_day_to_day_sd: Math.round(sd(cals)), lowest_day: Math.round(Math.min(...cals)), highest_day: Math.round(Math.max(...cals)), weekday_average: wd.length ? Math.round(mean(wd)) : undefined, weekend_average: we.length ? Math.round(mean(we)) : undefined } : undefined,
    variety: { distinct_foods: ids.length, food_groups: groups, missing_groups: ["fruit", "vegetable", "legume", "nuts", "grain", "protein", "dairy"].filter((g) => !groups.includes(g)) },
    calories_by_meal: byCat.map((r) => ({ category: r.category, meals: r.meals, calories_per_logged_day: Math.round((r.kcal ?? 0) / Math.max(1, ds.length)) })),
    calories_by_data_quality: Object.fromEntries(Object.entries(quality).map(([k, v]) => [k, `${Math.round((v / ds.length) * 100)}%`])),
    notes: ["These are recorded intakes, not blood levels. They cannot show a medical deficiency.", ...(ds.length < span ? [`${span - ds.length} of ${span} days have no food logged and are left out of the averages.`] : [])],
  };
}
export const isLow = (s?: string) => s === "low" || s === "slightly low";

const MEAT = /chicken|beef|mutton|pork|salmon|tuna|fish|prawn|lamb|burger|biryani/i, EGG = /\begg|omelette/i, DAIRY = /paneer|milk|curd|yogurt|cheese|whey|ghee|butter\b(?!.*peanut)|ice cream|pizza|naan|honey|khichdi/i;
export function allowedFood(db: Db, f: Food) {
  const p = db.profile(), d = (p.diet ?? "").toLowerCase(), n = f.name;
  if ((p.allergies ?? []).some((a) => a && (n + " " + f.aliases.join(" ") + " " + f.group).toLowerCase().includes(a.toLowerCase().replace(/s$/, "")))) return false;
  const meatless = /vegetarian|vegan|eggetarian/.test(d);
  if ((meatless && MEAT.test(n))) return false;
  if (/vegan|^vegetarian/.test(d) && EGG.test(n)) return false;
  if (/vegan/.test(d) && !/^Peanut/.test(n) && DAIRY.test(n)) return false;
  return true;
}
export function suggestFoods(db: Db, a: { nutrient: string; direction: "more" | "less"; instead_of?: string; limit?: number }) {
  if (!NUTRIENT.has(a.nutrient)) throw new UserError(`Unknown nutrient "${a.nutrient}". Valid: ${NUTRIENT_KEYS.join(", ")}`);
  let base: Food | undefined;
  if (a.instead_of) { base = searchFoods(db, a.instead_of, 1)[0]?.food; if (!base) throw new UserError(`"${a.instead_of}" is not in the food database.`); }
  const per = a.nutrient === "calories" ? (f: Food) => f.nutrients.calories : (f: Food) => (f.nutrients[a.nutrient] / f.nutrients.calories) * 100;
  const serv = (f: Food) => f.units.serving ?? Object.values(f.units)[0] ?? 100;
  const sign = a.direction === "more" ? -1 : 1;
  const c = foods(db).filter((f) => f.nutrients[a.nutrient] !== undefined && f.nutrients.calories > (a.nutrient === "calories" ? 0 : 5) && allowedFood(db, f) && f.id !== base?.id)
    .filter((f) => !base || (f.group === base.group && (a.direction === "more" ? per(f) > per(base) * 1.1 : per(f) < per(base) * 0.9)))
    .sort((x, y) => sign * (per(x) - per(y))).slice(0, a.limit ?? 8);
  const show = (f: Food) => ({ name: f.name, food_id: f.id, serving_g: serv(f), per_serving: { calories: Math.round((f.nutrients.calories * serv(f)) / 100), protein_g: round((f.nutrients.protein_g ?? 0) * serv(f) / 100), [a.nutrient]: round((f.nutrients[a.nutrient] * serv(f)) / 100, 1) }, data_quality: f.quality });
  return { ranked_by: a.nutrient === "calories" ? "calories per 100 g" : `${a.nutrient} per 100 kcal`, instead_of: base && show(base), suggestions: c.map(show), filters_applied: { diet: db.profile().diet ?? null, allergies: db.profile().allergies ?? [] }, note: "Filters match food names only. Check ingredients yourself for allergies." };
}

// USDA lookup
export async function usdaSearch(db: Db, q: string, limit = 5): Promise<Food[]> {
  const key = process.env.USDA_API_KEY || "DEMO_KEY";
  const res = await fetch("https://api.nal.usda.gov/fdc/v1/foods/search", {
    method: "POST", headers: { "content-type": "application/json", "X-Api-Key": key }, signal: AbortSignal.timeout(12000),
    body: JSON.stringify({ query: q, pageSize: limit, dataType: ["Foundation", "SR Legacy", "Branded"] }),
  });
  if (!res.ok) throw new UserError(res.status === 429 ? "The USDA lookup limit was reached. Set USDA_API_KEY to a free key from fdc.nal.usda.gov, or use estimates." : `USDA lookup failed (HTTP ${res.status}).`);
  const body = (await res.json()) as { foods?: Row[] };
  return (body.foods ?? []).flatMap((x) => {
    const nutrients: Record<string, number> = {};
    for (const d of NUTRIENTS) for (const num of d.usda ?? []) {
      const hit = (x.foodNutrients as Row[]).find((n) => String(n.nutrientNumber) === num && n.value !== undefined);
      if (hit) { nutrients[d.key] = hit.value; break; }
    }
    if (nutrients.calories === undefined) return [];
    const units: Record<string, number> = { serving: /^(g|grm|ml|mlt)$/i.test(x.servingSizeUnit ?? "") ? x.servingSize : 100 };
    const name = x.description + (x.brandOwner ? ` (${x.brandOwner})` : ""), ref = `usda:${x.fdcId}`;
    const state = /\braw\b/i.test(name) ? "raw" : /cooked|boiled|roasted|baked|grilled|fried|steamed/i.test(name) ? "cooked" : "ready";
    db.run("INSERT INTO foods(name,grp,state,units,nutrients,quality,source,source_ref) VALUES(?,?,?,?,?,'verified',?,?) ON CONFLICT(source_ref) DO UPDATE SET nutrients=excluded.nutrients,units=excluded.units",
      name, null, state, JSON.stringify(units), JSON.stringify(nutrients), `USDA FoodData Central ${x.dataType} #${x.fdcId}`, ref);
    return [toFood(db.get("SELECT * FROM foods WHERE source_ref=?", ref)!)];
  });
}
export const lastLogged = (db: Db) => db.get("SELECT MAX(date) d FROM meals")?.d as string | undefined;
