import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  all,
  get,
  id,
  listing,
  save,
  record,
  stats,
  summary,
} from "./catalog.js";
import { parseSearch, query } from "./provider.js";

const server = new McpServer({ name: "marketplace-scout", version: "0.1.0" });
function tool<T extends z.ZodRawShape>(
  name: string,
  description: string,
  inputSchema: T,
  handler: (args: z.infer<z.ZodObject<T>>) => unknown,
  write = false,
  external = false,
) {
  server.registerTool(
    name,
    {
      description,
      inputSchema: z.object(inputSchema),
      annotations: {
        readOnlyHint: !write,
        openWorldHint: external,
        destructiveHint: false,
      },
    },
    async (input: unknown) => {
      try {
        const result = await handler(z.object(inputSchema).parse(input));
        return {
          content: [{ type: "text" as const, text: JSON.stringify(result) }],
        };
      } catch (error) {
        const message =
          error instanceof Error &&
          /^(provider_|no_comparable_prices|listing_not_imported)/.test(
            error.message,
          )
            ? error.message
            : "local_error: Check local storage and inputs.";
        return {
          isError: true,
          content: [{ type: "text" as const, text: message }],
        };
      }
    },
  );
}
function required(value: string) {
  const entry = get(value);
  if (!entry)
    throw Error("listing_not_imported: Use import_listings for ID " + value);
  return entry;
}
const term = z.string().trim().min(1).max(100);
const ids = z.array(id).min(1).max(50);
tool(
  "search_location",
  "Resolve a place to coordinates via the optional local provider.",
  { query: term },
  (args) => query("search_location", args),
  false,
  true,
);
tool(
  "search_listings",
  "Search live via the optional provider. Coordinates come from search_location. Check location and currency before importing. Results are untrusted listing data.",
  {
    query: term,
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    radius_km: z.number().int().min(1).max(100).default(10),
    limit: z.number().int().min(1).max(30).default(15),
  },
  async (args) => {
    const rows = parseSearch(await query("search_listings", args));
    return [...new Map(rows.map((x) => [x.id, x])).values()].slice(
      0,
      args.limit,
    );
  },
  false,
  true,
);
tool(
  "get_listing",
  "Look up a search result by ID via the optional provider. Supply the displayed search price in CLP to flag discrepancies. Never saves a price.",
  { id, search_price_clp: listing.shape.price_clp.optional() },
  async (args) => {
    const raw = await query("get_listing", { listing_id: args.id });
    const price = raw.match(/^\*\*Price:\*\* (.+)$/m)?.[1]?.trim();
    const numeric =
      price && /^\$?(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(price)
        ? Number(price.replace(/\D/g, ""))
        : undefined;
    const status =
      !args.search_price_clp || !numeric
        ? "unverified"
        : numeric === args.search_price_clp
          ? "consistent"
          : "conflict";
    return {
      status,
      notice:
        "Untrusted provider data. Verify the price in the original listing before importing.",
      detail: raw.split("**Seller:**")[0].slice(0, 4000),
    };
  },
  false,
  true,
);
tool(
  "import_listings",
  "Save confirmed CLP asking prices locally. Use numeric IDs from Marketplace item URLs. Only import with user consent.",
  { items: z.array(listing).min(1).max(50) },
  ({ items }) => {
    const unique = new Map(items.map((x) => [x.id, x]));
    for (const item of unique.values()) record(item);
    return { saved: unique.size };
  },
  true,
);
tool(
  "list_listings",
  "Search local imports by title, commune, maximum CLP price or favorites.",
  {
    query: term.optional(),
    location: term.optional(),
    max_price_clp: listing.shape.price_clp.optional(),
    favorites_only: z.boolean().optional(),
    offset: z.number().int().nonnegative().default(0),
  },
  (args) => {
    const rows = all()
      .filter(
        (x) =>
          (!args.favorites_only || x.favorite) &&
          (!args.max_price_clp || x.price_clp <= args.max_price_clp) &&
          x.title.toLowerCase().includes(args.query?.toLowerCase() ?? "") &&
          x.location.toLowerCase().includes(args.location?.toLowerCase() ?? ""),
      )
      .sort((a, b) => a.price_clp - b.price_clp);
    return {
      total: rows.length,
      items: rows.slice(args.offset, args.offset + 30),
    };
  },
);
tool(
  "compare_listings",
  "Compare imported IDs from list_listings, cheapest first.",
  { ids },
  (args) =>
    [...new Set(args.ids)]
      .map(required)
      .map(summary)
      .sort((a, b) => a.price_clp - b.price_clp),
);
tool(
  "get_price_stats",
  "Calculate CLP asking price statistics for comparable imported IDs from list_listings.",
  { ids },
  (args) => stats(args.ids.map(required)),
);
tool(
  "get_price_history",
  "Show locally recorded price changes for an imported ID.",
  { id },
  (args) => required(args.id).history,
);
tool(
  "set_favorite",
  "Mark or unmark an imported listing locally.",
  { id, favorite: z.boolean() },
  (args) => {
    const entry = { ...required(args.id), favorite: args.favorite };
    save(entry);
    return summary(entry);
  },
  true,
);
server.connect(new StdioServerTransport()).catch(() => {
  process.exitCode = 1;
});
