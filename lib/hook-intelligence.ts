/**
 * Hook Intelligence — Reusable Scoring, Classification & Recommendation Engine
 * Zero UI or MCP transport dependencies; safe for Server Components, Client Components, and future MCP tools.
 */

export type HookClassification =
  | "Top Performing"
  | "Mid Performing"
  | "Lowest Performing"
  | "Insufficient Data";

export type HookRecommendation =
  | "REUSE HOOK"
  | "TEST / MODIFY HOOK"
  | "DO NOT REUSE"
  | "INSUFFICIENT DATA";

export type HookConfidence = "High" | "Medium" | "Low" | "None";

export interface HookReelInput {
  id: string;
  instagram_media_id: string;
  permalink: string | null;
  thumbnail_url: string | null;
  caption: string | null;
  published_at: string;
  duration_seconds: number | null;
  brand_account_id: string | null;
  brand_name: string | null;
  instagram_handle: string | null;
  influencer_channel_id: string | null;
  influencer_handle: string | null;
  influencer_display_name: string | null;
  campaign_id: string | null;
  campaign_name: string | null;
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  skip_rate_pct: number | null;
  retention_3s_pct: number | null;
  retention_5s_pct: number | null;
  retention_10s_pct: number | null;
  avg_watch_time_ms: number | null;
  total_view_time_ms: number | null;
  completion_rate_pct: number | null;
  saved: number | null;
  total_interactions: number | null;
  recorded_at: string | null;
}

export interface HookScoringConfig {
  weights: {
    retention_3s: number;
    retention_5s: number;
    retention_10s: number;
    watch_duration: number;
    completion_rate: number;
  };
  topThreshold: number;
  midThreshold: number;
  minViewsForRecommendation: number;
  minAgeDaysForRecommendation: number;
  minBaselineReels: number;
}

export const DEFAULT_HOOK_CONFIG: HookScoringConfig = {
  weights: {
    retention_3s: 30,
    retention_5s: 30,
    retention_10s: 20,
    watch_duration: 10,
    completion_rate: 10,
  },
  topThreshold: 55,
  midThreshold: 35,
  minViewsForRecommendation: 100,
  minAgeDaysForRecommendation: 7,
  minBaselineReels: 5,
};

export interface RetentionIntervalPoint {
  label: string;
  second: number;
  retention_pct: number;
  is_measured: boolean;
}

export interface HookDropOff {
  from_label: string;
  to_label: string;
  drop_pct: number;
}

export interface AnalyzedReelHook {
  reel: HookReelInput;
  age_days: number;
  avg_watch_time_sec: number | null;
  replay_ratio: number | null;
  hook_score: number | null;
  weights_used: Record<string, number>;
  watch_normalization: "duration" | "peer_median" | "none";
  confidence: HookConfidence;
  classification: HookClassification;
  recommendation: HookRecommendation;
  recommendation_text: string;
  why_performed_this_way: string;
  retention_timeline: RetentionIntervalPoint[];
  biggest_dropoff: HookDropOff | null;
}

export interface HookBaselines {
  median_retention_3s_pct: number | null;
  median_avg_watch_time_ms: number | null;
  eligible_baseline_count: number;
}

export interface BrandHookSummary {
  brand_id: string;
  brand_name: string;
  instagram_handle: string;
  total_reels: number;
  analyzed_reels: number;
  avg_retention_3s_pct: number | null;
  avg_retention_5s_pct: number | null;
  avg_retention_10s_pct: number | null;
  avg_hook_score: number | null;
  reuse_recommended_pct: number | null;
  top_hook_reel_id: string | null;
  top_hook_score: number | null;
  lowest_hook_reel_id: string | null;
  lowest_hook_score: number | null;
  most_common_dropoff_interval: string | null;
}

// ─── Math Helpers (Null-Safe) ────────────────────────────────────────────────

export function computeMedian(values: Array<number | null | undefined>): number | null {
  const valid = values
    .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v))
    .sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const mid = Math.floor(valid.length / 2);
  const res = valid.length % 2 === 0 ? (valid[mid - 1] + valid[mid]) / 2 : valid[mid];
  return Math.round(res * 100) / 100;
}

