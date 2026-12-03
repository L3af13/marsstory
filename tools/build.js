// Build: node tools/build.js
// 1. regenerate data/ from canon/  2. bundle src/main.js (esbuild) into one inline script
// 3. inline src/styles.css  4. write dist/index.html and copy data/ to dist/data/
// 5. copy canon/source/mars.jpg to dist/ and write the public atlas to dist/data/atlas.json
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import * as esbuild from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const P = (...a) => path.join(ROOT, ...a);

execFileSync(process.execPath, [P("tools/gen-data.js")], { stdio: "inherit" });

const result = await esbuild.build({
  entryPoints: [P("src/main.js")], bundle: true, format: "iife", target: ["es2022"], minify: true,
  write: false, legalComments: "none", charset: "utf8",
});
let js = result.outputFiles[0].text;
// Never let the inline script close itself early.
js = js.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
const css = fs.readFileSync(P("src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s*\n\s*/g, "\n").replace(/<\/style/gi, "");
const tpl = fs.readFileSync(P("src/index.html"), "utf8");
const html = tpl.replace("/*STYLES*/", () => css).replace("/*SCRIPT*/", () => js);

fs.rmSync(P("dist"), { recursive: true, force: true });
fs.mkdirSync(P("dist/data"), { recursive: true });
fs.writeFileSync(P("dist/index.html"), html);
for (const f of fs.readdirSync(P("data"))) if (f.endsWith(".json")) fs.copyFileSync(P("data", f), P("dist/data", f));
// Phase 3 maps: the Mars image and the public atlas. Settlement/outpost stats that places.json keeps
// hidden (colony stats the player must not see) are stripped here, so they never reach the page.
fs.copyFileSync(P("canon/source/mars.jpg"), P("dist/mars.jpg"));
{
  const atlas = JSON.parse(fs.readFileSync(P("canon/source/atlas.json"), "utf8"));
  const hiddenKeys = new Set(JSON.parse(fs.readFileSync(P("data/places.json"), "utf8")).flatMap((p) => Object.keys(p.hidden || {})));
  for (const s of [...atlas.settlements, ...atlas.outposts]) if (s.st) for (const k of Object.keys(s.st)) if (hiddenKeys.has(k)) delete s.st[k];
  fs.writeFileSync(P("dist/data/atlas.json"), JSON.stringify(atlas));
}
console.log(`build: dist/index.html ${(html.length / 1024).toFixed(1)} KB (js ${(js.length / 1024).toFixed(1)} KB, css ${(css.length / 1024).toFixed(1)} KB)`);
