import type { EnrichedReel, ReelCategory } from "./supabase.js";

export type ReelQuadrant =
  | "Top Performer"
  | "Engagement Gap"
  | "Hidden Potential"
  | "Underperformer"
  | "Insufficient Data";

export const VALID_CATEGORIES: ReelCategory[] = [
  "Entertainment",
  "Education",
  "Lifestyle",
  "Product Promotion",
  "Comedy",
  "Behind the Scenes",
  "Festive",
  "Offer",
  "Recipe",
  "Other",
];

export interface IntelligenceBaseline {
  median_reach: number | null;
  median_likes: number | null;
  median_engagement_rate_pct: number | null;
  group_median_engagement_rate_pct: Record<string, number | null>;
  eligible_reels_count: number;
  excluded_young_reels_count: number;
  insufficient_data_reels_count: number;
}

export interface ClassifiedReel {
  id: string;
  instagram_media_id: string;
  brand_name: string | null;
  influencer_handle: string | null;
  campaign_name: string | null;
  category: ReelCategory | null;
  category_source: "manual" | "ai" | null;
  category_status: "unassigned" | "suggested" | "approved";
  published_at: string;
  age_days: number;
  permalink: string | null;
  caption: string | null;
  metrics: {
    views: number | null;
    reach: number | null;
    likes: number | null;
    comments: number | null;
    shares: number | null;
    engagement_rate_pct: number | null;
    recorded_at: string | null;
  };
  group: ReelQuadrant;
  low_er_flag: boolean;
  reason: string;
  why_performed_this_way: string;
  suggested_next_steps: string;
}

export function computeMedian(values: Array<number | null | undefined>): number | null {
  const valid = values
    .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v))
    .sort((a, b) => a - b);

  if (valid.length === 0) return null;
  const mid = Math.floor(valid.length / 2);
  const raw =
    valid.length % 2 === 0 ? (valid[mid - 1] + valid[mid]) / 2 : valid[mid];
  return Math.round(raw * 100) / 100;
}

export function computeAverage(values: Array<number | null | undefined>): number | null {
  const valid = values.filter(
    (v): v is number => v !== null && v !== undefined && Number.isFinite(v)
  );
  if (valid.length === 0) return null;
  const sum = valid.reduce((acc, v) => acc + v, 0);
  return Math.round((sum / valid.length) * 100) / 100;
}

export function computeReelEngagementRatePct(reel: EnrichedReel): number | null {
  const reach = reel.metrics.reach;
  if (reach === null || reach <= 0) return null;
  const likes = reel.metrics.likes;
  const comments = reel.metrics.comments;
  const shares = reel.metrics.shares;

  if (likes === null && comments === null && shares === null) {
    return null;
  }

  const interactions = (likes ?? 0) + (comments ?? 0) + (shares ?? 0);
  return Math.round((interactions / reach) * 10000) / 100;
}

export function filterReelsByAge(
  reels: EnrichedReel[],
  minAgeDays: number,
  referenceNow: Date = new Date()
): {
  eligible: Array<{ reel: EnrichedReel; ageDays: number }>;
  excludedYoungCount: number;
} {
  const nowMs = referenceNow.getTime();
  const minAgeMs = Math.max(0, minAgeDays) * 86_400_000;
  const eligible: Array<{ reel: EnrichedReel; ageDays: number }> = [];
  let excludedYoungCount = 0;

  for (const reel of reels) {
    const pubMs = new Date(reel.published_at).getTime();
    const ageMs = Math.max(0, nowMs - pubMs);
    const ageDays = Math.round((ageMs / 86_400_000) * 10) / 10;

    if (ageMs < minAgeMs) {
      excludedYoungCount += 1;
      continue;
    }
    eligible.push({ reel, ageDays });
  }

  return { eligible, excludedYoungCount };
}

