import assert from "node:assert/strict";
import test from "node:test";
import { fetchSource } from "../lib/sources/dispatch.ts";
import { loadAllSources } from "../lib/sources/registry.ts";

const source = loadAllSources().find((s) => s.id === "aave-usdc-base");
const reserve = {
  chainId: 8453, symbol: "USDC", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  active: true, paused: false, frozen: false, borrowEnabled: true,
  apy: 0, variableBorrowApr: 4.125,
};

test("Aave is opt-in and preserves percent units, zero and source time", async (t) => {
  assert.equal(source.enabled, false);
  const observedAt = Date.now() - 30_000;
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, source.url);
    return Response.json({ state: "available", observedAt, data: reserve });
  });
  const articles = await fetchSource(source);
  assert.equal(articles.length, 1);
  const [item] = articles;
  assert.equal(item.sourceId, source.id);
  assert.equal(item.category, "finance");
  assert.equal(item.publishedAt.getTime(), observedAt);
  assert.match(item.title, /0\.00% supply APY, 4\.13% variable borrow APR/);
  assert.equal(item.url, "https://www.bitpont.com/earn/base/aave/usdc/");
});

test("skip unavailable, stale, disabled or mismatched markets and malformed rates", async (t) => {
  const valid = { state: "available", observedAt: Date.now(), data: reserve };
  let response;
  t.mock.method(globalThis, "fetch", async () => response);
  for (const change of [
    { state: "unavailable" }, { partial: true }, { stale: true },
    { observedAt: Date.now() - 16 * 60_000 }, { observedAt: Date.now() + 120_000 },
    ...[{ chainId: 1 }, { asset: "other" }, { symbol: "DAI" }, { active: false },
      { paused: true }, { frozen: true }, { borrowEnabled: false },
      { apy: "3.5" }, { variableBorrowApr: null }].map((fields) => ({ data: { ...reserve, ...fields } })),
  ]) {
    response = Response.json({ ...valid, ...change });
    await assert.rejects(fetchSource(source), /Aave USDC reserve/);
  }
  response = new Response(null, { status: 429 });
  await assert.rejects(fetchSource(source), /HTTP 429/);
});
