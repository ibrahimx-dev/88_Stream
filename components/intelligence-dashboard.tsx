"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ExternalLink,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  analyzeCategories,
  classifyReels,
  computeAverage,
  computeMedian,
  computeMonthlyTrends,
  computeReelEngagementRatePct,
  type ReelQuadrant,
} from "@/mcp-server/src/intelligence";
import type { EnrichedReel } from "@/mcp-server/src/supabase";

const fmt = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : new Intl.NumberFormat("en-IN").format(n);

const QUADRANT_BADGE: Record<ReelQuadrant, string> = {
  "Top Performer": "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Engagement Gap": "bg-amber-50 text-amber-700 border-amber-200",
  "Hidden Potential": "bg-indigo-50 text-indigo-700 border-indigo-200",
  Underperformer: "bg-rose-50 text-rose-700 border-rose-200",
  "Insufficient Data": "bg-slate-100 text-slate-600 border-slate-200",
};

export function IntelligenceDashboard({
  reels,
  brands,
}: {
  reels: EnrichedReel[];
  brands: Array<{ id: string; brand_name: string; instagram_handle: string }>;
}) {
  const [selectedBrand, setSelectedBrand] = useState<string>("all");
  const [periodDays, setPeriodDays] = useState<number>(0); // 0 = All time
  const [minAgeDays, setMinAgeDays] = useState<number>(7);
  const [selectedQuadrant, setSelectedQuadrant] = useState<string>("all");

  const filteredReels = useMemo(() => {
    const nowMs = Date.now();
    return reels.filter((r) => {
      if (selectedBrand !== "all" && r.brand_account_id !== selectedBrand) {
        return false;
      }
      if (periodDays > 0) {
        const pubMs = new Date(r.published_at).getTime();
        if (nowMs - pubMs > periodDays * 86_400_000) return false;
      }
      return true;
    });
  }, [reels, selectedBrand, periodDays]);

  const analysis = useMemo(
    () => classifyReels(filteredReels, { minAgeDays }),
    [filteredReels, minAgeDays]
  );

  const categorySummary = useMemo(
    () => analyzeCategories(analysis.classified, analysis.baseline, false),
    [analysis]
  );

  const monthlyTrends = useMemo(
    () => computeMonthlyTrends(filteredReels, 6, minAgeDays),
    [filteredReels, minAgeDays]
  );

  const brandComparisons = useMemo(() => {
    return brands.map((b) => {
      const bReels = reels.filter((r) => r.brand_account_id === b.id);
      const bClass = classifyReels(bReels, { minAgeDays });
      const total = bClass.classified.length;
      const pct = (c: number) =>
        total > 0 ? `${Math.round((c / total) * 100)}%` : "—";
      const ers = bReels.map((r) => computeReelEngagementRatePct(r));

      return {
        id: b.id,
        name: b.brand_name,
        handle: b.instagram_handle,
        totalReels: total,
        medianReach: bClass.baseline.median_reach,
        avgReach: computeAverage(bClass.classified.map((r) => r.metrics.reach)),
        medianLikes: bClass.baseline.median_likes,
        medianEr: computeMedian(ers),
        topShare: pct(bClass.group_counts["Top Performer"]),
        gapShare: pct(bClass.group_counts["Engagement Gap"]),
        hiddenShare: pct(bClass.group_counts["Hidden Potential"]),
        underShare: pct(bClass.group_counts.Underperformer),
      };
    });
  }, [brands, reels, minAgeDays]);

  const visibleReels = useMemo(() => {
    if (selectedQuadrant === "all") return analysis.classified;
    return analysis.classified.filter((r) => r.group === selectedQuadrant);
  }, [analysis.classified, selectedQuadrant]);

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <Sparkles className="h-6 w-6 text-indigo-600" />
            88_Stream Intelligence
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Median-based Reel quadrants, age normalization, brand comparisons, and monthly trends.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedBrand}
            onChange={(e) => setSelectedBrand(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="all">All Brands</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.brand_name} ({b.instagram_handle})
              </option>
            ))}
          </select>

          <select
            value={periodDays}
            onChange={(e) => setPeriodDays(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value={0}>All Time</option>
            <option value={30}>Last 30 Days</option>
            <option value={90}>Last 90 Days</option>
            <option value={180}>Last 6 Months</option>
          </select>

          <select
            value={minAgeDays}
            onChange={(e) => setMinAgeDays(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value={0}>All Reel Ages (0+ days)</option>
            <option value={7}>Age Normalized (7+ days)</option>
            <option value={14}>Age Normalized (14+ days)</option>
            <option value={30}>Age Normalized (30+ days)</option>
          </select>
        </div>
      </div>

      {/* Reliability Warning */}
      {analysis.reliability_warning && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{analysis.reliability_warning}</span>
        </div>
      )}

      {/* Baseline KPIs */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Baseline Median Reach</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {fmt(analysis.baseline.median_reach)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Baseline Median Likes</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {fmt(analysis.baseline.median_likes)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Median Engagement Rate</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {analysis.baseline.median_engagement_rate_pct !== null
              ? `${analysis.baseline.median_engagement_rate_pct}%`
              : "—"}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Eligible Reels</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {analysis.baseline.eligible_reels_count}
          </p>
          {analysis.baseline.excluded_young_reels_count > 0 && (
            <p className="mt-0.5 text-[11px] text-slate-400">
              {analysis.baseline.excluded_young_reels_count} excluded (&lt;{minAgeDays}d old)
            </p>
          )}
        </div>
      </div>

      {/* Quadrant Summary Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            "all",
            "Top Performer",
            "Engagement Gap",
            "Hidden Potential",
            "Underperformer",
            "Insufficient Data",
          ] as const
        ).map((q) => {
          const count =
            q === "all"
              ? analysis.classified.length
              : analysis.group_counts[q];
          const active = selectedQuadrant === q;
          return (
            <button
              key={q}
              type="button"
              onClick={() => setSelectedQuadrant(q)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {q === "all" ? "All Reels" : q} ({count})
            </button>
          );
        })}
      </div>

      {/* Brand Comparison & Monthly Trends */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Brand Performance Comparison
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-900">
              <thead className="border-b border-slate-200 text-slate-700 font-semibold">
                <tr>
                  <th className="py-2 pr-3">Brand</th>
                  <th className="py-2 pr-3">Reels</th>
                  <th className="py-2 pr-3">Med. Reach</th>
                  <th className="py-2 pr-3">Med. Likes</th>
                  <th className="py-2 pr-3">Med. ER</th>
                  <th className="py-2">Top %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                {brandComparisons.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2 pr-3 font-semibold text-slate-950">{b.name}</td>
                    <td className="py-2 pr-3 font-medium text-slate-900">{b.totalReels}</td>
                    <td className="py-2 pr-3 font-medium text-slate-900">{fmt(b.medianReach)}</td>
                    <td className="py-2 pr-3 font-medium text-slate-900">{fmt(b.medianLikes)}</td>
                    <td className="py-2 pr-3 font-medium text-slate-900">
                      {b.medianEr !== null ? `${b.medianEr}%` : "—"}
                    </td>
                    <td className="py-2 font-semibold text-emerald-700">{b.topShare}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <TrendingUp className="h-4 w-4 text-indigo-600" />
              Monthly Trends (Last 6 Months)
            </h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium capitalize text-slate-700">
              Trend: {monthlyTrends.trend_direction.replace("_", " ")}
            </span>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-900">
              <thead className="border-b border-slate-200 text-slate-700 font-semibold">
                <tr>
                  <th className="py-2 pr-3">Month</th>
                  <th className="py-2 pr-3">Reels</th>
                  <th className="py-2 pr-3">Med. Reach</th>
                  <th className="py-2 pr-3">Med. Likes</th>
                  <th className="py-2">Top Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                {monthlyTrends.series.map((m) => (
                  <tr key={m.month}>
                    <td className="py-2 pr-3 font-semibold text-slate-950">{m.month}</td>
                    <td className="py-2 pr-3 font-medium text-slate-900">{m.eligible_reels_count}</td>
                    <td className="py-2 pr-3 font-medium text-slate-900">{fmt(m.median_reach)}</td>
                    <td className="py-2 pr-3 font-medium text-slate-900">{fmt(m.median_likes)}</td>
                    <td className="py-2 font-medium text-slate-900">
                      {m.top_performer_share_pct !== null
                        ? `${m.top_performer_share_pct}%`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Category Intelligence */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Category Intelligence
          </h2>
          <span className="text-xs text-slate-500">
            Approved: {categorySummary.categorized_reels_count} · Unreviewed AI Suggestions:{" "}
            {categorySummary.unreviewed_suggested_count} · Unassigned:{" "}
            {categorySummary.unassigned_count}
          </span>
        </div>
        {categorySummary.categories.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            No approved Reel categories yet. Run{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5">
              supabase/migrations/007_reel_intelligence.sql
            </code>{" "}
            and tag Reels to unlock category breakdowns.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-900">
              <thead className="border-b border-slate-200 text-slate-700 font-semibold">
                <tr>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Reels</th>
                  <th className="py-2 pr-3">Avg Reach</th>
                  <th className="py-2 pr-3">Avg Likes</th>
                  <th className="py-2 pr-3">Pattern</th>
                  <th className="py-2">Suggested Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                {categorySummary.categories.map((c) => (
                  <tr key={c.category}>
                    <td className="py-2 pr-3 font-semibold text-slate-950">{c.category}</td>
                    <td className="py-2 pr-3 font-medium text-slate-900">{c.reel_count}</td>
                    <td className="py-2 pr-3 font-medium text-slate-900">{fmt(c.avg_reach)}</td>
                    <td className="py-2 pr-3 font-medium text-slate-900">{fmt(c.avg_likes)}</td>
                    <td className="py-2 pr-3 font-medium text-slate-900">{c.pattern}</td>
                    <td className="py-2 text-slate-700">{c.suggested_next_steps}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Reel Intelligence Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-900">
          Reel Quadrant Breakdown ({visibleReels.length})
        </h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-900">
            <thead className="border-b border-slate-200 text-slate-700 font-semibold">
              <tr>
                <th className="py-2 pr-3">Reel</th>
                <th className="py-2 pr-3">Quadrant</th>
                <th className="py-2 pr-3">Reach</th>
                <th className="py-2 pr-3">Likes</th>
                <th className="py-2 pr-3">ER</th>
                <th className="py-2 pr-3">Reason &amp; Next Steps</th>
                <th className="py-2">Link</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {visibleReels.slice(0, 50).map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="py-2.5 pr-3">
                    <p className="font-semibold text-slate-950">
                      {r.brand_name ?? "Workspace"}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {r.published_at.slice(0, 10)} ({r.age_days}d)
                    </p>
                  </td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium ${QUADRANT_BADGE[r.group]}`}
                    >
                      {r.group}
                    </span>
                    {r.low_er_flag && (
                      <span className="mt-1 block text-[10px] font-semibold text-amber-700">
                        Low ER Flag
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 font-medium text-slate-900">{fmt(r.metrics.reach)}</td>
                  <td className="py-2.5 pr-3 font-medium text-slate-900">{fmt(r.metrics.likes)}</td>
                  <td className="py-2.5 pr-3 font-medium text-slate-900">
                    {r.metrics.engagement_rate_pct !== null
                      ? `${r.metrics.engagement_rate_pct}%`
                      : "—"}
                  </td>
                  <td className="py-2.5 pr-3 max-w-md space-y-1.5">
                    <div>
                      <p className="text-[11px] font-semibold text-slate-900">
                        Why this Reel performed this way
                      </p>
                      <p className="text-slate-800">{r.why_performed_this_way}</p>
                    </div>
                    <p className="text-[11px] font-medium text-indigo-700">
                      Next: {r.suggested_next_steps}
                    </p>
                  </td>
                  <td className="py-2.5">
                    {r.permalink ? (
                      <a
                        href={r.permalink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline"
                      >
                        Open <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