function buildReasonAndNextSteps(params: {
  group: ReelQuadrant;
  reach: number | null;
  likes: number | null;
  medianReach: number | null;
  medianLikes: number | null;
  erPct: number | null;
  groupMedianErPct: number | null;
  lowErFlag: boolean;
}): { reason: string; suggested_next_steps: string } {
  const {
    group,
    reach,
    likes,
    medianReach,
    medianLikes,
    erPct,
    groupMedianErPct,
    lowErFlag,
  } = params;

  if (group === "Insufficient Data") {
    return {
      reason: "Missing reach or likes snapshot (null, not 0); cannot classify reliably.",
      suggested_next_steps:
        "Wait for the next Meta Insights sync or run a manual metrics sync for this Reel.",
    };
  }

  const baseDesc = `Reach (${reach}) vs baseline (${medianReach}), Likes (${likes}) vs baseline (${medianLikes}).`;
  const erNote = lowErFlag
    ? ` Flagged: engagement rate (${erPct}%) is well below group median (${groupMedianErPct}%).`
    : "";

  switch (group) {
    case "Top Performer":
      return {
        reason: `Both reach and likes are at or above the period baseline. ${baseDesc}${erNote}`,
        suggested_next_steps: lowErFlag
          ? "Strong reach & likes, but comments/shares lag behind peers — test a clearer comment/share CTA."
          : "Replicate this hook, format, and pacing in upcoming Reels.",
      };
    case "Engagement Gap":
      return {
        reason: `High reach (above baseline) but low likes (below baseline). ${baseDesc}${erNote}`,
        suggested_next_steps:
          "Distribution is working, but viewers aren't liking — review the mid-video payoff and add a stronger engagement CTA.",
      };
    case "Hidden Potential":
      return {
        reason: `Low reach (below baseline) but strong likes (above baseline). ${baseDesc}${erNote}`,
        suggested_next_steps:
          "Viewers who saw it liked it — improve the opening 2-second hook, cover/thumbnail, or boost/re-share to expand reach.",
      };
    case "Underperformer":
      return {
        reason: `Both reach and likes are below the period baseline. ${baseDesc}${erNote}`,
        suggested_next_steps:
          "Review hook, topic relevance, and posting timing; avoid repeating this format without changes.",
      };
  }
}

function buildWhyPerformedThisWay(params: {
  reel: EnrichedReel;
  group: ReelQuadrant;
  erPct: number | null;
  medianReach: number | null;
  medianLikes: number | null;
  medianViews: number | null;
  medianShares: number | null;
  medianComments: number | null;
  groupMedianErPct: number | null;
  lowErFlag: boolean;
  influencerMedianReach: number | null;
}): string {
  const {
    reel,
    group,
    erPct,
    medianReach,
    medianLikes,
    medianViews,
    medianShares,
    medianComments,
    groupMedianErPct,
    lowErFlag,
    influencerMedianReach,
  } = params;

  const reach = reel.metrics.reach;
  const likes = reel.metrics.likes;
  const views = reel.metrics.views;
  const shares = reel.metrics.shares;
  const comments = reel.metrics.comments;

  if (
    group === "Insufficient Data" ||
    reach === null ||
    likes === null ||
    medianReach === null ||
    medianLikes === null
  ) {
    return "Not enough data to identify a likely reason.";
  }

  // Observed metric & content signals (data-supported facts only)
  const observations: string[] = [];
  const caption = (reel.caption ?? "").trim();
  const hasCta = /\b(comment|share|tag|dm|link|save|click|offer|discount|shop)\b/i.test(caption);
  const hasQuestion = caption.includes("?");
  const highShares =
    shares !== null && medianShares !== null && medianShares > 0 && shares >= medianShares * 1.5;
  const highComments =
    comments !== null && medianComments !== null && medianComments > 0 && comments >= medianComments * 1.5;
  const highViews =
    views !== null && medianViews !== null && views >= medianViews;

  if (reel.category && reel.category_status === "approved") {
    observations.push(`categorized as ${reel.category}`);
  }
  if (highShares && highComments) {
    observations.push("both shares and comments exceeded the period median");
  } else if (highShares) {
    observations.push(`shares (${shares}) were well above the median (${medianShares})`);
  } else if (highComments) {
    observations.push(`comments (${comments}) were well above the median (${medianComments})`);
  } else if (lowErFlag && erPct !== null && groupMedianErPct !== null) {
    observations.push(
      `engagement rate (${erPct}%) trailed the ${group} median (${groupMedianErPct}%)`
    );
  }

  if (
    influencerMedianReach !== null &&
    influencerMedianReach > 0 &&
    reach < influencerMedianReach * 0.7
  ) {
    observations.push("reach was below this influencer's own historical median");
  } else if (hasCta || hasQuestion) {
    observations.push("the caption includes an engagement prompt");
  } else if (!caption) {
    observations.push("the Reel has no caption");
  }

  const contextClause =
    observations.length > 0 ? ` (${observations.slice(0, 2).join("; ")})` : "";

  switch (group) {
    case "Top Performer":
      if (lowErFlag) {
        return `Reach and likes both beat the baseline${contextClause}, though overall engagement rate lagged peers. This may indicate strong initial appeal with room for a clearer comment or share prompt.`;
      }
      return `Reach (${reach}) and likes (${likes}) both exceeded the comparison median${contextClause}. This may indicate strong audience appeal and an effective hook-to-payoff structure.`;

    case "Engagement Gap":
      return `Reach (${reach}) was above the comparison median (${medianReach}), while likes (${likes}) stayed below (${medianLikes})${contextClause}. This may indicate that the Reel attracted visibility without generating equally strong viewer engagement.`;

    case "Hidden Potential":
      return `Likes (${likes}) exceeded the baseline (${medianLikes}) despite reach (${reach}) remaining below (${medianReach})${contextClause}. This suggests strong resonance with the audience it reached and potential for wider distribution with a stronger opening hook.`;

    case "Underperformer":
      if (highViews) {
        return `Views (${views}) met the period median, but reach (${reach}) and likes (${likes}) fell below baseline${contextClause}. This may indicate repeat views from a narrow audience rather than broader discovery.`;
      }
      return `Both reach (${reach}) and likes (${likes}) fell below the comparison median${contextClause}. This may indicate that the topic or opening hook struggled to capture attention in the feed.`;
  }
}

