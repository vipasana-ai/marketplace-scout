import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { parseSearch } from "../src/provider.js";
import { stats } from "../src/catalog.js";

test("provider format errors cannot become empty results", () => {
  assert.throws(() => parseSearch('Found 1 listings for "sample":'));
  assert.deepEqual(
    parseSearch('No listings found for "sample" within 5km.'),
    [],
  );
  assert.equal(
    parseSearch(
      'Found 1 listings for "sample":\n\n1. **Example\nmodel** — $10.000\n   📍 Town | 👤 Example\n   🔗 https://www.facebook.com/marketplace/item/123/',
    )[0].id,
    "123",
  );
});
test("exclude placeholder prices and duplicate IDs", () => {
  const row = { id: "1", title: "example", location: "town", price_clp: 3000 };
  assert.equal(
    stats([
      row,
      row,
      { ...row, id: "2", price_clp: 1 },
      { ...row, id: "3", price_clp: 5000 },
    ]).median,
    4000,
  );
});
test("isolated packaged server", async (t) => {
  const home = mkdtempSync(join(tmpdir(), "scout-"));
  const archive = unzipSync(readFileSync("marketplace-scout.mcpb"));
  assert.deepEqual(Object.keys(archive).sort(), [
    "THIRD_PARTY_NOTICES.txt",
    "manifest.json",
    "server.cjs",
  ]);
  const entry = join(home, "server.cjs");
  writeFileSync(entry, archive["server.cjs"]);
  const client = new Client({ name: "test", version: "1" });
  t.after(async () => {
    await client.close();
    rmSync(home, { recursive: true, force: true });
  });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [entry],
      env: { HOME: home, USERPROFILE: home, SCOUT_PROVIDER: "" },
    }),
  );
  assert.equal((await client.listTools()).tools.length, 9);
  async function call(name: string, args: Record<string, unknown>) {
    const r = await client.callTool({ name, arguments: args });
    const body = (r.content as { text: string }[])[0].text;
    if (r.isError) throw Error(body);
    return JSON.parse(body);
  }
  await assert.rejects(
    call("search_listings", { query: "example", latitude: 0, longitude: 0 }),
    /provider_required/,
  );
  await assert.rejects(call("get_price_history", { id: "../bad" }));
  const item = { id: "123", title: "Test", location: "Town", price_clp: 4000 };
  await call("import_listings", { items: [item] });
  await call("set_favorite", { id: item.id, favorite: true });
  for (const price_clp of [4000, 3000])
    await call("import_listings", { items: [{ ...item, price_clp }] });
  assert.equal((await call("get_price_history", { id: item.id })).length, 2);
  assert.equal(
    (await call("list_listings", { favorites_only: true })).total,
    1,
  );
  assert.equal(
    (await call("get_price_stats", { ids: [item.id] })).median,
    3000,
  );
  await assert.rejects(
    call("compare_listings", { ids: ["321"] }),
    /listing_not_imported/,
  );
});
