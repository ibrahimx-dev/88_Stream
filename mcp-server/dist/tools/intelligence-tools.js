import { z } from "zod";
import { jsonToolResult } from "../analytics.js";
import { analyzeCategories, classifyReels, computeAverage, computeMedian, computeMonthlyTrends, computeReelEngagementRatePct, } from "../intelligence.js";
import { fetchWorkspaceReelsWithMetrics } from "../supabase.js";
async function fetchReelsForEntity(params) {
    const base = await fetchWorkspaceReelsWithMetrics({
        start_date: params.start_date,
        end_date: params.end_date,
        target_age_days: params.target_age_days,
    });
    if (!params.brand_or_influencer) {
        return { ...base, entityLabel: "All Workspace Reels" };
    }
    const q = params.brand_or_influencer.replace(/^@/, "").trim().toLowerCase();
    const matchedBrand = base.brands.find((b) => b.brand_name.toLowerCase().includes(q) ||
        b.instagram_handle.replace(/^@/, "").toLowerCase().includes(q));
    const matchedInf = base.influencers.find((i) => i.influencer_handle.replace(/^@/, "").toLowerCase().includes(q) ||
        (i.display_name ?? "").toLowerCase().includes(q));
    const filtered = base.reels.filter((r) => {
        if (matchedBrand && r.brand_account_id === matchedBrand.id)
            return true;
        if (matchedInf && r.influencer_channel_id === matchedInf.id)
            return true;
        return false;
    });
    const entityLabel = matchedBrand?.brand_name ??
        (matchedInf ? `@${matchedInf.influencer_handle}` : params.brand_or_influencer);
    return {
        ...base,
        reels: filtered,
        entityLabel,
    };
}
const BaseIntelFilterSchema = {
    brand_or_influencer: z
        .string()
        .trim()
        .min(1)
        .optional()
        .describe("Brand name/handle (e.g. 'Milkymist') or influencer handle."),
    start_date: z
        .string()
        .trim()
        .optional()
        .describe("Start date inclusive (ISO YYYY-MM-DD)."),
    end_date: z
        .string()
        .trim()
        .optional()
        .describe("End date inclusive (ISO YYYY-MM-DD)."),
    min_age_days: z
        .number()
        .int()
        .min(0)
        .max(365)
        .default(7)
        .describe("Minimum Reel age in days for fair comparison (default 7; set 0 to include all)."),
    target_age_days: z
        .number()
        .int()
        .min(1)
        .max(365)
        .optional()
        .describe("Optional target age in days to pick closest metric snapshot to published_at + N days."),
};
function registerQuadrantFilterTool(server, name, description, targetQuadrant) {
    server.registerTool(name, {
        description,
        inputSchema: {
            ...BaseIntelFilterSchema,
            limit: z.number().int().min(1).max(50).default(10),
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
    }, async (args) => {
        const { workspace, reels, entityLabel } = await fetchReelsForEntity(args);
        const analysis = classifyReels(reels, { minAgeDays: args.min_age_days });
        const matching = analysis.classified
            .filter((r) => r.group === targetQuadrant)
            .slice(0, args.limit);
        return jsonToolResult({
            workspace: workspace.name,
            entity: entityLabel,
            quadrant: targetQuadrant,
            baseline: analysis.baseline,
            age_normalization: {
                min_age_days: args.min_age_days,
                target_age_days: args.target_age_days ?? null,
            },
            reliability_warning: analysis.reliability_warning,
            matched_count: matching.length,
            reels: matching,
        });
    });
}
export function registerIntelligenceTools(server) {
    // 1. analyze_reel_performance
    server.registerTool("analyze_reel_performance", {
        description: "Classify each Reel into Top Performer, Engagement Gap, Hidden Potential, or Underperformer against its own brand/influencer median baseline, with age normalization and low-ER flagging.",
        inputSchema: {
            ...BaseIntelFilterSchema,
            limit: z.number().int().min(1).max(100).default(50),
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
    }, async (args) => {
        const { workspace, reels, entityLabel } = await fetchReelsForEntity(args);
        const analysis = classifyReels(reels, { minAgeDays: args.min_age_days });
        return jsonToolResult({
            workspace: workspace.name,
            entity: entityLabel,
            baseline: analysis.baseline,
            age_normalization: {
                min_age_days: args.min_age_days,
                target_age_days: args.target_age_days ?? null,
            },
            reliability_warning: analysis.reliability_warning,
            group_counts: analysis.group_counts,
            flagged_low_er_count: analysis.classified.filter((r) => r.low_er_flag).length,
            reels: analysis.classified.slice(0, args.limit),
        });
    });
    // 2. analyze_category_performance
    server.registerTool("analyze_category_performance", {
        description: "Analyze average reach, likes, and engagement rate by Reel category relative to entity median. Excludes unreviewed AI-suggested categories by default.",
        inputSchema: {
            ...BaseIntelFilterSchema,
            include_suggested: z
                .boolean()
                .default(false)
                .describe("Include unreviewed AI-suggested categories (default false)."),
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
    }, async (args) => {
        const { workspace, reels, entityLabel } = await fetchReelsForEntity(args);
        const analysis = classifyReels(reels, { minAgeDays: args.min_age_days });
        const catSummary = analyzeCategories(analysis.classified, analysis.baseline, args.include_suggested);
        return jsonToolResult({
            workspace: workspace.name,
            entity: entityLabel,
            baseline: analysis.baseline,
            age_normalization: {
                min_age_days: args.min_age_days,
                target_age_days: args.target_age_days ?? null,
            },
            reliability_warning: analysis.reliability_warning,
            include_suggested: args.include_suggested,
            ...catSummary,
        });
    });
    // 3. compare_performance
    server.registerTool("compare_performance", {
        description: "Compare two or more brands or influencers over the same period using median & average reach, likes, engagement rate, and quadrant distribution.",
        inputSchema: {
            entities: z
                .array(z.string().trim().min(1))
                .min(2)
                .describe("List of brand names or influencer handles to compare."),
            start_date: z.string().trim().optional(),
            end_date: z.string().trim().optional(),
            min_age_days: z.number().int().min(0).max(365).default(7),
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
    }, async (args) => {
        const results = await Promise.all(args.entities.map(async (entity) => {
            const res = await fetchReelsForEntity({
                brand_or_influencer: entity,
                start_date: args.start_date,
                end_date: args.end_date,
            });
            const analysis = classifyReels(res.reels, { minAgeDays: args.min_age_days });
            const total = analysis.classified.length;
            const pct = (count) => total > 0 ? Math.round((count / total) * 10000) / 100 : null;
            const ers = res.reels.map((r) => computeReelEngagementRatePct(r));
            return {
                entity: res.entityLabel,
                total_reels: total,
                baseline: analysis.baseline,
                reliability_warning: analysis.reliability_warning,
                averages: {
                    avg_reach: computeAverage(analysis.classified.map((r) => r.metrics.reach)),
                    avg_likes: computeAverage(analysis.classified.map((r) => r.metrics.likes)),
                    avg_engagement_rate_pct: computeAverage(ers),
                },
                medians: {
                    median_reach: analysis.baseline.median_reach,
                    median_likes: analysis.baseline.median_likes,
                    median_engagement_rate_pct: computeMedian(ers),
                },
                quadrant_share_pct: {
                    top_performer: pct(analysis.group_counts["Top Performer"]),
                    engagement_gap: pct(analysis.group_counts["Engagement Gap"]),
                    hidden_potential: pct(analysis.group_counts["Hidden Potential"]),
                    underperformer: pct(analysis.group_counts.Underperformer),
                },
            };
        }));
        return jsonToolResult({
            period: {
                start_date: args.start_date ?? null,
                end_date: args.end_date ?? null,
            },
            age_normalization: { min_age_days: args.min_age_days },
            entities: results,
        });
    });
    // 4-7. Quadrant Reel tools
    registerQuadrantFilterTool(server, "get_top_performing_reels", "Retrieve Reels classified as Top Performer (high reach and high likes vs baseline).", "Top Performer");
    registerQuadrantFilterTool(server, "get_low_engagement_reels", "Retrieve Reels classified as Engagement Gap (high reach, low likes vs baseline).", "Engagement Gap");
    registerQuadrantFilterTool(server, "get_hidden_potential_reels", "Retrieve Reels classified as Hidden Potential (low reach, high likes vs baseline).", "Hidden Potential");
    registerQuadrantFilterTool(server, "get_worst_performing_reels", "Retrieve Reels classified as Underperformer (low reach and low likes vs baseline).", "Underperformer");
    // 8. get_monthly_trends
    server.registerTool("get_monthly_trends", {
        description: "Analyze month-by-month trends in median reach, median likes, engagement rate, and Top Performer share to see if performance is improving or declining.",
        inputSchema: {
            entity: z
                .string()
                .trim()
                .min(1)
                .optional()
                .describe("Brand name or influencer handle (omit for whole workspace)."),
            months: z.number().int().min(1).max(24).default(6),
            min_age_days: z.number().int().min(0).max(365).default(7),
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
    }, async (args) => {
        const { workspace, reels, entityLabel } = await fetchReelsForEntity({
            brand_or_influencer: args.entity,
        });
        const trends = computeMonthlyTrends(reels, args.months, args.min_age_days);
        return jsonToolResult({
            workspace: workspace.name,
            entity: entityLabel,
            age_normalization: { min_age_days: args.min_age_days },
            ...trends,
        });
    });
}
//# sourceMappingURL=intelligence-tools.js.map