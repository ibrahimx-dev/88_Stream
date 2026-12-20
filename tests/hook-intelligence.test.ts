import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeAllHooks,
  analyzeBrandHookPerformance,
  getEffective3sRetention,
  getLowestPerformingHooks,
  getTopPerformingHooks,
  type HookReelInput,
} from "../lib/hook-intelligence.ts";

function makeReel(overrides: Partial<HookReelInput> & { id: string }): HookReelInput {
  return {
    instagram_media_id: `ig_${overrides.id}`,
    permalink: `https://www.instagram.com/reel/${overrides.id}/`,
    thumbnail_url: null,
    caption: `Hook test ${overrides.id}`,
    published_at: "2026-12-01T10:00:00.000Z",
    duration_seconds: null,
    brand_account_id: "b1",
    brand_name: "Milkymist",
    instagram_handle: "@milkymistdairy",
    influencer_channel_id: null,
    influencer_handle: null,
    influencer_display_name: null,
    campaign_id: null,
    campaign_name: null,
    views: 5000,
    reach: 3500,
    likes: 200,
    comments: 10,
    shares: 15,
    skip_rate_pct: null,
    retention_3s_pct: null,
    retention_5s_pct: null,
    retention_10s_pct: null,
    avg_watch_time_ms: null,
    total_view_time_ms: null,
    completion_rate_pct: null,
    saved: null,
    total_interactions: null,
    recorded_at: "2026-12-10T10:00:00.000Z",
    ...overrides,
  };
}

const REF_NOW = new Date("2026-12-19T12:00:00.000Z");

test("1. Computes 3s retention from skip_rate_pct and normalizes weights when 5s/10s are null", () => {
  const reel = makeReel({
    id: "r1",
    skip_rate_pct: 22.5,
    avg_watch_time_ms: 9000,
    duration_seconds: 15,
  });

  assert.equal(getEffective3sRetention(reel), 77.5);
  const { analyzed } = analyzeAllHooks([reel], undefined, REF_NOW);
  const item = analyzed[0];

  assert.equal(item.classification, "Top Performing");
  assert.equal(item.recommendation, "REUSE HOOK");
  assert.equal(item.confidence, "Medium"); // 2 components (3s + watch)
  assert.equal(item.watch_normalization, "duration");
  assert.equal(item.weights_used.retention_3s, 75); // 30 / (30 + 10)
  assert.equal(item.weights_used.watch_duration, 25); // 10 / (30 + 10)
});

test("2. Missing retention metrics return Insufficient Data instead of 0", () => {
  const reel = makeReel({ id: "missing" });
  const { analyzed } = analyzeAllHooks([reel], undefined, REF_NOW);

  assert.equal(analyzed[0].hook_score, null);
  assert.equal(analyzed[0].classification, "Insufficient Data");
  assert.equal(analyzed[0].recommendation, "INSUFFICIENT DATA");
  assert.equal(analyzed[0].confidence, "None");
});

test("3. Too-new or low-view Reels always receive INSUFFICIENT DATA recommendation", () => {
  const youngReel = makeReel({
    id: "young",
    published_at: "2026-12-17T10:00:00.000Z", // 2 days old
    skip_rate_pct: 15,
    avg_watch_time_ms: 10000,
  });
  const lowViewReel = makeReel({
    id: "low_views",
    views: 40,
    skip_rate_pct: 15,
    avg_watch_time_ms: 10000,
  });

  const { analyzed } = analyzeAllHooks([youngReel, lowViewReel], undefined, REF_NOW);
  assert.equal(analyzed[0].recommendation, "INSUFFICIENT DATA");
  assert.equal(analyzed[1].recommendation, "INSUFFICIENT DATA");
});

test("4. Classifies Top, Mid, and Lowest hooks and detects biggest drop-off", () => {
  const top = makeReel({
    id: "top",
    retention_3s_pct: 84,
    retention_5s_pct: 76,
    retention_10s_pct: 68,
    avg_watch_time_ms: 12000,
    duration_seconds: 15,
  });
  const mid = makeReel({
    id: "mid",
    retention_3s_pct: 75,
    retention_5s_pct: 52,
    retention_10s_pct: 32,
    avg_watch_time_ms: 6000,
    duration_seconds: 15,
  });
  const low = makeReel({
    id: "low",
    retention_3s_pct: 25,
    retention_5s_pct: 18,
    retention_10s_pct: 10,
    avg_watch_time_ms: 2000,
    duration_seconds: 15,
  });

  const { analyzed } = analyzeAllHooks([top, mid, low], undefined, REF_NOW);
  const byId = new Map(analyzed.map((a) => [a.reel.id, a]));

  assert.equal(byId.get("top")?.classification, "Top Performing");
  assert.equal(byId.get("top")?.recommendation, "REUSE HOOK");
  assert.equal(byId.get("top")?.confidence, "High");

  assert.equal(byId.get("mid")?.classification, "Mid Performing");
  assert.equal(byId.get("mid")?.recommendation, "TEST / MODIFY HOOK");
  assert.equal(byId.get("mid")?.biggest_dropoff?.from_label, "0s (Start)");
  assert.equal(byId.get("mid")?.biggest_dropoff?.to_label, "3s");

  assert.equal(byId.get("low")?.classification, "Lowest Performing");
  assert.equal(byId.get("low")?.recommendation, "DO NOT REUSE");

  assert.equal(getTopPerformingHooks(analyzed).length, 1);
  assert.equal(getLowestPerformingHooks(analyzed).length, 1);
});

test("5. Brand-wise Hook Intelligence aggregates averages and reuse %", () => {
  const reels = [
    makeReel({ id: "b1_1", brand_account_id: "b1", skip_rate_pct: 20, avg_watch_time_ms: 9000, duration_seconds: 12 }),
    makeReel({ id: "b1_2", brand_account_id: "b1", skip_rate_pct: 70, avg_watch_time_ms: 2000, duration_seconds: 12 }),
  ];

  const summaries = analyzeBrandHookPerformance(
    [{ id: "b1", brand_name: "Milkymist", instagram_handle: "@milkymistdairy" }],
    reels,
    undefined,
    REF_NOW
  );

  assert.equal(summaries[0].total_reels, 2);
  assert.equal(summaries[0].analyzed_reels, 2);
  assert.equal(summaries[0].avg_retention_3s_pct, 55); // (80 + 30) / 2
  assert.equal(summaries[0].reuse_recommended_pct, 50); // 1 of 2
});
