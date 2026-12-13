import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { unzipSync } from "fflate";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

import { stats } from "../src/catalog.js";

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
  assert.deepEqual(
    Object.keys(archive)
      .filter((k) => !k.startsWith("node_modules/playwright-core/"))
      .sort(),
    ["THIRD_PARTY_NOTICES.txt", "manifest.json", "server.cjs"],
  );
  const entry = join(home, "server.cjs");
  for (const [path, bytes] of Object.entries(archive)) {
    assert.ok(!path.includes("..") && !path.startsWith("/"));
    mkdirSync(dirname(join(home, path)), { recursive: true });
    writeFileSync(join(home, path), bytes);
  }
  const client = new Client({ name: "test", version: "1" });
  t.after(async () => {
    await client.close();
    rmSync(home, { recursive: true, force: true });
  });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [entry],
      env: { HOME: home, USERPROFILE: home },
    }),
  );
  assert.equal((await client.listTools()).tools.length, 11);
  async function call(name: string, args: Record<string, unknown>) {
    const r = await client.callTool({ name, arguments: args });
    const body = (r.content as { text: string }[])[0].text;
    if (r.isError) throw Error(body);
    return JSON.parse(body);
  }
  if (process.env.SCOUT_TEST_LIVE) {
    const live = await call("search_listings", { query: "DDJ 400", limit: 5 });
    assert.ok(live.items.length > 0);
    const first = live.items[0];
    const detail = await call("refresh_listing", {
      id: first.id,
      search_price_clp: first.price_clp,
    });
    assert.equal(detail.item.id, first.id);
    assert.equal(
      (await call("compare_listings", { search_id: live.search_id })).length,
      live.items.length,
    );
    t.diagnostic(
      "Observed " +
        live.observed +
        " listings. Detail price " +
        detail.price_status,
    );
  }
  const search = await call("manual_search", {
    query: "<script>alert(123)</script>&test",
    location: "Example",
    max_price_clp: 6000,
  });
  const url = new URL(search.local_url);
  assert.equal(url.hostname, "127.0.0.1");
  const page = await fetch(url);
  assert.match(
    page.headers.get("content-security-policy")!,
    /frame-ancestors 'none'/,
  );
  const html = await page.text();
  assert.ok(!html.includes("<script>alert"));
  assert.match(html, /maxPrice=6000/);
  assert.equal((await fetch(url.origin)).status, 404);
  const batch = [
    { id: "555", title: "Model", location: "Example", price_clp: 5000 },
  ];
  function post(data: unknown, origin = url.origin) {
    return fetch(url, {
      method: "POST",
      headers: { Origin: origin, "content-type": "application/json" },
      body: JSON.stringify(data),
    });
  }
  assert.equal((await post(batch, "https://example.org")).status, 403);
  assert.equal((await post([{ ...batch[0], seller: "redacted" }])).status, 400);
  assert.equal((await post([...batch, ...batch])).status, 400);
  const key = { search_id: search.search_id };
  assert.equal((await call("search_results", key)).status, "waiting");
  assert.equal((await post(batch)).status, 200);
  assert.equal((await call("search_results", key)).items[0].id, "555");
  assert.equal((await call("compare_listings", key))[0].price_clp, 5000);
  assert.equal((await call("get_price_stats", key)).median, 5000);
  assert.equal((await call("list_listings", {})).total, 0);
  await assert.rejects(
    call("get_listing", { id: "888", ...key }),
    /search_item_missing/,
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