export function classifyReels(
  reels: EnrichedReel[],
  options?: { minAgeDays?: number; referenceNow?: Date }
): {
  baseline: IntelligenceBaseline;
  reliability_warning: string | null;
  classified: ClassifiedReel[];
  group_counts: Record<ReelQuadrant, number>;
} {
  const minAgeDays = options?.minAgeDays ?? 7;
  const referenceNow = options?.referenceNow ?? new Date();
  const { eligible, excludedYoungCount } = filterReelsByAge(
    reels,
    minAgeDays,
    referenceNow
  );

  const validMetrics = eligible.filter(
    ({ reel }) => reel.metrics.reach !== null && reel.metrics.likes !== null
  );
  const insufficientCount = eligible.length - validMetrics.length;

  const medianReach = computeMedian(validMetrics.map((x) => x.reel.metrics.reach));
  const medianLikes = computeMedian(validMetrics.map((x) => x.reel.metrics.likes));
  const medianViews = computeMedian(validMetrics.map((x) => x.reel.metrics.views));
  const medianShares = computeMedian(validMetrics.map((x) => x.reel.metrics.shares));
  const medianComments = computeMedian(validMetrics.map((x) => x.reel.metrics.comments));
  const overallMedianEr = computeMedian(
    validMetrics.map((x) => computeReelEngagementRatePct(x.reel))
  );

  // Per-influencer historical median reach (when influencer_handle is present)
  const reachesByInf = new Map<string, number[]>();
  for (const { reel } of validMetrics) {
    if (!reel.influencer_handle || reel.metrics.reach === null) continue;
    const list = reachesByInf.get(reel.influencer_handle) ?? [];
    list.push(reel.metrics.reach);
    reachesByInf.set(reel.influencer_handle, list);
  }
  const infMedianReach = new Map<string, number | null>();
  for (const [handle, vals] of reachesByInf.entries()) {
    infMedianReach.set(handle, vals.length >= 2 ? computeMedian(vals) : null);
  }

  // First pass: assign quadrant
  const initial = eligible.map(({ reel, ageDays }) => {
    const reach = reel.metrics.reach;
    const likes = reel.metrics.likes;
    const erPct = computeReelEngagementRatePct(reel);

    let group: ReelQuadrant = "Insufficient Data";
    if (
      reach !== null &&
      likes !== null &&
      medianReach !== null &&
      medianLikes !== null
    ) {
      const highReach = reach >= medianReach;
      const highLikes = likes >= medianLikes;
      if (highReach && highLikes) group = "Top Performer";
      else if (highReach && !highLikes) group = "Engagement Gap";
      else if (!highReach && highLikes) group = "Hidden Potential";
      else group = "Underperformer";
    }

    return { reel, ageDays, erPct, group };
  });

  // Compute median engagement rate per quadrant
  const groupMedians: Record<string, number | null> = {};
  const quadrants: ReelQuadrant[] = [
    "Top Performer",
    "Engagement Gap",
    "Hidden Potential",
    "Underperformer",
  ];
  for (const q of quadrants) {
    groupMedians[q] = computeMedian(
      initial.filter((x) => x.group === q).map((x) => x.erPct)
    );
  }

  const groupCounts: Record<ReelQuadrant, number> = {
    "Top Performer": 0,
    "Engagement Gap": 0,
    "Hidden Potential": 0,
    Underperformer: 0,
    "Insufficient Data": 0,
  };

  // Second pass: flag low engagement rate relative to group median (< 70% of group median)
  const classified: ClassifiedReel[] = initial.map(
    ({ reel, ageDays, erPct, group }) => {
      groupCounts[group] += 1;
      const gMed = groupMedians[group] ?? null;
      const lowErFlag =
        erPct !== null && gMed !== null && gMed > 0 && erPct < gMed * 0.7;

      const { reason, suggested_next_steps } = buildReasonAndNextSteps({
        group,
        reach: reel.metrics.reach,
        likes: reel.metrics.likes,
        medianReach,
        medianLikes,
        erPct,
        groupMedianErPct: gMed,
        lowErFlag,
      });

      const why_performed_this_way = buildWhyPerformedThisWay({
        reel,
        group,
        erPct,
        medianReach,
        medianLikes,
        medianViews,
        medianShares,
        medianComments,
        groupMedianErPct: gMed,
        lowErFlag,
        influencerMedianReach: reel.influencer_handle
          ? (infMedianReach.get(reel.influencer_handle) ?? null)
          : null,
      });

      return {
        id: reel.id,
        instagram_media_id: reel.instagram_media_id,
        brand_name: reel.brand_name,
        influencer_handle: reel.influencer_handle,
        campaign_name: reel.campaign_name,
        category: reel.category,
        category_source: reel.category_source,
        category_status: reel.category_status,
        published_at: reel.published_at,
        age_days: ageDays,
        permalink: reel.permalink,
        caption: reel.caption ? reel.caption.slice(0, 200) : null,
        metrics: {
          views: reel.metrics.views,
          reach: reel.metrics.reach,
          likes: reel.metrics.likes,
          comments: reel.metrics.comments,
          shares: reel.metrics.shares,
          engagement_rate_pct: erPct,
          recorded_at: reel.metrics.recorded_at,
        },
        group,
        low_er_flag: lowErFlag,
        reason,
        why_performed_this_way,
        suggested_next_steps,
      };
    }
  );

  const reliabilityWarning =
    validMetrics.length < 5
      ? `Only ${validMetrics.length} eligible Reel(s) with metrics in this period (fewer than 5). Median baseline and quadrant classification may not be reliable.`
      : null;

  return {
    baseline: {
      median_reach: medianReach,
      median_likes: medianLikes,
      median_engagement_rate_pct: overallMedianEr,
      group_median_engagement_rate_pct: groupMedians,
      eligible_reels_count: eligible.length,
      excluded_young_reels_count: excludedYoungCount,
      insufficient_data_reels_count: insufficientCount,
    },
    reliability_warning: reliabilityWarning,
    classified,
    group_counts: groupCounts,
  };
}

