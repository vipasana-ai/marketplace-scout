import { z } from "zod";
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  renameSync,
  existsSync,
  readdirSync,
} from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { randomUUID } from "node:crypto";

export const id = z.string().regex(/^\d{1,30}$/);
export const listing = z.object({
  id,
  title: z.string().trim().min(1).max(250),
  location: z.string().trim().min(1).max(150),
  price: z.number().positive().max(1e12),
});
type Listing = z.infer<typeof listing>;
type Entry = Listing & {
  favorite: boolean;
  history: { at: string; price: number }[];
};
const dir = join(homedir(), ".marketplace-scout", "items");
export const link = (value: string) =>
  "https://www.facebook.com/marketplace/item/" + id.parse(value) + "/";
const file = (value: string) => join(dir, id.parse(value) + ".json");
export function get(value: string): Entry | undefined {
  const path = file(value);
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : undefined;
}
export function save(entry: Entry) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const temp = join(dir, randomUUID() + ".tmp");
  writeFileSync(temp, JSON.stringify(entry), { mode: 0o600, flag: "wx" });
  renameSync(temp, file(entry.id));
}
export function record(item: Listing) {
  const previous = get(item.id);
  const history = previous?.history ?? [];
  if (previous?.price !== item.price)
    history.push({ at: new Date().toISOString(), price: item.price });
  save({ ...item, history, favorite: previous?.favorite ?? false });
}
export function summary({ history, ...item }: Entry) {
  return { ...item, url: link(item.id) };
}
export function all() {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /^\d+\.json$/.test(f))
    .map((f) => summary(get(f.slice(0, -5))!));
}
export function stats(items: Listing[], minimum = 1000) {
  const sorted = [
    ...new Map(items.map((item) => [item.id, item.price])).values(),
  ]
    .filter((p) => p >= minimum)
    .sort((a, b) => a - b);
  if (!sorted.length)
    throw Error(
      "no_comparable_prices: Select listings priced at " + minimum + " or more.",
    );
  const mid = Math.floor(sorted.length / 2);
  return {
    basis:
      "Latest asking price per ID in the listings' own currency, excluding prices below " +
      minimum +
      " (placeholders like $1). Asking prices, not completed sales.",
    count: sorted.length,
    min: sorted[0],
    median: (sorted[mid] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2,
    max: sorted.at(-1),
  };
}