export function computeAverage(values: Array<number | null | undefined>): number | null {
  const valid = values.filter(
    (v): v is number => v !== null && v !== undefined && Number.isFinite(v)
  );
  if (valid.length === 0) return null;
  const sum = valid.reduce((acc, v) => acc + v, 0);
  return Math.round((sum / valid.length) * 100) / 100;
}

function clampPct(v: number): number {
  return Math.min(100, Math.max(0, Math.round(v * 100) / 100));
}

export function getEffective3sRetention(reel: HookReelInput): number | null {
  if (reel.retention_3s_pct !== null && Number.isFinite(reel.retention_3s_pct)) {
    return clampPct(reel.retention_3s_pct);
  }
  if (reel.skip_rate_pct !== null && Number.isFinite(reel.skip_rate_pct)) {
    return clampPct(100 - reel.skip_rate_pct);
  }
  return null;
}

function buildRetentionTimeline(
  reel: HookReelInput,
  r3s: number | null
): {
  timeline: RetentionIntervalPoint[];
  biggestDropoff: HookDropOff | null;
} {
  const timeline: RetentionIntervalPoint[] = [];

  if (
    r3s !== null ||
    reel.retention_5s_pct !== null ||
    reel.retention_10s_pct !== null ||
    reel.completion_rate_pct !== null
  ) {
    timeline.push({
      label: "0s (Start)",
      second: 0,
      retention_pct: 100,
      is_measured: true,
    });
  }

  if (r3s !== null) {
    timeline.push({
      label: "3s",
      second: 3,
      retention_pct: r3s,
      is_measured: true,
    });
  }
  if (reel.retention_5s_pct !== null) {
    timeline.push({
      label: "5s",
      second: 5,
      retention_pct: clampPct(reel.retention_5s_pct),
      is_measured: true,
    });
  }
  if (reel.retention_10s_pct !== null) {
    timeline.push({
      label: "10s",
      second: 10,
      retention_pct: clampPct(reel.retention_10s_pct),
      is_measured: true,
    });
  }
  if (reel.completion_rate_pct !== null) {
    timeline.push({
      label: "Completion",
      second: reel.duration_seconds ?? 30,
      retention_pct: clampPct(reel.completion_rate_pct),
      is_measured: true,
    });
  }

  let biggestDropoff: HookDropOff | null = null;
  for (let i = 1; i < timeline.length; i++) {
    const prev = timeline[i - 1];
    const curr = timeline[i];
    const drop = Math.round((prev.retention_pct - curr.retention_pct) * 100) / 100;
    if (drop > 0 && (!biggestDropoff || drop > biggestDropoff.drop_pct)) {
      biggestDropoff = {
        from_label: prev.label,
        to_label: curr.label,
        drop_pct: drop,
      };
    }
  }

  return { timeline, biggestDropoff };
}

function buildRecommendationCopy(rec: HookRecommendation): string {
  switch (rec) {
    case "REUSE HOOK":
      return "This Reel demonstrates strong opening retention compared with similar Reels. Consider testing this hook structure in future content.";
    case "TEST / MODIFY HOOK":
      return "The opening attracts attention, but retention declines during the following seconds. Consider modifying the transition or content delivery.";
    case "DO NOT REUSE":
      return "The opening retention is consistently below the relevant benchmark. Consider testing a different hook approach.";
    case "INSUFFICIENT DATA":
      return "Not enough retention data is available to make a reliable recommendation.";
  }
}

