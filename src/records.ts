import { type Db, type Row, UserError, round } from "./db.ts";
import { METRICS, trash } from "./body.ts";

// Record types and editable fields
export const RECORDS: Record<string, { tbl: string; dated: boolean; edit: string[] }> = {
  meal: { tbl: "meals", dated: true, edit: ["date", "time", "category", "notes"] },
  meal_item: { tbl: "meal_items", dated: false, edit: ["grams", "preparation"] },
  saved_meal: { tbl: "saved_meals", dated: false, edit: ["name"] },
  food: { tbl: "foods", dated: false, edit: ["name"] },
  workout: { tbl: "workouts", dated: true, edit: ["date", "time", "name", "type", "duration_min", "rpe", "notes"] },
  set: { tbl: "sets", dated: false, edit: ["reps", "weight_kg", "duration_s", "rest_s", "rpe", "rir", "side", "warmup", "notes"] },
  metric: { tbl: "metrics", dated: true, edit: ["date", "time", "value", "side", "label", "method", "source", "notes"] },
  observation: { tbl: "observations", dated: true, edit: ["date", "area", "side", "severity", "value", "unit", "notes"] },
  photo: { tbl: "photos", dated: true, edit: ["date", "view", "notes"] },
  goal: { tbl: "goals", dated: false, edit: ["deadline", "notes"] },
};
export const RECORD_TYPES = Object.keys(RECORDS) as [string, ...string[]];
const JSON_COLUMNS = new Set(["aliases", "units", "nutrients", "prim", "sec", "items", "data"]);
const clean = (r: Row) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null).map(([k, v]) => [k, typeof v === "string" && JSON_COLUMNS.has(k) ? JSON.parse(v) : v]));

export function listRecords(db: Db, type: string, a: { start?: string; end?: string; metric?: string; limit?: number }) {
  const r = RECORDS[type], lim = a.limit ?? 50, s = a.start ?? "0000", e = a.end ?? "9999";
  if (type === "meal") return db.all("SELECT * FROM meals WHERE date BETWEEN ? AND ? ORDER BY date DESC, time DESC LIMIT ?", s, e, lim).map((m) => ({ ...clean(m), items: db.all("SELECT * FROM meal_items WHERE meal_id=?", m.id).map((i) => { const n = JSON.parse(i.nutrients); return { item_id: i.id, name: i.name, grams: i.grams, preparation: i.preparation ?? undefined, calories: round(n.calories ?? 0, 0), protein_g: round(n.protein_g ?? 0), data_quality: i.quality }; }) }));
  if (type === "workout") return db.all("SELECT * FROM workouts WHERE date BETWEEN ? AND ? ORDER BY date DESC, id DESC LIMIT ?", s, e, lim).map((w) => ({ ...clean(w), sets: db.all("SELECT s.id set_id, e.name exercise, s.reps, s.weight_kg, s.duration_s, s.distance_km, s.rest_s, s.rpe, s.rir, s.side, s.warmup, s.notes FROM sets s JOIN exercises e ON e.id=s.exercise_id WHERE workout_id=? ORDER BY idx", w.id).map(clean) }));
  if (type === "food") return db.all("SELECT * FROM foods WHERE quality!='estimated' OR source!='BodyOS typical values' ORDER BY id DESC LIMIT ?", lim).map(clean);
  if (type === "metric") return db.all(`SELECT * FROM metrics WHERE date BETWEEN ? AND ? ${a.metric ? "AND metric=?" : ""} ORDER BY date DESC, id DESC LIMIT ?`, s, e, ...(a.metric ? [a.metric] : []), lim).map(clean);
  return db.all(`SELECT * FROM ${r.tbl} ${r.dated ? "WHERE date BETWEEN ? AND ?" : ""} ORDER BY ${r.dated ? "date DESC," : ""} id DESC LIMIT ?`, ...(r.dated ? [s, e] : []), lim).map(clean);
}
const fetchRow = (db: Db, type: string, id: number) => { const row = db.get(`SELECT * FROM ${RECORDS[type].tbl} WHERE id=?`, id); if (!row) throw new UserError(`No ${type} with id ${id}.`); return row; };

