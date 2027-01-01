import { execSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";

// Bundle
mkdirSync("dist", { recursive: true });
const [ui] = await Promise.all([
  build({ entryPoints: ["src/ui/main.ts"], bundle: true, minify: true, format: "esm", target: "es2022", write: false }),
  build({
    entryPoints: ["src/index.ts"], bundle: true, platform: "node", format: "esm", target: "node22", outfile: "dist/bodyos.js", legalComments: "eof",
    banner: { js: '#!/usr/bin/env node\nimport{createRequire as __cr}from"node:module";const require=__cr(import.meta.url);' },
  }),
]);
const js = ui.outputFiles[0].text.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
writeFileSync("dist/body-map.html", readFileSync("src/ui/body-map.html", "utf8").replace("/*BODYOS_SCRIPT*/", () => js));
console.log("Built dist/bodyos.js and dist/body-map.html");

// Claude Desktop extension
if (process.argv.includes("--pack")) {
  const { name, version, license } = JSON.parse(readFileSync("package.json", "utf8")), dir = mkdtempSync(join(tmpdir(), "bodyos-pack-"));
  for (const f of ["bodyos.js", "body-map.html"]) cpSync(`dist/${f}`, join(dir, "server", f));
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name, version, type: "module" }));
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({
    manifest_version: "0.3", name: "bodyos", display_name: "BodyOS", version, license,
    description: "Track and analyse your food, training, body, sleep and habits, with an interactive body map.",
    long_description: "Your records stay in one file on this computer, in the .bodyos folder in your home folder. BodyOS is not a medical device and does not diagnose.",
    author: { name: "BodyOS contributors" }, keywords: ["health", "fitness", "nutrition", "workout"],
    server: { type: "node", entry_point: "server/bodyos.js", mcp_config: { command: "node", args: ["${__dirname}/server/bodyos.js"], env: {} } },
    tools_generated: true, prompts_generated: true,
    compatibility: { platforms: ["win32", "darwin", "linux"], runtimes: { node: ">=22.13.0" } },
  }, null, 2));
  execSync(`npx --yes @anthropic-ai/mcpb@2.1.2 pack "${dir}" dist/bodyos.mcpb`, { stdio: "inherit" });
  rmSync(dir, { recursive: true, force: true });
}