function buildWhyHookPerformed(params: {
  r3s: number | null;
  r5s: number | null;
  r10s: number | null;
  avgWatchSec: number | null;
  durationSec: number | null;
  median3s: number | null;
  medianWatchMs: number | null;
  biggestDropoff: HookDropOff | null;
  classification: HookClassification;
}): string {
  const {
    r3s,
    r5s,
    r10s,
    avgWatchSec,
    durationSec,
    median3s,
    medianWatchMs,
    biggestDropoff,
    classification,
  } = params;

  if (classification === "Insufficient Data") {
    return "Not enough retention data is available to explain why this hook performed this way.";
  }

  const parts: string[] = [];
  if (r3s !== null) {
    const vsBaseline =
      median3s !== null ? ` (brand/group median: ${median3s}%)` : "";
    parts.push(`The Reel retained ${r3s}% of viewers at 3 seconds${vsBaseline}`);
  }
  if (r10s !== null) {
    parts.push(`retention reached ${r10s}% at 10 seconds`);
  } else if (r5s !== null) {
    parts.push(`retention reached ${r5s}% at 5 seconds`);
  }

  if (avgWatchSec !== null) {
    const durNote = durationSec ? ` out of a ${durationSec}s video` : "";
    const medNote =
      medianWatchMs !== null
        ? ` (median: ${(medianWatchMs / 1000).toFixed(1)}s)`
        : "";
    parts.push(`with an average watch time of ${avgWatchSec.toFixed(1)}s${durNote}${medNote}`);
  }

  const dropNote = biggestDropoff
    ? ` Largest observed drop-off was ${biggestDropoff.drop_pct}% between ${biggestDropoff.from_label} and ${biggestDropoff.to_label}.`
    : "";

  let hypothesis = "";
  if (classification === "Top Performing") {
    hypothesis =
      " The opening hook appears effective at capturing and holding initial viewer attention.";
  } else if (classification === "Mid Performing") {
    hypothesis =
      " The hook shows partial promise, though some viewers may be losing interest after the opening beat.";
  } else {
    hypothesis =
      " Viewers may be skipping early because the opening frame or hook did not immediately establish value.";
  }

  return `${parts.join(", ")}.${dropNote}${hypothesis}`;
}

// ─── Core Service Functions (MCP-Ready) ──────────────────────────────────────

export function computeHookBaselines(reels: HookReelInput[]): HookBaselines {
  const r3sVals = reels.map(getEffective3sRetention);
  const watchVals = reels.map((r) => r.avg_watch_time_ms);
  const validCount = reels.filter(
    (r) => getEffective3sRetention(r) !== null || r.avg_watch_time_ms !== null
  ).length;

  return {
    median_retention_3s_pct: computeMedian(r3sVals),
    median_avg_watch_time_ms: computeMedian(watchVals),
    eligible_baseline_count: validCount,
  };
}

