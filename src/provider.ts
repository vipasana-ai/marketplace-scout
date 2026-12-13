import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { isAbsolute } from "node:path";

let connection: Promise<Client> | undefined;
async function connect(path: string) {
  const client = new Client({ name: "marketplace-scout", version: "0.1.0" });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [path],
        stderr: "ignore",
      }),
    );
    return client;
  } catch {
    await client.close();
    throw Error("provider_start_failed");
  }
}
export async function query(
  name: "search_listings" | "search_location" | "get_listing",
  args: Record<string, unknown>,
) {
  const path = process.env.SCOUT_PROVIDER?.trim();
  if (!path || !isAbsolute(path) || !/[.]m?js$/.test(path))
    throw Error(
      "provider_required: Configure a trusted local Node MCP path or use import_listings.",
    );
  try {
    connection ??= connect(path);
    const client = await connection;
    const reply = await client.callTool({ name, arguments: args });
    if (reply.isError || !Array.isArray(reply.content)) throw Error();
    const result = reply.content
      .filter((x) => x.type === "text")
      .map((x) => x.text)
      .join("\n");
    if (!result) throw Error();
    return String(result);
  } catch {
    const old = connection;
    connection = undefined;
    await old?.then((c) => c.close()).catch(() => {});
    throw Error(
      "provider_failed: Check the local provider and its connection. Results are unknown.",
    );
  }
}

export function parseSearch(raw: string) {
  if (raw.startsWith("No listings found for ")) return [];
  const total = raw.match(/^Found (\d+) listings/);
  const matches = [
    ...raw.matchAll(
      /^\d+\. \*\*([\s\S]{1,500}?)\*\* — (.+)\n\s*📍 (.*?) \| .*\n\s*🔗 https:\/\/www\.facebook\.com\/marketplace\/item\/(\d+)\/?\s*$/gm,
    ),
  ];
  if (!total || matches.length !== Number(total[1]))
    throw Error("provider_format_changed: Unable to verify the result list.");
  return matches.map(([, title, price, location, id]) => ({
    id,
    title: title.replace(/\s+/g, " "),
    location,
    price,
    url: "https://www.facebook.com/marketplace/item/" + id + "/",
  }));
}
