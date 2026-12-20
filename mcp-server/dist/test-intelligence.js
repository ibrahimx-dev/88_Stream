import assert from "node:assert/strict";
import test from "node:test";
import { analyzeCategories, classifyReels, computeMedian, filterReelsByAge, } from "./intelligence.js";
function makeReel(overrides) {
    return {
        id: overrides.id,
        instagram_media_id: `ig_${overrides.id}`,
        permalink: `https://www.instagram.com/reel/${overrides.id}/`,
        thumbnail_url: null,
        caption: `Caption ${overrides.id}`,
        media_product_type: "REELS",
        is_shared_to_feed: true,
        approval_status: "approved",
        published_at: overrides.published_at ?? "2026-12-01T10:00:00.000Z",
        brand_account_id: "brand-1",
        brand_name: "Milkymist",
        instagram_handle: "@milkymistdairy",
        influencer_channel_id: null,
        influencer_handle: null,
        influencer_display_name: null,
        campaign_id: null,
        campaign_name: null,
        campaign_tag: null,
        category: overrides.category ?? null,
        category_source: overrides.category_source ?? null,
        category_status: overrides.category_status ?? "unassigned",
        has_metrics_snapshot: overrides.reach !== null || overrides.likes !== null,
        metrics: {
            views: 1000,
            reach: overrides.reach,
            likes: overrides.likes,
            comments: overrides.comments ?? 5,
            shares: overrides.shares ?? 2,
            reshares: null,
            saves: null,
            recorded_at: "2026-12-10T10:00:00.000Z",
            metric_availability: {},
        },
    };
}
const REF_NOW = new Date("2026-12-19T12:00:00.000Z");
test("1. Median baseline ignores null values and handles even/odd counts", () => {
    assert.equal(computeMedian([100, 300, 500]), 300);
    assert.equal(computeMedian([100, 200, 400, 500]), 300);
    assert.equal(computeMedian([null, 100, null, 500]), 300);
    assert.equal(computeMedian([null, null]), null);
});
test("2. Quadrant classification assigns all 4 quadrants + Insufficient Data + low_er_flag", () => {
    // 5 Reels -> median reach = 1000, median likes = 100
    const reels = [
        makeReel({ id: "top1", reach: 5000, likes: 500, comments: 100, shares: 50 }), // ER = 13%
        makeReel({ id: "top2", reach: 5000, likes: 120, comments: 0, shares: 0 }), // ER = 2.4% (< 0.7 * 7.7% -> flagged!)
        makeReel({ id: "gap1", reach: 2000, likes: 40 }), // Engagement Gap (reach >= 1000, likes < 100)
        makeReel({ id: "hid1", reach: 500, likes: 200 }), // Hidden Potential (reach < 1000, likes >= 100)
        makeReel({ id: "und1", reach: 200, likes: 10 }), // Underperformer (reach < 1000, likes < 100)
        makeReel({ id: "null1", reach: null, likes: null }), // Insufficient Data
    ];
    const res = classifyReels(reels, { minAgeDays: 7, referenceNow: REF_NOW });
    assert.equal(res.baseline.median_reach, 2000);
    assert.equal(res.baseline.median_likes, 120);
    assert.equal(res.reliability_warning, null); // 5 valid Reels -> no warning
    const byId = new Map(res.classified.map((r) => [r.id, r]));
    assert.equal(byId.get("top1")?.group, "Top Performer");
    assert.equal(byId.get("top1")?.low_er_flag, false);
    assert.equal(byId.get("top2")?.group, "Top Performer");
    assert.equal(byId.get("top2")?.low_er_flag, true);
    assert.equal(byId.get("gap1")?.group, "Engagement Gap");
    assert.equal(byId.get("hid1")?.group, "Hidden Potential");
    assert.equal(byId.get("und1")?.group, "Underperformer");
    assert.equal(byId.get("null1")?.group, "Insufficient Data");
});
test("3. Age normalization excludes Reels younger than min_age_days", () => {
    const reels = [
        makeReel({ id: "old", reach: 1000, likes: 100, published_at: "2026-12-01T00:00:00.000Z" }), // 18 days old
        makeReel({ id: "young", reach: 9999, likes: 999, published_at: "2026-12-17T00:00:00.000Z" }), // 2.5 days old
    ];
    const filtered7 = filterReelsByAge(reels, 7, REF_NOW);
    assert.equal(filtered7.eligible.length, 1);
    assert.equal(filtered7.excludedYoungCount, 1);
    assert.equal(filtered7.eligible[0].reel.id, "old");
    const filtered0 = filterReelsByAge(reels, 0, REF_NOW);
    assert.equal(filtered0.eligible.length, 2);
    assert.equal(filtered0.excludedYoungCount, 0);
});
test("4. Reliability warning appears when fewer than 5 Reels are in scope", () => {
    const reels = [
        makeReel({ id: "r1", reach: 1000, likes: 100 }),
        makeReel({ id: "r2", reach: 2000, likes: 200 }),
    ];
    const res = classifyReels(reels, { minAgeDays: 7, referenceNow: REF_NOW });
    assert.ok(res.reliability_warning?.includes("fewer than 5"));
});
test("5. Category Intelligence excludes unreviewed AI-suggested categories by default", () => {
    const reels = [
        makeReel({
            id: "c1",
            reach: 3000,
            likes: 20,
            category: "Behind the Scenes",
            category_source: "manual",
            category_status: "approved",
        }),
        makeReel({
            id: "c2",
            reach: 500,
            likes: 250,
            category: "Recipe",
            category_source: "ai",
            category_status: "suggested",
        }),
    ];
    const classified = classifyReels(reels, { minAgeDays: 7, referenceNow: REF_NOW });
    const catExcluded = analyzeCategories(classified.classified, classified.baseline, false);
    assert.equal(catExcluded.categorized_reels_count, 1);
    assert.equal(catExcluded.unreviewed_suggested_count, 1);
    assert.equal(catExcluded.categories[0].category, "Behind the Scenes");
    assert.equal(catExcluded.categories[0].pattern, "High Reach + Low Engagement");
    const catIncluded = analyzeCategories(classified.classified, classified.baseline, true);
    assert.equal(catIncluded.categorized_reels_count, 2);
});
test("6. Why this Reel performed this way distinguishes data vs assumptions and handles insufficient data", () => {
    const reels = [
        makeReel({
            id: "top_shares",
            reach: 5000,
            likes: 400,
            shares: 100,
            comments: 40,
            category: "Recipe",
            category_source: "manual",
            category_status: "approved",
        }),
        makeReel({ id: "gap", reach: 3000, likes: 30, shares: 1, comments: 1 }),
        makeReel({ id: "hid", reach: 400, likes: 300, shares: 2, comments: 2 }),
        makeReel({ id: "und", reach: 200, likes: 10, shares: 0, comments: 0 }),
        makeReel({ id: "missing", reach: null, likes: null }),
    ];
    const res = classifyReels(reels, { minAgeDays: 7, referenceNow: REF_NOW });
    const byId = new Map(res.classified.map((r) => [r.id, r]));
    assert.ok(byId.get("top_shares")?.why_performed_this_way.includes("Recipe"));
    assert.ok(byId.get("top_shares")?.why_performed_this_way.includes("may indicate"));
    assert.ok(byId.get("gap")?.why_performed_this_way.includes("visibility without"));
    assert.ok(byId.get("hid")?.why_performed_this_way.includes("suggests"));
    assert.equal(byId.get("missing")?.why_performed_this_way, "Not enough data to identify a likely reason.");
});
//# sourceMappingURL=test-intelligence.js.map