export function analyzeReelHook(
  reel: HookReelInput,
  baselines: HookBaselines,
  config: HookScoringConfig = DEFAULT_HOOK_CONFIG,
  referenceNow: Date = new Date()
): AnalyzedReelHook {
  const ageDays =
    Math.round(
      (Math.max(0, referenceNow.getTime() - new Date(reel.published_at).getTime()) /
        86_400_000) *
        10
    ) / 10;

  const r3s = getEffective3sRetention(reel);
  const r5s =
    reel.retention_5s_pct !== null ? clampPct(reel.retention_5s_pct) : null;
  const r10s =
    reel.retention_10s_pct !== null ? clampPct(reel.retention_10s_pct) : null;
  const completion =
    reel.completion_rate_pct !== null ? clampPct(reel.completion_rate_pct) : null;

  let watchScore: number | null = null;
  let watchNorm: "duration" | "peer_median" | "none" = "none";

  if (reel.avg_watch_time_ms !== null && reel.avg_watch_time_ms >= 0) {
    if (reel.duration_seconds && reel.duration_seconds > 0) {
      watchScore = clampPct(
        (reel.avg_watch_time_ms / (reel.duration_seconds * 1000)) * 100
      );
      watchNorm = "duration";
    } else if (
      baselines.median_avg_watch_time_ms !== null &&
      baselines.median_avg_watch_time_ms > 0
    ) {
      watchScore = clampPct(
        (reel.avg_watch_time_ms / (baselines.median_avg_watch_time_ms * 1.5)) * 100
      );
      watchNorm = "peer_median";
    } else {
      // Single-reel fallback: 10s watch = 100% cap when no duration/baseline exists
      watchScore = clampPct((reel.avg_watch_time_ms / 10000) * 100);
      watchNorm = "peer_median";
    }
  }

  const availableComponents: Array<{
    key: string;
    score: number;
    weight: number;
  }> = [];

  if (r3s !== null) {
    availableComponents.push({
      key: "retention_3s",
      score: r3s,
      weight: config.weights.retention_3s,
    });
  }
  if (r5s !== null) {
    availableComponents.push({
      key: "retention_5s",
      score: r5s,
      weight: config.weights.retention_5s,
    });
  }
  if (r10s !== null) {
    availableComponents.push({
      key: "retention_10s",
      score: r10s,
      weight: config.weights.retention_10s,
    });
  }
  if (watchScore !== null) {
    availableComponents.push({
      key: "watch_duration",
      score: watchScore,
      weight: config.weights.watch_duration,
    });
  }
  if (completion !== null) {
    availableComponents.push({
      key: "completion_rate",
      score: completion,
      weight: config.weights.completion_rate,
    });
  }

  const totalAvailableWeight = availableComponents.reduce(
    (acc, c) => acc + c.weight,
    0
  );

  const weightsUsed: Record<string, number> = {};
  let hookScore: number | null = null;

  if (totalAvailableWeight > 0) {
    let weightedSum = 0;
    for (const c of availableComponents) {
      const normalizedWeight = c.weight / totalAvailableWeight;
      weightsUsed[c.key] = Math.round(normalizedWeight * 10000) / 100;
      weightedSum += c.score * normalizedWeight;
    }
    hookScore = Math.round(weightedSum * 100) / 100;
  }

  // Confidence evaluation
  const hasEnoughViews =
    reel.views !== null && reel.views >= config.minViewsForRecommendation;
  const isOldEnough = ageDays >= config.minAgeDaysForRecommendation;

  let confidence: HookConfidence = "None";
  if (availableComponents.length >= 3 && hasEnoughViews && isOldEnough) {
    confidence = "High";
  } else if (availableComponents.length >= 2 && hasEnoughViews && isOldEnough) {
    confidence = "Medium";
  } else if (availableComponents.length >= 1) {
    confidence = "Low";
  }

  // Classification
  let classification: HookClassification = "Insufficient Data";
  if (hookScore !== null) {
    if (hookScore >= config.topThreshold) {
      classification = "Top Performing";
    } else if (hookScore >= config.midThreshold) {
      classification = "Mid Performing";
    } else {
      classification = "Lowest Performing";
    }
  }

  // Recommendation (never unconditional when incomplete/too new/low views)
  let recommendation: HookRecommendation = "INSUFFICIENT DATA";
  if (
    hookScore !== null &&
    isOldEnough &&
    hasEnoughViews &&
    (r3s !== null || availableComponents.length >= 2)
  ) {
    const beats3sBaseline =
      r3s === null ||
      baselines.median_retention_3s_pct === null ||
      r3s >= baselines.median_retention_3s_pct;

    if (classification === "Top Performing" && beats3sBaseline) {
      recommendation = "REUSE HOOK";
    } else if (
      classification === "Mid Performing" ||
      (classification === "Top Performing" && !beats3sBaseline)
    ) {
      recommendation = "TEST / MODIFY HOOK";
    } else {
      recommendation = "DO NOT REUSE";
    }
  }

  const { timeline, biggestDropoff } = buildRetentionTimeline(reel, r3s);
  const avgWatchSec =
    reel.avg_watch_time_ms !== null
      ? Math.round((reel.avg_watch_time_ms / 1000) * 100) / 100
      : null;
  const replayRatio =
    reel.views !== null && reel.reach !== null && reel.reach > 0
      ? Math.round((reel.views / reel.reach) * 100) / 100
      : null;

  return {
    reel,
    age_days: ageDays,
    avg_watch_time_sec: avgWatchSec,
    replay_ratio: replayRatio,
    hook_score: hookScore,
    weights_used: weightsUsed,
    watch_normalization: watchNorm,
    confidence,
    classification,
    recommendation,
    recommendation_text: buildRecommendationCopy(recommendation),
    why_performed_this_way: buildWhyHookPerformed({
      r3s,
      r5s,
      r10s,
      avgWatchSec,
      durationSec: reel.duration_seconds,
      median3s: baselines.median_retention_3s_pct,
      medianWatchMs: baselines.median_avg_watch_time_ms,
      biggestDropoff,
      classification,
    }),
    retention_timeline: timeline,
    biggest_dropoff: biggestDropoff,
  };
}

