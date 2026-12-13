import { build } from "esbuild";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { zipSync } from "fflate";
const browser = await build({
  entryPoints: ["src/browser.ts"],
  bundle: true,
  platform: "browser",
  write: false,
  target: "es2020",
});
const result = await build({
  define: { SCOUT_BROWSER: JSON.stringify(browser.outputFiles[0].text) },
  external: ["playwright-core"],
  metafile: true,
  entryPoints: ["src/main.ts"],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "cjs",
  outfile: "dist/server.cjs",
  legalComments: "inline",
});
const dependencies = new Set(
  Object.keys(result.metafile.inputs)
    .map((name) => name.match(/^node_modules\/(?:@[^/]+\/)?[^/]+/u)?.[0])
    .filter(Boolean),
);
const notices = [...dependencies]
  .sort()
  .map((dir) => {
    const file = readdirSync(dir).find((f) => /^licen[cs]e(\..*)?$/i.test(f));
    if (!file) throw Error("Check license: " + dir);
    return dir + "\n" + readFileSync(dir + "/" + file, "utf8");
  })
  .join("\n\n");
const archive = {
  "THIRD_PARTY_NOTICES.txt": Buffer.from(notices),
  "manifest.json": readFileSync("manifest.json"),
  "server.cjs": readFileSync("dist/server.cjs"),
};
const runtime = "node_modules/playwright-core/";
for (const file of [
  "LICENSE",
  "NOTICE",
  "ThirdPartyNotices.txt",
  "package.json",
  "browsers.json",
  "index.js",
  "lib/coreBundle.js",
  "lib/bootstrap.js",
  "lib/utilsBundle.js",
  "lib/utilsBundle.js.LICENSE",
  "lib/serverRegistry.js",
  "lib/serverRegistry.js.LICENSE",
]) {
  archive[runtime + file] = readFileSync(runtime + file);
}
writeFileSync("marketplace-scout.mcpb", zipSync(archive));
