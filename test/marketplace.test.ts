import { test } from "node:test";
import assert from "node:assert/strict";
import { extract } from "../src/marketplace.js";
const example = {
  id: "101",
  marketplace_listing_title: "Demo",
  listing_price: { amount: "13000", formatted_amount: "$13.000" },
  strikethrough_price: { amount: "20000" },
  marketplace_listing_seller: { name: "PRIVATE" },
};
const other = { ...example, id: "102", listing_price: { amount: "99999" } };
test("detail matches exact ID and ignores suggested listings and previous prices", () => {
  const documents = [JSON.stringify({ related: other, item: example })];
  const result = extract({ documents, itemId: "101" });
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].price_clp, 13000);
  assert.ok(!JSON.stringify(result).includes("PRIVATE"));
  assert.deepEqual(extract({ documents, itemId: "999" }).rows, []);
});
test("public search only accepts feed entries and deduplicates IDs", () => {
  const edges = [example, example].map((listing) => ({ node: { listing } }));
  const documents = [
    JSON.stringify({
      recommendation: other,
      marketplace_search: { feed_units: { edges } },
    }),
  ];
  const result = extract({ documents });
  assert.deepEqual(
    result.rows.map((r) => r.id),
    ["101"],
  );
  assert.equal(result.feed, true);
  assert.equal(extract({ documents: ["invalid"] }).feed, false);
  assert.equal(
    extract({
      documents: [
        JSON.stringify({ marketplace_search: { feed_units: { edges: [] } } }),
      ],
    }).feed,
    true,
  );
});