export function analyzeAllHooks(
  reels: HookReelInput[],
  config: HookScoringConfig = DEFAULT_HOOK_CONFIG,
  referenceNow: Date = new Date()
): {
  baselines: HookBaselines;
  analyzed: AnalyzedReelHook[];
} {
  const baselines = computeHookBaselines(reels);
  const analyzed = reels.map((r) =>
    analyzeReelHook(r, baselines, config, referenceNow)
  );
  return { baselines, analyzed };
}

export function getTopPerformingHooks(analyzed: AnalyzedReelHook[], limit = 10) {
  return analyzed
    .filter((a) => a.classification === "Top Performing")
    .sort((a, b) => (b.hook_score ?? -1) - (a.hook_score ?? -1))
    .slice(0, limit);
}

export function getLowestPerformingHooks(analyzed: AnalyzedReelHook[], limit = 10) {
  return analyzed
    .filter((a) => a.classification === "Lowest Performing")
    .sort((a, b) => (a.hook_score ?? 999) - (b.hook_score ?? 999))
    .slice(0, limit);
}

export function getReelRetention(analyzed: AnalyzedReelHook) {
  return {
    reel_id: analyzed.reel.id,
    retention_timeline: analyzed.retention_timeline,
    biggest_dropoff: analyzed.biggest_dropoff,
    avg_watch_time_sec: analyzed.avg_watch_time_sec,
    replay_ratio: analyzed.replay_ratio,
  };
}

export function compareReelHooks(items: AnalyzedReelHook[]) {
  return [...items].sort((a, b) => (b.hook_score ?? -1) - (a.hook_score ?? -1));
}

export function recommendHookReuse(analyzed: AnalyzedReelHook) {
  return {
    recommendation: analyzed.recommendation,
    recommendation_text: analyzed.recommendation_text,
    confidence: analyzed.confidence,
  };
}

export function analyzeBrandHookPerformance(
  brands: Array<{ id: string; brand_name: string; instagram_handle: string }>,
  reels: HookReelInput[],
  config: HookScoringConfig = DEFAULT_HOOK_CONFIG,
  referenceNow: Date = new Date()
): BrandHookSummary[] {
  return brands.map((b) => {
    const brandReels = reels.filter((r) => r.brand_account_id === b.id);
    const { analyzed } = analyzeAllHooks(brandReels, config, referenceNow);
    const scored = analyzed.filter((a) => a.hook_score !== null);
    const sortedByScore = [...scored].sort(
      (x, y) => (y.hook_score ?? 0) - (x.hook_score ?? 0)
    );

    const reuseCount = analyzed.filter(
      (a) => a.recommendation === "REUSE HOOK"
    ).length;

    const dropCounts = new Map<string, number>();
    for (const a of analyzed) {
      if (!a.biggest_dropoff) continue;
      const key = `${a.biggest_dropoff.from_label} → ${a.biggest_dropoff.to_label}`;
      dropCounts.set(key, (dropCounts.get(key) ?? 0) + 1);
    }
    let commonDrop: string | null = null;
    let maxDropCount = 0;
    for (const [k, c] of dropCounts.entries()) {
      if (c > maxDropCount) {
        commonDrop = k;
        maxDropCount = c;
      }
    }

    return {
      brand_id: b.id,
      brand_name: b.brand_name,
      instagram_handle: b.instagram_handle,
      total_reels: brandReels.length,
      analyzed_reels: scored.length,
      avg_retention_3s_pct: computeAverage(
        brandReels.map(getEffective3sRetention)
      ),
      avg_retention_5s_pct: computeAverage(
        brandReels.map((r) => r.retention_5s_pct)
      ),
      avg_retention_10s_pct: computeAverage(
        brandReels.map((r) => r.retention_10s_pct)
      ),
      avg_hook_score: computeAverage(scored.map((a) => a.hook_score)),
      reuse_recommended_pct:
        analyzed.length > 0
          ? Math.round((reuseCount / analyzed.length) * 10000) / 100
          : null,
      top_hook_reel_id: sortedByScore[0]?.reel.id ?? null,
      top_hook_score: sortedByScore[0]?.hook_score ?? null,
      lowest_hook_reel_id:
        sortedByScore[sortedByScore.length - 1]?.reel.id ?? null,
      lowest_hook_score:
        sortedByScore[sortedByScore.length - 1]?.hook_score ?? null,
      most_common_dropoff_interval: commonDrop,
    };
  });
}
