import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { resolve } from "node:path";
test(
  "browser confirms selected fields only",
  { skip: !process.env.SCOUT_TEST_CHROME },
  async (t) => {
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    t.after(() => browser.close());
    const client = new Client({ name: "browser-test", version: "1" });
    t.after(() => client.close());
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [resolve("dist/server.cjs")],
      }),
    );
    async function call(name: string, args: Record<string, unknown>) {
      const r = await client.callTool({ name, arguments: args });
      return JSON.parse((r.content as { text: string }[])[0].text);
    }
    const data = await call("search_listings", {
      query: "A & B",
      location: "Town",
    });
    const page = await browser.newPage({
      viewport: { width: 375, height: 810 },
    });
    page.setDefaultTimeout(4000);
    const requests: string[] = [];
    await page.route("**/*", (route) => {
      const req = route.request();
      if (req.url() !== data.local_url) {
        requests.push(req.url());
        return route.abort();
      }
      return route.continue();
    });
    await page.goto(data.local_url);
    assert.equal(await page.locator("h1").textContent(), "A & B");
    await page.locator("#paste").evaluate((el) => {
      const d = new DataTransfer();
      d.setData(
        "text/html",
        '<img src="https://example.org/foo"><a href="https://www.facebook.com/marketplace/item/101/?tracking=private"><span>$40.000</span><span>Model A</span><span>Town</span></a><a href="https://example.org/marketplace/item/456/">Invalid</a>',
      );
      d.setData(
        "text/plain",
        "https://www.facebook.com/marketplace/item/101/ https://m.facebook.com/marketplace/item/102/",
      );
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d }));
    });
    assert.equal(await page.locator("article").count(), 2);
    await page.getByRole("button", { name: "Quitar" }).last().click();
    assert.equal(await page.locator("input").last().inputValue(), "40000");
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    await page.locator("#confirm").click();
    await page.getByText(/Vuelve a Claude/).waitFor();
    const result = await call("search_results", { search_id: data.search_id });
    assert.deepEqual(result.items, [
      {
        id: "101",
        title: "Model A",
        location: "Town",
        price_clp: 40000,
        url: "https://www.facebook.com/marketplace/item/101/",
      },
    ]);
    assert.deepEqual(requests, []);
  },
);
