import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { DATA_DIR, Db } from "./db.ts";
import { createServer } from "./server.ts";
import { startHttp } from "./http.ts";
import { mapData, standalone } from "./map.ts";
import { exportAll } from "./records.ts";

const here = dirname(fileURLToPath(import.meta.url));
let cache: string | undefined;
const html = () => (cache ??= readFileSync(join(here, "body-map.html"), "utf8"));
const cmd = process.argv[2] ?? "stdio";

try {
  if (cmd === "stdio") { const db = new Db(); serveStdio(() => createServer(db, { html, local: true }), { onerror: (e) => console.error("[bodyos]", e.message) }); }
  else if (cmd === "http") { const db = new Db(), e = process.env; await startHttp(db, () => createServer(db, { html, local: false }), { port: +(e.PORT ?? 8787), host: e.HOST ?? "127.0.0.1", publicUrl: e.BODYOS_PUBLIC_URL, passphrase: e.BODYOS_PASSPHRASE, token: e.BODYOS_TOKEN }); }
  else if (cmd === "map") { const f = join(DATA_DIR, "body-map.html"); writeFileSync(f, standalone(html(), mapData(new Db()))); console.log(f); }
  else if (cmd === "export") console.log(JSON.stringify(exportAll(new Db()), null, 2));
  else { console.error("Usage: bodyos [stdio | http | map | export]"); process.exitCode = 2; }
} catch (e) { console.error(`BodyOS could not start: ${(e as Error).message}`); process.exitCode = 1; }