export function updateRecord(db: Db, type: string, id: number, changes: Row) {
  const r = RECORDS[type], row = fetchRow(db, type, id), bad = Object.keys(changes).filter((k) => !r.edit.includes(k));
  if (bad.length || !Object.keys(changes).length) throw new UserError(`${bad.length ? `Cannot change ${bad.join(", ")} on a ${type}. ` : ""}Editable fields: ${r.edit.join(", ")}.`);
  for (const [k, v] of Object.entries(changes)) {
    if (k === "date" && !/^\d{4}-\d\d-\d\d$/.test(String(v))) throw new UserError("date must be YYYY-MM-DD.");
    if (["grams", "reps", "weight_kg", "duration_s", "duration_min", "rest_s", "rpe", "rir", "value", "severity"].includes(k) && v !== null && !(typeof v === "number" && v >= 0)) throw new UserError(`${k} must be a number of 0 or more.`);
    if (k === "side" && v !== null && v !== "left" && v !== "right") throw new UserError("side must be left or right.");
  }
  if (type === "metric" && changes.value !== undefined) { const d = METRICS[row.metric]; if (changes.value < d.min || changes.value > d.max) throw new UserError(`${d.label} must be between ${d.min} and ${d.max} ${d.unit}.`); }
  const set: Row = { ...changes };
  if (type === "meal_item" && changes.grams !== undefined) {
    if (!row.grams || !changes.grams) throw new UserError("This item has no recorded weight to scale from. Delete it and log it again.");
    const k = changes.grams / row.grams; set.nutrients = JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(row.nutrients)).map(([n, v]) => [n, round((v as number) * k, 3)]))); set.quantity = changes.grams; set.unit = "g";
  }
  return db.tx(() => {
    const undo = trash(db, r.tbl, [row]);
    db.run(`UPDATE ${r.tbl} SET ${Object.keys(set).map((k) => `${k}=?`).join(",")} WHERE id=?`, ...Object.values(set).map((v) => (typeof v === "boolean" ? +v : v)), id);
    return { updated: type, id, before: Object.fromEntries(Object.keys(changes).map((k) => [k, row[k]])), after: changes, undo_id: undo };
  });
}
export function deleteRecord(db: Db, type: string, id: number, confirm: boolean) {
  const r = RECORDS[type], row = fetchRow(db, type, id);
  if (type === "food" && row.source_ref?.startsWith("seed:")) throw new UserError("Built-in foods cannot be deleted.");
  const kids: [string, Row[]][] = type === "meal" ? [["meal_items", db.all("SELECT * FROM meal_items WHERE meal_id=?", id)]] : type === "workout" ? [["sets", db.all("SELECT * FROM sets WHERE workout_id=?", id)]] : [];
  const what = { type, record: clean(row), also_removes: kids.map(([t, x]) => `${x.length} ${t}`) };
  if (!confirm) return { deleted: false, needs_confirmation: true, would_delete: what, next: "Show this to the user. Call again with confirm: true only after they agree." };
  return db.tx(() => { const undo = trash(db, r.tbl, [row], kids); db.run(`DELETE FROM ${r.tbl} WHERE id=?`, id); return { deleted: true, ...what, undo_id: undo }; });
}
export function restoreRecord(db: Db, undoId: number) {
  const t = db.get("SELECT * FROM trash WHERE id=?", undoId); if (!t) throw new UserError(`Nothing to restore with undo_id ${undoId}.`);
  return db.tx(() => {
    const rs = JSON.parse(t.rows) as { t: string; r: Row }[];
    for (const { t: tbl, r } of rs) { const k = Object.keys(r); db.run(`INSERT INTO ${tbl}(${k.join(",")}) VALUES(${k.map(() => "?").join(",")}) ON CONFLICT(id) DO UPDATE SET ${k.map((c) => `${c}=excluded.${c}`).join(",")}`, ...Object.values(r)); }
    db.run("DELETE FROM trash WHERE id=?", undoId);
    return { restored: rs.length, type: t.tbl };
  });
}
export function exportAll(db: Db) {
  return Object.fromEntries(["profile", "goals", "meals", "meal_items", "saved_meals", "workouts", "sets", "metrics", "observations", "photos"].map((t) => [t, t === "profile" ? db.profile() : db.all(`SELECT * FROM ${t}`).map(clean)]).concat([["custom_foods", db.all("SELECT * FROM foods WHERE source_ref IS NULL OR source_ref NOT LIKE 'seed:%'").map(clean)], ["exercises", db.all("SELECT * FROM exercises").map(clean)]]));
}