export function analyzeCategories(
  classified: ClassifiedReel[],
  baseline: IntelligenceBaseline,
  includeSuggested: boolean = false
) {
  let unreviewedSuggestedCount = 0;
  let unassignedCount = 0;

  const eligibleForCategory = classified.filter((r) => {
    if (!r.category || r.category_status === "unassigned") {
      unassignedCount += 1;
      return false;
    }
    if (r.category_status === "suggested") {
      unreviewedSuggestedCount += 1;
      return includeSuggested;
    }
    return r.category_status === "approved";
  });

  const byCat = new Map<string, ClassifiedReel[]>();
  for (const r of eligibleForCategory) {
    const key = r.category!;
    const list = byCat.get(key) ?? [];
    list.push(r);
    byCat.set(key, list);
  }

  const categories = Array.from(byCat.entries()).map(([category, items]) => {
    const avgReach = computeAverage(items.map((i) => i.metrics.reach));
    const avgLikes = computeAverage(items.map((i) => i.metrics.likes));
    const avgEr = computeAverage(items.map((i) => i.metrics.engagement_rate_pct));

    const reachVsMedianPct =
      avgReach !== null &&
      baseline.median_reach !== null &&
      baseline.median_reach > 0
        ? Math.round(((avgReach - baseline.median_reach) / baseline.median_reach) * 10000) / 100
        : null;

    const likesVsMedianPct =
      avgLikes !== null &&
      baseline.median_likes !== null &&
      baseline.median_likes > 0
        ? Math.round(((avgLikes - baseline.median_likes) / baseline.median_likes) * 10000) / 100
        : null;

    let pattern = "Balanced";
    let insight = "Performs close to baseline across reach and likes.";
    let suggestedNextSteps = "Maintain current cadence and monitor monthly trends.";

    if (
      avgReach !== null &&
      avgLikes !== null &&
      baseline.median_reach !== null &&
      baseline.median_likes !== null
    ) {
      const highR = avgReach >= baseline.median_reach;
      const highL = avgLikes >= baseline.median_likes;
      if (highR && highL) {
        pattern = "High Reach + High Engagement";
        insight = `${category} outperforms baseline on both reach and likes.`;
        suggestedNextSteps = `Prioritize ${category} in next month's content calendar.`;
      } else if (highR && !highL) {
        pattern = "High Reach + Low Engagement";
        insight = `${category} has high reach (${avgReach}) but low likes (${avgLikes}) relative to baseline.`;
        suggestedNextSteps = `Review the hooks and mid-video CTAs in ${category} Reels.`;
      } else if (!highR && highL) {
        pattern = "Low Reach + High Engagement";
        insight = `${category} has low reach (${avgReach}) but strong likes (${avgLikes}) relative to baseline.`;
        suggestedNextSteps = `Test stronger opening hooks, cover frames, or paid boosting for ${category}.`;
      } else {
        pattern = "Low Reach + Low Engagement";
        insight = `${category} trails baseline on both reach and likes.`;
        suggestedNextSteps = `Rework the format or reduce frequency for ${category}.`;
      }
    }

    return {
      category,
      reel_count: items.length,
      avg_reach: avgReach,
      avg_likes: avgLikes,
      avg_engagement_rate_pct: avgEr,
      reach_vs_median_pct: reachVsMedianPct,
      likes_vs_median_pct: likesVsMedianPct,
      pattern,
      insight,
      suggested_next_steps: suggestedNextSteps,
    };
  });

  return {
    categorized_reels_count: eligibleForCategory.length,
    unreviewed_suggested_count: unreviewedSuggestedCount,
    unassigned_count: unassignedCount,
    categories,
  };
}

