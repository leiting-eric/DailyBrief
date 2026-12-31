import type { RawArticle, SourceDef } from "./types";

const BASE_USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const MAX_AGE_MS = 15 * 60_000;

function isRate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export async function fetchAaveReserve(source: SourceDef): Promise<RawArticle[]> {
  const res = await fetch(source.url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Aave reserve HTTP ${res.status}`);
  const snapshot = await res.json();
  if (!isRecord(snapshot) || !isRecord(snapshot.data) || typeof snapshot.observedAt !== "number") {
    throw new Error("Malformed Aave USDC reserve response");
  }
  const { data, observedAt: time } = snapshot;
  const age = Date.now() - time;
  if (
    snapshot.state !== "available" || snapshot.stale || snapshot.partial ||
    !Number.isSafeInteger(time) || age < -60_000 || age > MAX_AGE_MS ||
    data.chainId !== 8453 || data.symbol !== "USDC" ||
    typeof data.asset !== "string" || data.asset.toLowerCase() !== BASE_USDC ||
    data.active !== true || data.paused !== false || data.frozen !== false ||
    data.borrowEnabled !== true || !isRate(data.apy) || !isRate(data.variableBorrowApr)
  ) {
    throw new Error("Missing, stale or unavailable Aave USDC reserve on Base");
  }

  // Both fields already use percentage points. Preserve the observation time in archives.
  const publishedAt = new Date(time);
  return [{
    sourceId: source.id,
    category: source.category,
    title: `Aave V3 USDC on Base — ${data.apy.toFixed(2)}% supply APY, ${data.variableBorrowApr.toFixed(2)}% variable borrow APR`,
    url: "https://www.bitpont.com/earn/base/aave/usdc/",
    publishedAt,
    excerpt: `Reserve snapshot observed at ${publishedAt.toISOString()}. Both rates can change.`,
  }];
}
