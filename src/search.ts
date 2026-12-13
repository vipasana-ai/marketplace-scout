import { createServer } from "node:http";
import { randomUUID, randomBytes } from "node:crypto";
import { z } from "zod";
import { listing, link } from "./catalog.js";
import { page } from "./ui.js";

const batch = z.array(listing.strict()).min(1).max(50);
type Batch = z.infer<typeof batch>;
const sessions = new Map<string, { items?: Batch; close: () => void }>();
const lifetime = 15 * 60_000;
export function remember(items: Batch) {
  const key = randomUUID();
  if (sessions.size >= 50)
    throw Error("search_limit: Wait for old searches to expire.");
  sessions.set(key, { items, close: () => {} });
  setTimeout(() => sessions.delete(key), lifetime).unref();
  return {
    search_id: key,
    items: items.map((x) => ({ ...x, url: link(x.id) })),
  };
}
export function results(searchId: string) {
  const session = sessions.get(searchId);
  if (!session)
    throw Error("search_expired: Start a new search_listings session.");
  if (!session.items) return { status: "waiting" as const };
  const items = session.items.map((x) => ({ ...x, url: link(x.id) }));
  return { status: "selected" as const, items, saved: false };
}

export async function startSearch(options: {
  query: string;
  location?: string;
  max_price_clp?: number;
}) {
  if ([...sessions.values()].filter((s) => !s.items).length >= 10)
    throw Error("search_limit: Finish an open search or wait for expiry.");
  const searchId = randomUUID();
  const path = "/" + randomBytes(32).toString("hex");
  const facebook = new URL("https://www.facebook.com/marketplace/search/");
  facebook.searchParams.set("query", options.query);
  if (options.max_price_clp)
    facebook.searchParams.set("maxPrice", String(options.max_price_clp));
  let origin = "";
  const session = {
    items: undefined as Batch | undefined,
    close: () => server.close(),
  };
  const server = createServer(
    { requestTimeout: 10000, headersTimeout: 5000 },
    async (req, res) => {
      const send = (code: number, text = "") => {
        res.writeHead(code);
        res.end(text);
      };
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("X-Content-Type-Options", "nosniff");
      if (req.url !== path || "http://" + req.headers.host !== origin)
        return send(404);
      if (req.method === "GET") {
        const nonce = randomBytes(24).toString("base64");
        res.setHeader(
          "Content-Security-Policy",
          `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
        );
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        return send(200, page(nonce, facebook.href, options));
      }
      if (
        req.method !== "POST" ||
        req.headers.origin !== origin ||
        req.headers["content-type"] !== "application/json"
      )
        return send(403);
      try {
        let size = 0;
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 128 * 1024) return send(413);
          chunks.push(chunk);
        }
        const items = batch.parse(JSON.parse(Buffer.concat(chunks).toString()));
        if (new Set(items.map((x) => x.id)).size !== items.length)
          return send(400);
        if (session.items || !sessions.has(searchId)) return send(409);
        session.items = items;
        send(200, "OK");
        session.close();
      } catch {
        send(400);
      }
    },
  );
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw Error("search_unavailable: Cannot open the local page.");
  origin = "http://127.0.0.1:" + address.port;
  server.unref();
  sessions.set(searchId, session);
  setTimeout(() => {
    sessions.delete(searchId);
    if (server.listening) session.close();
  }, lifetime).unref();
  return {
    status: "waiting",
    search_id: searchId,
    local_url: origin + path,
    expires_in_minutes: 15,
    notice:
      "Open this private link on the same computer. Check your location and filters on Facebook, then paste the listings and confirm. Return to chat to request search_results.",
  };
}
