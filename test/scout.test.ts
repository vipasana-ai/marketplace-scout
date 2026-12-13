import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join, dirname } from "node:path";
import { unzipSync } from "fflate";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { stats } from "../src/catalog.js";
import { parseSearchResponse, parseListingDetailFromPage } from "../src/facebook/parser.js";
import { buildSearchVariables } from "../src/facebook/queries.js";

const response = (edges: unknown[]) => ({
  data: { marketplace_search: { feed_units: { edges, page_info: {} } } },
});

// From the original MCP's local fixes (scripts/search.test.mjs).
test("incompatible search responses are errors, not empty searches", () => {
  assert.throws(() =>
    parseSearchResponse(
      response([{ node: { __typename: "MarketplaceFeedGeneralListingObject", id: "1" } }])
    )
  );
  assert.throws(() => parseSearchResponse({ errors: [{ code: 123 }] }));
  assert.throws(() => parseSearchResponse({ data: null }));
  assert.equal(parseSearchResponse(response([])).listings.length, 0);
});

test("search sends current operation variables and keeps the commune", () => {
  const v = buildSearchVariables({
    query: "mini pc",
    latitude: -33.409,
    longitude: -70.5674,
    radiusKm: 25,
    limit: 20,
  });
  assert.equal(v.scale, 1);
  assert.deepEqual(v.buyLocation, { latitude: -33.409, longitude: -70.5674 });
  const r = parseSearchResponse(
    response([
      {
        node: {
          listing: {
            id: "123",
            marketplace_listing_title: "Mini PC",
            listing_price: { formatted_amount: "$200.000", amount: "200000.00" },
            location: {
              reverse_geocode: { city: "Las Condes", city_page: { display_name: "Santiago" } },
            },
          },
        },
      },
    ])
  );
  assert.equal(r.listings[0].location, "Las Condes");
  assert.equal(r.listings[0].priceAmount, 200000);
  assert.equal(r.listings[0].url, "https://www.facebook.com/marketplace/item/123/");
});

test("detail reads the listing itself, not recommended listings", () => {
  // Shape of a real detail page: the listing is
  // marketplace_product_details_page.target (internal ID, not the URL ID) and
  // recommended listings follow with their own prices.
  const target = {
    id: "999",
    marketplace_listing_title: "Demo",
    listing_price: { amount: "13000", formatted_amount_zeros_stripped: "$13.000", currency: "CLP" },
    strikethrough_price: { formattedAmountWithoutDecimals: "$20.000" },
    location_text: { text: "Santiago, RM" },
  };
  const feed = { marketplace_home_feed: { edges: [{ node: { id: "102", listing_price: { amount: "99999" } } }] } };
  const html = [feed, { data: { viewer: { marketplace_product_details_page: { target } } } }]
    .map((x) => `<script type="application/json">${JSON.stringify(x)}</script>`)
    .join("");
  const detail = parseListingDetailFromPage(html, "101");
  assert.equal(detail.price, "$13.000");
  assert.equal(detail.priceAmount, 13000);
  assert.equal(detail.currency, "CLP");
  assert.equal(detail.previousPrice, "$20.000");
  assert.equal(detail.title, "Demo");
  assert.equal(detail.location, "Santiago, RM");
  assert.equal(detail.url, "https://www.facebook.com/marketplace/item/101/");
});

test("price stats drop placeholders and duplicate IDs", () => {
  const row = { id: "1", title: "example", location: "town", price: 3000 };
  assert.equal(
    stats([row, row, { ...row, id: "2", price: 1 }, { ...row, id: "3", price: 5000 }]).median,
    4000
  );
});

test("packaged server exposes the original tools plus Scout's", async (t) => {
  const home = mkdtempSync(join(tmpdir(), "scout-"));
  const archive = unzipSync(readFileSync("marketplace-scout.mcpb"));
  assert.deepEqual(Object.keys(archive).sort(), [
    "THIRD_PARTY_NOTICES.txt",
    "manifest.json",
    "server.cjs",
  ]);
  for (const [path, bytes] of Object.entries(archive)) {
    mkdirSync(dirname(join(home, path)), { recursive: true });
    writeFileSync(join(home, path), bytes);
  }
  const live = !!process.env.SCOUT_TEST_LIVE;
  const client = new Client({ name: "test", version: "1" });
  t.after(async () => {
    await client.close();
    rmSync(home, { recursive: true, force: true });
  });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(home, "server.cjs")],
      // Live runs need the real HOME to reach Chrome's cookies.
      env: { HOME: live ? homedir() : home, PATH: process.env.PATH ?? "" },
    })
  );
  const names = (await client.listTools()).tools.map((x) => x.name).sort();
  assert.deepEqual(names, [
    "check_monitors",
    "compare_listings",
    "delete_monitor",
    "get_listing",
    "get_price_history",
    "get_price_stats",
    "list_monitors",
    "list_saved",
    "monitor_search",
    "save_listings",
    "search_listings",
    "search_location",
    "set_favorite",
  ]);
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await client.callTool({ name, arguments: args });
    return { error: !!r.isError, body: (r.content as { text: string }[])[0].text };
  };
  const missing = await call("compare_listings", { ids: ["321"] });
  assert.match(missing.body, /listing_not_seen/);

  if (!live) return;
  const loc = await call("search_location", { query: "Las Condes" });
  assert.ok(!loc.error, loc.body);
  const search = await call("search_listings", {
    query: "DDJ 400",
    latitude: -33.4169,
    longitude: -70.5933,
    radius_km: 10,
    limit: 10,
  });
  assert.ok(!search.error, search.body);
  const ids = [...search.body.matchAll(/marketplace\/item\/(\d+)/g)].map((m) => m[1]);
  assert.ok(ids.length > 0, "no listings");
  const detail = await call("get_listing", { listing_id: ids[0] });
  assert.ok(!detail.error, detail.body);
  const compared = JSON.parse((await call("compare_listings", { ids: ids.slice(0, 5) })).body);
  assert.ok(compared.items.length > 0);
  t.diagnostic(`live: ${ids.length} listings; first detail price line: ${detail.body.match(/\*\*Price:\*\* .*/)?.[0]}`);
});
