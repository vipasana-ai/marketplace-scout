import type {
  MarketplaceListing,
  MarketplaceListingDetail,
  SearchResult,
} from "./types.js";

export function parseSearchResponse(data: unknown): SearchResult {
  try {
    const root = data as any;
    const feedUnits = root?.data?.marketplace_search?.feed_units;
    if (root?.errors?.length || !Array.isArray(feedUnits?.edges)) {
      throw new Error("Incompatible Facebook search response");
    }

    const edges = feedUnits.edges;
    if (edges.some((edge: any) =>
      edge?.node?.__typename === "MarketplaceFeedGeneralListingObject" &&
      !edge.node.listing
    )) {
      throw new Error("Facebook search query no longer returns listing details");
    }
    const pageInfo = feedUnits.page_info ?? {};

    const listings: MarketplaceListing[] = edges
      .map((edge: any) => {
        const listing = edge?.node?.listing;
        if (!listing) return null;

        return {
          id: listing.id ?? "",
          title: listing.marketplace_listing_title ?? "",
          price:
            listing.listing_price?.formatted_amount ??
            listing.listing_price?.amount ??
            "N/A",
          priceAmount: amount(listing.listing_price?.amount),
          location:
            listing.location?.reverse_geocode?.city ??
            listing.location?.reverse_geocode?.city_page?.display_name ??
            "Unknown",
          imageUrl: listing.primary_listing_photo?.image?.uri ?? "",
          sellerName: listing.marketplace_listing_seller?.name ?? "Unknown",
          postedDate: listing.creation_time
            ? new Date(listing.creation_time * 1000).toISOString()
            : "",
          url: `https://www.facebook.com/marketplace/item/${listing.id}/`,
          isPending: listing.is_pending ?? false,
        };
      })
      .filter(Boolean) as MarketplaceListing[];

    return {
      listings,
      hasNextPage: pageInfo.has_next_page ?? false,
      endCursor: pageInfo.end_cursor ?? null,
    };
  } catch {
    throw new Error("Facebook search failed or returned an incompatible response; no empty result can be inferred. Refresh the search query contract.");
  }
}

export function parseListingDetailFromPage(
  html: string,
  listingId: string
): MarketplaceListingDetail {
  // Facebook embeds listing data as JSON in script tags.
  // Look for structured data or relay-style data payloads.

  const detail: MarketplaceListingDetail = {
    id: listingId,
    title: "",
    description: "",
    price: "",
    location: "",
    imageUrl: "",
    images: [],
    sellerName: "",
    postedDate: "",
    url: `https://www.facebook.com/marketplace/item/${listingId}/`,
    isPending: false,
    condition: "",
    seller: { name: "", profileUrl: "" },
  };

  // Try to extract from meta tags first (most reliable)
  const titleMatch = html.match(
    /<meta\s+property="og:title"\s+content="([^"]*)"/
  );
  if (titleMatch) detail.title = decodeHtmlEntities(titleMatch[1]);

  const descMatch = html.match(
    /<meta\s+property="og:description"\s+content="([^"]*)"/
  );
  if (descMatch) detail.description = decodeHtmlEntities(descMatch[1]);

  const imageMatch = html.match(
    /<meta\s+property="og:image"\s+content="([^"]*)"/
  );
  if (imageMatch) {
    detail.imageUrl = decodeHtmlEntities(imageMatch[1]);
    detail.images.push(detail.imageUrl);
  }

  // The listing itself is marketplace_product_details_page.target. The page
  // also embeds recommended listings, so the first "amount" in the HTML can
  // be another listing's price.
  const exact = findListingNode(html, listingId);
  if (exact) {
    detail.price =
      exact.listing_price?.formatted_amount ??
      exact.listing_price?.formatted_amount_zeros_stripped ??
      exact.listing_price?.amount ??
      "";
    detail.currency = exact.listing_price?.currency;
    detail.previousPrice = exact.strikethrough_price?.formattedAmountWithoutDecimals;
    detail.isSold = !!exact.is_sold;
    detail.priceAmount = amount(exact.listing_price?.amount);
    if (exact.marketplace_listing_title) detail.title = exact.marketplace_listing_title;
    if (exact.redacted_description?.text) detail.description = exact.redacted_description.text;
    detail.isPending = !!exact.is_pending;
    const city =
      exact.location?.reverse_geocode?.city ??
      exact.location?.reverse_geocode?.city_page?.display_name ??
      exact.location_text?.text;
    if (city) detail.location = city;
  }

  // Try to extract price from embedded JSON
  const priceMatch = detail.price ? null :
    html.match(/"formatted_amount"\s*:\s*"([^"]+)"/) ??
    html.match(/"price"\s*:\s*"([^"]+)"/) ??
    html.match(/\"amount\"\s*:\s*"([^"]+)"/);
  if (priceMatch) detail.price = priceMatch[1];

  // Extract additional images
  const imageRegex = /marketplace_listing_photos.*?"uri"\s*:\s*"([^"]+)"/g;
  let imgMatch;
  while ((imgMatch = imageRegex.exec(html)) !== null) {
    const url = imgMatch[1].replace(/\\\//g, "/");
    if (!detail.images.includes(url)) {
      detail.images.push(url);
    }
  }

  // Extract seller name
  const sellerMatch = html.match(
    /"marketplace_listing_seller"\s*:\s*\{[^}]*"name"\s*:\s*"([^"]+)"/
  );
  if (sellerMatch) {
    detail.sellerName = sellerMatch[1];
    detail.seller.name = sellerMatch[1];
  }

  // Extract condition
  const conditionMatch = html.match(
    /"condition_text"\s*:\s*"([^"]+)"/
  ) ?? html.match(/"condition"\s*:\s*"([^"]+)"/);
  if (conditionMatch) detail.condition = conditionMatch[1];

  // Extract location
  const locationMatch = detail.location ? null : html.match(
    /"location_text"\s*:\s*\{[^}]*"text"\s*:\s*"([^"]+)"/
  ) ?? html.match(/"reverse_geocode_city"\s*:\s*"([^"]+)"/);
  if (locationMatch) detail.location = locationMatch[1];

  return detail;
}

function amount(value: unknown): number | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

type ListingNode = {
  id?: string;
  marketplace_listing_title?: string;
  listing_price?: {
    amount?: string;
    formatted_amount?: string;
    formatted_amount_zeros_stripped?: string;
    currency?: string;
  };
  strikethrough_price?: { formattedAmountWithoutDecimals?: string };
  is_sold?: boolean;
  redacted_description?: { text?: string };
  is_pending?: boolean;
  location?: {
    reverse_geocode?: { city?: string; city_page?: { display_name?: string } };
  };
  location_text?: { text?: string };
};

export function findListingNode(html: string, listingId: string): ListingNode | undefined {
  const scripts = html.matchAll(
    /<script[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/g
  );
  for (const [, doc] of scripts) {
    if (!doc.includes("listing_price")) continue;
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
      const node = current as ListingNode & {
        marketplace_product_details_page?: { target?: ListingNode };
      };
      const target = node.marketplace_product_details_page?.target;
      if (target?.listing_price) return target;
      if (node.id === listingId && node.listing_price) return node;
      for (const child of Object.values(current))
        if (child && typeof child === "object") stack.push(child);
    }
  }
  return undefined;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'");
}
