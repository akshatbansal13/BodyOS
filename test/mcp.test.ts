import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

// Tests the built server
const home = mkdtempSync(join(tmpdir(), "bodyos-")), client = new Client({ name: "test", version: "1" });
before(() => client.connect(new StdioClientTransport({ command: process.execPath, args: ["dist/bodyos.js"], env: { ...process.env, BODYOS_HOME: home } as Record<string, string>, stderr: "inherit" })));
after(async () => { await client.close(); rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
const call = async (name: string, args: Record<string, unknown> = {}) => { const r: any = await client.callTool({ name, arguments: args }); const t = r.content[0].text; let json; try { json = JSON.parse(t); } catch { json = t; } return { r, json, err: !!r.isError }; };

test("tools, resources and prompts are listed, and tool schemas are objects", async () => {
  const { tools } = await client.listTools(); assert.ok(tools.length >= 25); for (const t of tools) { assert.equal(t.inputSchema.type, "object"); assert.ok(t.description && t.annotations); }
  assert.equal((tools.find((t) => t.name === "show_body_map")!._meta as any).ui.resourceUri, "ui://bodyos/body-map.html");
  assert.ok((await client.listResources()).resources.length >= 8); assert.equal((await client.listPrompts()).prompts.length, 6); assert.match(client.getInstructions()!, /source of truth/);
});
test("a day of conversation: profile, goal, meals, workout, body, sleep, report", async () => {
  assert.ok((await call("get_profile")).json.missing.includes("sex"));
  await call("update_profile", { sex: "male", birth_year: 1996, height_cm: 178, timezone: "Asia/Kolkata", activity_level: "moderate" });
  assert.equal((await call("set_goal", { metric: "protein_g", target: 140 })).json.saved, true);
  assert.equal((await call("set_goal", { metric: "protein_g", target: 150 })).json.needs_confirmation, true);
  assert.equal((await call("set_goal", { metric: "protein_g", target: 150, confirm: true })).json.replaced.target, 140);
  assert.ok((await call("set_goal", { metric: "weight_kg", target: 50 })).err); assert.ok((await call("set_goal", { metric: "calories", target: 600 })).err);
  const m = await call("log_meal", { items: [{ food: "roti", quantity: 2, unit: "piece" }, { food: "dal", quantity: 1, unit: "katori" }] }); assert.ok(!m.err, JSON.stringify(m.json)); assert.ok(m.json.day_so_far.calories > 300);
  const w = await call("log_workout", { name: "Push", exercises: [{ exercise: "bench press", sets: [{ count: 3, reps: 8, weight: 60 }] }] }); assert.equal(w.json.sets_logged, 3); assert.equal(w.json.muscle_sets.chest, 3);
  assert.equal((await call("log_body", { weight: 176, weight_unit: "lb", measurements: [{ part: "arm", value: 14, side: "left" }], length_unit: "in" })).json.logged[1].value, 35.56);
  const l = await call("log_lifestyle", { bedtime: "23:15", wake_time: "06:45", water_ml: 500, habits: [{ name: "Stretching" }], soreness: [{ muscle: "chest", level: 4 }] }); assert.equal(l.json.logged[0].value, 7.5);
  await call("log_observation", { kind: "mobility", area: "ankle", side: "left", notes: "stiff in squats" });
  const d = (await call("health_report", { period: "day" })).json; assert.equal(d.lifestyle.sleep_h, 7.5); assert.equal(d.training.exercises[0], "Barbell bench press"); assert.ok(d.nutrition.protein.amount > 10);
  for (const [t, a] of [["health_report", { period: "week" }], ["health_report", { period: "month" }], ["get_nutrition", { days: 7, by_day: true }], ["analyze_training", {}], ["exercise_progress", { exercise: "bench" }], ["suggest_training", {}], ["body_progress", {}], ["get_lifestyle", {}], ["muscle_detail", { muscle: "chest" }], ["analyze_health", { question: "weight_not_changing" }], ["search_exercises", { muscle: "calves" }], ["suggest_foods", { nutrient: "iron_mg", direction: "more" }], ["view_progress_photos", { view: "front" }], ["list_records", { type: "metric" }]] as const) { const x = await call(t, a); assert.ok(!x.err, `${t}: ${JSON.stringify(x.json)}`); }
});
test("body map returns text, data and the view", async () => {
  const { r } = await call("show_body_map", { days: 7, muscle: "chest" }); assert.match(r.content[0].text, /not muscle growth/); assert.equal(r.structuredContent.focus, "chest"); assert.equal(r.structuredContent.muscles.length, 20); assert.ok(JSON.stringify(r.structuredContent).length < 30000);
  const c: any = (await client.readResource({ uri: "ui://bodyos/body-map.html" })).contents[0]; assert.equal(c.mimeType, "text/html;profile=mcp-app"); assert.doesNotMatch(c.text, /BODYOS_SCRIPT|<script[^>]+src=/);
});
test("bad input gives a clear error and saves nothing", async () => {
  for (const [t, a] of [["log_meal", { items: [{ food: "zzz" }] }], ["log_meal", { items: [{ food: "egg" }], date: "2026-02-31" }], ["log_body", { weight: 80, date: "2099-01-01" }], ["log_body", {}], ["update_profile", { timezone: "Mars/Base" }], ["log_workout", { exercises: [{ exercise: "bench", sets: [{ weight: 50 }] }] }], ["log_progress_photo", { view: "front", file: "../bodyos.db" }], ["exercise_progress", { exercise: "moonwalk" }]] as const) { let err; try { err = (await call(t, a)).err; } catch { err = true; } assert.ok(err, t); }
});
test("delete previews first, then can be undone; export has everything", async () => {
  const id = (await call("list_records", { type: "workout" })).json[0].id; assert.equal((await call("delete_record", { type: "workout", id })).json.needs_confirmation, true);
  const d = (await call("delete_record", { type: "workout", id, confirm: true })).json; assert.equal((await call("list_records", { type: "workout" })).json.length, 0); await call("restore_record", { undo_id: d.undo_id }); assert.equal((await call("list_records", { type: "workout" })).json[0].sets.length, 3);
  const e = JSON.parse(((await client.readResource({ uri: "bodyos://export" })).contents[0] as any).text); assert.ok(e.meals.length && e.sets.length && e.metrics.length);
  assert.match(((await client.getPrompt({ name: "ask_my_data", arguments: { question: "Why?" } })).messages[0].content as any).text, /Why\?/);
});
