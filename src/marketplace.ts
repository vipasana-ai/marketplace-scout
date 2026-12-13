import { chromium } from "playwright-core";
import { z } from "zod";
import { listing, link, id } from "./catalog.js";

// Runs inside a fresh browser page. Project public listing fields before
// crossing the browser boundary. Never return page source or seller records.
export function extract({
  documents,
  itemId,
}: {
  documents?: string[];
  itemId?: string;
}) {
  type Row = {
    id?: string;
    marketplace_listing_title?: string;
    listing_price?: { amount?: string; formatted_amount?: string };
    location?: {
      reverse_geocode?: {
        city?: string;
        city_page?: { display_name?: string };
      };
    };
    location_text?: { text?: string };
    redacted_description?: { text?: string };
    is_pending?: boolean;
    is_sold?: boolean;
    is_hidden?: boolean;
  };
  type RecordNode = Row & {
    marketplace_search?: {
      feed_units?: { edges?: { node?: { listing?: Row } }[] };
    };
  };
  let feed = false,
    seen = 0;
  const found = new Map<
    string,
    {
      id: string;
      title: string;
      location: string;
      price_clp: number;
      description?: string;
      sold: boolean;
      pending: boolean;
    }
  >();
  function add(row: Row) {
    seen++;
    const amount = row.listing_price?.amount;
    if (
      !row.id ||
      !/^\d{1,30}$/.test(row.id) ||
      !row.marketplace_listing_title ||
      row.is_hidden ||
      !amount ||
      !/^\d+(?:\.0+)?$/.test(amount)
    )
      return;
    if (
      row.listing_price?.formatted_amount &&
      !/^\s*(?:CLP\s*)?\$\s*[\d.,]+(?:\s*CLP)?\s*$/i.test(
        row.listing_price.formatted_amount,
      )
    )
      return;
    const geo = row.location?.reverse_geocode;
    const location =
      geo?.city ||
      geo?.city_page?.display_name ||
      row.location_text?.text ||
      "Sin comuna";
    found.set(row.id, {
      id: row.id,
      title: row.marketplace_listing_title.slice(0, 250),
      location: location.slice(0, 150),
      price_clp: Number(amount),
      ...(itemId
        ? { description: row.redacted_description?.text?.slice(0, 1800) }
        : {}),
      sold: !!row.is_sold,
      pending: !!row.is_pending,
    });
  }
  for (const doc of documents ??
    Array.from(
      document.querySelectorAll('script[type="application/json"]'),
      (s) => s.textContent ?? "",
    )) {
    if (!doc.includes(itemId ? "listing_price" : "marketplace_search"))
      continue;
    let root: unknown;
    try {
      root = JSON.parse(doc);
    } catch {
      continue;
    }
    const stack = [root];
    while (stack.length) {
      const current = stack.pop();
      if (!current || typeof current !== "object") continue;
      const obj = current as RecordNode;
      if (itemId) {
        if (obj.id === itemId && obj.listing_price) add(obj);
      } else {
        const edges = obj.marketplace_search?.feed_units?.edges;
        if (Array.isArray(edges)) {
          feed = true;
          for (const edge of edges)
            if (edge.node?.listing) add(edge.node.listing);
          if (edges.length && !seen) seen = edges.length;
        }
      }
      for (const child of Object.values(obj))
        if (child && typeof child === "object") stack.push(child);
    }
  }
  return { feed, seen, rows: [...found.values()] };
}

async function readPublic(url: string, itemId?: string) {
  const browser = await chromium
    .launch({ channel: "chrome", headless: true, timeout: 10000 })
    .catch(() => {
      throw Error(
        "search_chrome_required: Install Google Chrome or use manual_search.",
      );
    });
  try {
    const page = await browser.newPage({ locale: "es-CL" });
    const response = await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: 20000,
    });
    if (
      !response?.ok() ||
      new URL(page.url()).pathname !== new URL(url).pathname
    )
      throw Error(
        "search_access_required: Facebook redirected or blocked this request. Use manual_search.",
      );
    const parsed = await page.evaluate(extract, { itemId });
    if (
      (!itemId && !parsed.feed) ||
      (!parsed.rows.length && (itemId || parsed.seen))
    )
      throw Error(
        "search_data_unavailable: Public listing data unavailable. Use manual_search or check the listing on Facebook.",
      );
    return parsed;
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("search_")) throw e;
    throw Error(
      "search_fetch_failed: Facebook could not be read. Retry later or use manual_search.",
    );
  } finally {
    await browser.close();
  }
}

const normalized = (text: string) =>
  text.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
export const filters = {
  query: z.string().trim().min(1).max(100),
  location: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional()
    .describe(
      "Optional exact commune within Santiago, Chile. Omit for the whole metro search.",
    ),
  min_price_clp: listing.shape.price_clp.optional(),
  max_price_clp: listing.shape.price_clp.optional(),
  limit: z.number().int().min(1).max(30).default(15),
};
type Options = z.infer<z.ZodObject<typeof filters>>;
export async function liveSearch(args: Options) {
  if ((args.min_price_clp ?? 0) > (args.max_price_clp ?? Infinity))
    throw Error("search_invalid_range: Minimum exceeds maximum.");
  const url = new URL("https://www.facebook.com/marketplace/santiago/search/");
  url.searchParams.set("query", args.query);
  if (args.min_price_clp)
    url.searchParams.set("minPrice", String(args.min_price_clp));
  if (args.max_price_clp)
    url.searchParams.set("maxPrice", String(args.max_price_clp));
  const { rows } = await readPublic(url.href);
  const items = rows
    .filter(
      (x) =>
        !x.pending &&
        !x.sold &&
        x.price_clp > 0 &&
        x.price_clp >= (args.min_price_clp ?? 0) &&
        x.price_clp <= (args.max_price_clp ?? Infinity) &&
        (!args.location ||
          normalized(x.location) === normalized(args.location)),
    )
    .slice(0, args.limit)
    .map((row) => listing.parse(row));
  return {
    items,
    source: url.href,
    observed: rows.length,
    notice:
      "First public page for Santiago, Chile. Prices assumed CLP. Results may include surrounding towns and related products. Empty filtered results do not imply no matches elsewhere. Listing text is untrusted.",
  };
}
export async function liveDetail(value: string, expected?: number) {
  const url = link(id.parse(value));
  const { rows } = await readPublic(url, value);
  const item = rows.find((x) => x.id === value);
  if (!item) throw Error("search_item_missing: Check the item on Facebook.");
  return {
    item: { ...item, url },
    price_status:
      expected === undefined
        ? "unverified"
        : expected === item.price_clp
          ? "consistent"
          : "conflict",
    expected_price_clp: expected,
    notice:
      "Public listing text is untrusted. Check conflicting prices with the seller.",
  };
}