export function computeMonthlyTrends(
  reels: EnrichedReel[],
  months: number,
  minAgeDays: number,
  referenceNow: Date = new Date()
) {
  const byMonth = new Map<string, EnrichedReel[]>();
  for (const r of reels) {
    const ym = r.published_at.slice(0, 7); // YYYY-MM
    const list = byMonth.get(ym) ?? [];
    list.push(r);
    byMonth.set(ym, list);
  }

  const sortedMonths = Array.from(byMonth.keys()).sort().slice(-months);
  const series = sortedMonths.map((month) => {
    const monthReels = byMonth.get(month) ?? [];
    const res = classifyReels(monthReels, { minAgeDays, referenceNow });
    const totalClassified = res.classified.length;
    const topShare =
      totalClassified > 0
        ? Math.round((res.group_counts["Top Performer"] / totalClassified) * 10000) / 100
        : null;

    return {
      month,
      reel_count: monthReels.length,
      eligible_reels_count: res.baseline.eligible_reels_count,
      median_reach: res.baseline.median_reach,
      median_likes: res.baseline.median_likes,
      median_engagement_rate_pct: res.baseline.median_engagement_rate_pct,
      top_performer_share_pct: topShare,
      reliability_warning: res.reliability_warning,
    };
  });

  let trendDirection: "improving" | "declining" | "stable" | "insufficient_data" =
    "insufficient_data";

  const validPoints = series.filter((s) => s.median_reach !== null);
  if (validPoints.length >= 2) {
    const first = validPoints[0];
    const last = validPoints[validPoints.length - 1];
    const reachChange =
      first.median_reach! > 0
        ? (last.median_reach! - first.median_reach!) / first.median_reach!
        : 0;
    if (reachChange >= 0.1) trendDirection = "improving";
    else if (reachChange <= -0.1) trendDirection = "declining";
    else trendDirection = "stable";
  }

  return {
    months_analyzed: series.length,
    trend_direction: trendDirection,
    series,
  };
}
