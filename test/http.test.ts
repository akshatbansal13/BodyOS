import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { Server } from "node:http";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { Db } from "../src/db.ts";
import { createServer } from "../src/server.ts";
import { startHttp } from "../src/http.ts";

const port = 18787, base = `http://localhost:${port}`, pass = "a long test passphrase", token = "t".repeat(32), db = new Db(":memory:"); let server: Server;
before(async () => { server = await startHttp(db, () => createServer(db, { html: () => "<!doctype html>", local: false }), { port, host: "127.0.0.1", passphrase: pass, token }); });
after(() => { server.closeAllConnections(); server.close(); });
const redirect = "https://claude.ai/api/mcp/auth_callback", verifier = "v".repeat(50), challenge = createHash("sha256").update(verifier).digest("base64url");
const reg = async (uris: string[]) => fetch(base + "/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris: uris, client_name: "<b>Claude</b>" }) });
const form = (path: string, b: Record<string, string>) => fetch(base + path, { method: "POST", body: new URLSearchParams(b), redirect: "manual" });
const use = async (t: string) => { const c = new Client({ name: "t", version: "1" }); await c.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { authorization: `Bearer ${t}` } } })); const r = await c.callTool({ name: "get_profile", arguments: {} }); await c.close(); return r; };
const signIn = async (o: Record<string, string> = {}) => { const id = ((await (await reg([redirect])).json()) as any).client_id, q = { client_id: id, redirect_uri: redirect, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "s1", resource: base + "/mcp", ...o }; return { id, q }; };

test("no token is refused and points to sign-in", async () => {
  const r = await fetch(base + "/mcp", { method: "POST", body: "{}" }); assert.equal(r.status, 401); const url = /resource_metadata="([^"]+)"/.exec(r.headers.get("www-authenticate")!)![1];
  const m: any = await (await fetch(url)).json(); assert.equal(m.resource, base + "/mcp"); const a: any = await (await fetch(m.authorization_servers[0] + "/.well-known/oauth-authorization-server")).json(); assert.deepEqual(a.code_challenge_methods_supported, ["S256"]);
  for (const t of ["x", token + "x"]) assert.equal((await fetch(base + "/mcp", { method: "POST", body: "{}", headers: { authorization: `Bearer ${t}` } })).status, 401);
});
test("static token works", async () => { assert.ok(!(await use(token)).isError); });
test("full sign-in, single-use code, refresh rotation", async () => {
  const { id, q } = await signIn(), page = await fetch(`${base}/authorize?${new URLSearchParams(q)}`), html = await page.text(); assert.equal(page.status, 200); assert.match(html, /claude\.ai/); assert.doesNotMatch(html, /<b>Claude<\/b>/);
  assert.equal((await form("/authorize", { ...q, passphrase: "wrong" })).status, 401);
  const ok = await form("/authorize", { ...q, passphrase: pass }); assert.equal(ok.status, 302); const loc = new URL(ok.headers.get("location")!); assert.equal(loc.origin + loc.pathname, redirect); assert.equal(loc.searchParams.get("state"), "s1");
  const ex = { grant_type: "authorization_code", code: loc.searchParams.get("code")!, client_id: id, redirect_uri: redirect, code_verifier: verifier }, t: any = await (await form("/token", ex)).json(); assert.ok(!(await use(t.access_token)).isError); assert.equal((await form("/token", ex)).status, 400);
  const rf = { grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: id }, t2: any = await (await form("/token", rf)).json(); assert.ok(!(await use(t2.access_token)).isError); assert.equal(((await (await form("/token", rf)).json()) as any).error, "invalid_grant");
  assert.equal((await fetch(base + "/mcp", { method: "POST", body: "{}", headers: { authorization: `Bearer ${t2.refresh_token}` } })).status, 401); assert.ok(!JSON.stringify(db.all("SELECT * FROM oauth_tokens")).includes(t2.access_token));
});
test("wrong verifier, foreign redirect, plain PKCE and bad hosts are refused", async () => {
  const { id, q } = await signIn(), code = new URL((await form("/authorize", { ...q, passphrase: pass })).headers.get("location")!).searchParams.get("code")!; assert.equal((await form("/token", { grant_type: "authorization_code", code, client_id: id, redirect_uri: redirect, code_verifier: "w".repeat(50) })).status, 400);
  assert.equal((await form("/authorize", { ...q, redirect_uri: "https://evil.example/cb", passphrase: pass })).status, 400); assert.match((await form("/authorize", { ...q, code_challenge_method: "plain", passphrase: pass })).headers.get("location")!, /error=invalid_request/);
  for (const u of ["http://evil.example/cb", "javascript:alert(1)"]) assert.equal((await reg([u])).status, 400); assert.equal((await fetch(base + "/mcp", { method: "POST", headers: { authorization: `Bearer ${token}`, origin: "https://evil.example" }, body: "{}" })).status, 403);
});
test("guessing is locked out after eight tries", async () => { const { q } = await signIn(); let last = 0; for (let i = 0; i < 9; i++) last = (await form("/authorize", { ...q, passphrase: "nope" })).status; assert.equal(last, 429); assert.equal((await form("/authorize", { ...q, passphrase: pass })).status, 429); });
test("weak configuration will not start", () => { const f = () => createServer(db, { html: () => "", local: false }); for (const o of [{}, { passphrase: "short" }, { token: "short" }, { passphrase: pass, publicUrl: "http://example.com" }]) assert.throws(() => startHttp(db, f, { port: 1, host: "127.0.0.1", ...o })); });
