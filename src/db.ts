import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { SEED_FOODS } from "./data/foods.ts";
import { SEED_EXERCISES } from "./data/exercises.ts";

export const DATA_DIR = process.env.BODYOS_HOME || join(homedir(), ".bodyos");
export type Row = Record<string, any>;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS profile(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS goals(id INTEGER PRIMARY KEY, metric TEXT NOT NULL, kind TEXT NOT NULL, target REAL NOT NULL,
  start_value REAL, deadline TEXT, notes TEXT, created TEXT NOT NULL, ended TEXT);
CREATE TABLE IF NOT EXISTS foods(id INTEGER PRIMARY KEY, name TEXT NOT NULL, aliases TEXT NOT NULL DEFAULT '[]', grp TEXT, state TEXT,
  units TEXT NOT NULL DEFAULT '{}', nutrients TEXT NOT NULL, quality TEXT NOT NULL, source TEXT NOT NULL, source_ref TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS meals(id INTEGER PRIMARY KEY, date TEXT NOT NULL, time TEXT, category TEXT NOT NULL, notes TEXT);
CREATE TABLE IF NOT EXISTS meal_items(id INTEGER PRIMARY KEY, meal_id INTEGER NOT NULL REFERENCES meals(id) ON DELETE CASCADE,
  food_id INTEGER, name TEXT NOT NULL, quantity REAL, unit TEXT, grams REAL, state TEXT, preparation TEXT, nutrients TEXT NOT NULL, quality TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS saved_meals(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, items TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS exercises(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, aliases TEXT NOT NULL DEFAULT '[]',
  prim TEXT NOT NULL, sec TEXT NOT NULL, equipment TEXT, pattern TEXT, category TEXT, unilateral INTEGER NOT NULL DEFAULT 0, custom INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS workouts(id INTEGER PRIMARY KEY, date TEXT NOT NULL, time TEXT, name TEXT, type TEXT, duration_min REAL, rpe REAL, notes TEXT);
CREATE TABLE IF NOT EXISTS sets(id INTEGER PRIMARY KEY, workout_id INTEGER NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  exercise_id INTEGER NOT NULL REFERENCES exercises(id), idx INTEGER NOT NULL, reps REAL, weight_kg REAL, duration_s REAL, distance_km REAL,
  rest_s REAL, rpe REAL, rir REAL, side TEXT, warmup INTEGER NOT NULL DEFAULT 0, notes TEXT);
CREATE TABLE IF NOT EXISTS metrics(id INTEGER PRIMARY KEY, date TEXT NOT NULL, time TEXT, metric TEXT NOT NULL, side TEXT, label TEXT,
  value REAL NOT NULL, unit TEXT, method TEXT NOT NULL, source TEXT, notes TEXT, data TEXT);
CREATE TABLE IF NOT EXISTS observations(id INTEGER PRIMARY KEY, date TEXT NOT NULL, kind TEXT NOT NULL, area TEXT NOT NULL, side TEXT,
  severity REAL, value REAL, unit TEXT, notes TEXT);
CREATE TABLE IF NOT EXISTS photos(id INTEGER PRIMARY KEY, date TEXT NOT NULL, view TEXT NOT NULL, file TEXT, notes TEXT);
CREATE TABLE IF NOT EXISTS trash(id INTEGER PRIMARY KEY, tbl TEXT NOT NULL, rows TEXT NOT NULL, deleted_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS i_meals ON meals(date); CREATE INDEX IF NOT EXISTS i_items ON meal_items(meal_id);
CREATE INDEX IF NOT EXISTS i_workouts ON workouts(date); CREATE INDEX IF NOT EXISTS i_sets ON sets(workout_id);
CREATE INDEX IF NOT EXISTS i_metrics ON metrics(metric, date);
`;

export class Db {
  raw: DatabaseSync;
  constructor(file?: string) {
    if (!file) { mkdirSync(DATA_DIR, { recursive: true }); file = join(DATA_DIR, "bodyos.db"); }
    this.raw = new DatabaseSync(file);
    this.raw.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;");
    this.raw.exec(SCHEMA);
    this.seed();
  }
  all(sql: string, ...p: unknown[]): Row[] { return this.raw.prepare(sql).all(...(p as SQLInputValue[])) as Row[]; }
  get(sql: string, ...p: unknown[]): Row | undefined { return this.raw.prepare(sql).get(...(p as SQLInputValue[])) as Row | undefined; }
  run(sql: string, ...p: unknown[]) { return this.raw.prepare(sql).run(...(p as SQLInputValue[])); }
  insert(table: string, row: Row): number {
    const e = Object.entries(row).filter(([, v]) => v !== undefined);
    const r = this.run(`INSERT INTO ${table}(${e.map(([k]) => k).join(",")}) VALUES(${e.map(() => "?").join(",")})`,
      ...e.map(([, v]) => (typeof v === "boolean" ? +v : v !== null && typeof v === "object" ? JSON.stringify(v) : v)));
    return Number(r.lastInsertRowid);
  }
  tx<T>(fn: () => T): T {
    this.raw.exec("BEGIN IMMEDIATE");
    try { const r = fn(); this.raw.exec("COMMIT"); return r; } catch (e) { this.raw.exec("ROLLBACK"); throw e; }
  }
  private seed() {
    this.tx(() => {
      const f = this.raw.prepare("INSERT OR IGNORE INTO foods(name,aliases,grp,state,units,nutrients,quality,source,source_ref) VALUES(?,?,?,?,?,?,'estimated','BodyOS typical values',?)");
      for (const x of SEED_FOODS) f.run(x.name, JSON.stringify(x.aliases), x.group, x.state, JSON.stringify(x.units), JSON.stringify(x.nutrients), `seed:${x.name}`);
      const e = this.raw.prepare("INSERT OR IGNORE INTO exercises(name,aliases,prim,sec,equipment,pattern,category,unilateral) VALUES(?,?,?,?,?,?,?,?)");
      for (const x of SEED_EXERCISES) e.run(x.name, JSON.stringify(x.aliases), JSON.stringify(x.primary), JSON.stringify(x.secondary), x.equipment, x.pattern, x.category, +x.unilateral);
    });
  }
  // Profile
  profile(): Profile {
    return Object.fromEntries(this.all("SELECT key,value FROM profile").map((r) => [r.key, JSON.parse(r.value)])) as Profile;
  }
  setProfile(p: Row) {
    for (const [k, v] of Object.entries(p)) if (v !== undefined)
      this.run("INSERT INTO profile VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", k, JSON.stringify(v));
  }
  now() {
    const tz = this.profile().timezone;
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date()).reduce<Row>((a, p) => ((a[p.type] = p.value), a), {});
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
  }
  goals(): Goal[] { return this.all("SELECT * FROM goals WHERE ended IS NULL ORDER BY id") as Goal[]; }
  goal(metric: string) { return this.goals().find((g) => g.metric === metric); }
}
export interface Goal { id: number; metric: string; kind: "min" | "max" | "target"; target: number; start_value: number | null; deadline: string | null; notes: string | null; created: string }
export interface Profile {
  name?: string; sex?: "male" | "female"; birth_year?: number; height_cm?: number; timezone?: string;
  activity_level?: "sedentary" | "light" | "moderate" | "active" | "very_active";
  primary_goal?: string; experience?: string; diet?: string; allergies?: string[]; equipment?: string[]; limitations?: string[];
}

// Helpers
export const DAY = 86400000;
export const toMs = (d: string) => Date.parse(d + "T00:00:00Z");
export const addDays = (d: string, n: number) => new Date(toMs(d) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY);
export const round = (v: number, d = 1) => { const k = 10 ** d; return Math.round((v + Number.EPSILON) * k) / k; };
export const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
export const sd = (a: number[]) => { const m = mean(a); return a.length > 1 ? Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)) : 0; };

// Line fit, x in days
export function regress(pts: [number, number][]) {
  const n = pts.length; if (n < 2) return undefined;
  const mx = mean(pts.map((p) => p[0])), my = mean(pts.map((p) => p[1]));
  const sxx = pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0); if (!sxx) return undefined;
  const slope = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / sxx;
  const at = (x: number) => my + slope * (x - mx);
  const se = n > 2 ? Math.sqrt(pts.reduce((s, p) => s + (p[1] - at(p[0])) ** 2, 0) / (n - 2) / sxx) : Infinity;
  return { slope, se, at, n };
}
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9%+ ]+/g, " ").replace(/\s+/g, " ").trim();
const stem = (s: string) => s.replace(/(?<=[a-z]{3})(es|s)$/, "");
// 1 = exact, under 0.75 = guess
export function matchScore(q: string, name: string, aliases: string[]): number {
  const a = norm(q); let best = 0;
  for (const c of [name, ...aliases]) {
    const b = norm(c); if (!b) continue;
    if (a === b) return 1;
    const qa = a.split(" ").map(stem), cb = b.split(" ").map(stem);
    if (qa.join(" ") === cb.join(" ")) { best = Math.max(best, 0.98); continue; }
    // "oats" finds "Oats, dry"
    if (c.includes(",") && norm(c.split(",")[0]).split(" ").map(stem).join(" ") === qa.join(" ")) { best = Math.max(best, 0.9); continue; }
    const hit = qa.filter((t) => cb.includes(t)).length;
    if (hit) best = Math.max(best, (2 * hit) / (qa.length + cb.length) * 0.95);
    else if (b.startsWith(a) && a.length > 2) best = Math.max(best, 0.5);
  }
  return best;
}
export class UserError extends Error {}
