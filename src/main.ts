#!/usr/bin/env node
// The seven Facebook tools are the original facebook-marketplace-mcp
// (jdcodes1), unchanged. Scout adds saved listings, price history,
// comparison and price statistics on top, keyed by the listing IDs those
// tools return.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { FacebookClient } from "./facebook/client.js";
import type {
  MarketplaceListing,
  MarketplaceListingDetail,
  SearchParams,
  SearchResult,
} from "./facebook/types.js";
import { searchListingsSchema, createSearchHandler } from "./tools/search.js";
import { getListingSchema, createListingHandler } from "./tools/listing.js";
import {
  searchLocationSchema,
  createLocationHandler,
} from "./tools/location.js";
import {
  monitorSearchSchema,
  checkMonitorsSchema,
  deleteMonitorSchema,
  listMonitorsSchema,
  createMonitorSearchHandler,
  createCheckMonitorsHandler,
  createDeleteMonitorHandler,
  createListMonitorsHandler,
} from "./tools/monitor.js";
import { all, get, id, record, save, stats, summary } from "./catalog.js";

type Seen = { id: string; title: string; location: string; price?: number; label: string };
const seen = new Map<string, Seen>();

function observe(l: MarketplaceListing) {
  const before = seen.get(l.id);
  const item: Seen = {
    id: l.id,
    title: l.title || before?.title || "Untitled",
    location: l.location || before?.location || "Unknown",
    // An unreadable price never replaces a known one.
    price: l.priceAmount ?? before?.price,
    label: l.priceAmount ? l.price : (before?.label ?? l.price),
  };
  seen.set(l.id, item);
  if (seen.size > 2000) seen.delete(seen.keys().next().value!);
  // A saved listing gets its price history updated whenever it is seen again.
  const saved = get(l.id);
  if (saved && item.price)
    record({ id: item.id, title: item.title, location: item.location, price: item.price });
}

class ScoutClient extends FacebookClient {
  override async searchListings(params: SearchParams): Promise<SearchResult> {
    const result = await super.searchListings(params);
    result.listings.forEach(observe);
    return result;
  }
  override async getListingDetail(listingId: string): Promise<MarketplaceListingDetail> {
    const detail = await super.getListingDetail(listingId);
    observe(detail);
    return detail;
  }
}

const client = new ScoutClient({
  maxRequestsPerMinute: 3,
  chromeProfile: process.env.CHROME_PROFILE || "Default",
});

const server = new McpServer({
  name: "facebook-marketplace",
  version: "0.4.0",
});

// --- Original facebook-marketplace-mcp tools -------------------------------

server.tool(
  "search_listings",
  "Search Facebook Marketplace listings by query, location, and filters",
  searchListingsSchema,
  createSearchHandler(client)
);

server.tool(
  "get_listing",
  "Get full details for a specific Facebook Marketplace listing",
  getListingSchema,
  createListingHandler(client)
);

server.tool(
  "search_location",
  "Look up a city/town name to get coordinates for use with search_listings",
  searchLocationSchema,
  createLocationHandler(client)
);

server.tool(
  "monitor_search",
  "Save a search query as a monitor to track new listings over time",
  monitorSearchSchema,
  createMonitorSearchHandler()
);

server.tool(
  "check_monitors",
  "Check saved monitors for new listings since last check",
  checkMonitorsSchema,
  createCheckMonitorsHandler(client)
);

server.tool(
  "delete_monitor",
  "Delete a saved search monitor",
  deleteMonitorSchema,
  createDeleteMonitorHandler()
);

server.tool(
  "list_monitors",
  "List all saved search monitors",
  listMonitorsSchema,
  createListMonitorsHandler()
);

// --- Scout additions -------------------------------------------------------

const text = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value, null, 1) }],
});
const fail = (message: string) => ({
  isError: true,
  content: [{ type: "text" as const, text: message }],
});
const ids = z
  .array(id)
  .min(1)
  .max(50)
  .describe("Listing IDs from search_listings, get_listing or check_monitors results");

// A listing seen in this session, or saved earlier.
function lookup(value: string) {
  const live = seen.get(value);
  if (live?.price) return { id: live.id, title: live.title, location: live.location, price: live.price };
  const saved = get(value);
  return saved ? summary(saved) : undefined;
}
function pick(values: string[]) {
  const found = [];
  const missing = [];
  for (const value of new Set(values)) {
    const item = lookup(value);
    if (item) found.push(item);
    else missing.push(value);
  }
  return { found, missing };
}
const missingNotice = (missing: string[]) =>
  missing.length
    ? `listing_not_seen: ${missing.join(", ")} not seen in this session and not saved. Run search_listings or get_listing for them first.`
    : undefined;

server.tool(
  "save_listings",
  "Save listings so their price history is tracked. Each time a saved listing appears again in search_listings, get_listing or check_monitors, a price change is recorded. Use after the user picks listings they care about.",
  { ids },
  async (args) => {
    const { found, missing } = pick(args.ids);
    for (const { id, title, location, price } of found) record({ id, title, location, price });
    return text({ saved: found.map((x) => x.id), notice: missingNotice(missing) });
  }
);

server.tool(
  "list_saved",
  "List saved listings, cheapest first. Filter by title text, location text, maximum price or favorites.",
  {
    query: z.string().optional(),
    location: z.string().optional(),
    max_price: z.number().optional(),
    favorites_only: z.boolean().optional(),
  },
  async (args) => {
    const rows = all()
      .filter(
        (x) =>
          (!args.favorites_only || x.favorite) &&
          (!args.max_price || x.price <= args.max_price) &&
          x.title.toLowerCase().includes(args.query?.toLowerCase() ?? "") &&
          x.location.toLowerCase().includes(args.location?.toLowerCase() ?? "")
      )
      .sort((a, b) => a.price - b.price);
    return text({ total: rows.length, items: rows.slice(0, 50) });
  }
);

server.tool(
  "compare_listings",
  "Compare listings side by side, cheapest first, with price, location and link. Pass IDs from search results or saved listings.",
  { ids },
  async (args) => {
    const { found, missing } = pick(args.ids);
    const items = found
      .sort((a, b) => a.price - b.price)
      .map((x) => ({ ...x, url: `https://www.facebook.com/marketplace/item/${x.id}/` }));
    return text({ items, notice: missingNotice(missing) });
  }
);

server.tool(
  "get_price_stats",
  "Asking-price statistics (count, min, median, max) for comparable listings. Pick IDs of the same model and condition; placeholder prices below min_price are excluded.",
  { ids, min_price: z.number().default(1000).describe("Ignore prices below this (placeholders like $1)") },
  async (args) => {
    const { found, missing } = pick(args.ids);
    try {
      return text({ ...stats(found, args.min_price), notice: missingNotice(missing) });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  }
);

server.tool(
  "get_price_history",
  "Price changes recorded for a saved listing.",
  { id },
  async (args) => {
    const saved = get(args.id);
    return saved
      ? text({ ...summary(saved), history: saved.history })
      : fail(`listing_not_saved: ${args.id}. Use save_listings first.`);
  }
);

server.tool(
  "set_favorite",
  "Mark or unmark a saved listing as favorite.",
  { id, favorite: z.boolean() },
  async (args) => {
    const saved = get(args.id);
    if (!saved) return fail(`listing_not_saved: ${args.id}. Use save_listings first.`);
    save({ ...saved, favorite: args.favorite });
    return text(summary({ ...saved, favorite: args.favorite }));
  }
);

server.connect(new StdioServerTransport()).catch(() => {
  process.exitCode = 1;
});
