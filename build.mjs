import { build } from "esbuild";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { zipSync } from "fflate";
const result = await build({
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
writeFileSync("marketplace-scout.mcpb", zipSync(archive));
