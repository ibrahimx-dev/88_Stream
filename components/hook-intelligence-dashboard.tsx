"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Clock,
  ExternalLink,
  Search,
  Target,
  TrendingDown,
  X,
} from "lucide-react";
import { ReelThumbnail } from "@/components/reel-thumbnail";
import {
  analyzeAllHooks,
  analyzeBrandHookPerformance,
  computeAverage,
  getEffective3sRetention,
  type AnalyzedReelHook,
  type HookClassification,
  type HookRecommendation,
  type HookReelInput,
} from "@/lib/hook-intelligence";

const CLASS_BADGE: Record<HookClassification, string> = {
  "Top Performing": "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Mid Performing": "bg-amber-50 text-amber-700 border-amber-200",
  "Lowest Performing": "bg-rose-50 text-rose-700 border-rose-200",
  "Insufficient Data": "bg-slate-100 text-slate-600 border-slate-200",
};

const REC_BADGE: Record<HookRecommendation, string> = {
  "REUSE HOOK": "bg-emerald-600 text-white",
  "TEST / MODIFY HOOK": "bg-amber-500 text-white",
  "DO NOT REUSE": "bg-rose-600 text-white",
  "INSUFFICIENT DATA": "bg-slate-200 text-slate-700",
};

const fmtPct = (v: number | null | undefined) =>
  v === null || v === undefined ? "Unavailable" : `${v.toFixed(1)}%`;

const fmtSec = (ms: number | null | undefined) =>
  ms === null || ms === undefined ? "Unavailable" : `${(ms / 1000).toFixed(1)}s`;

const PAGE_SIZE = 24;

export function HookIntelligenceDashboard({
  reels,
  brands,
  influencers,
  campaigns,
  igAccounts,
}: {
  reels: HookReelInput[];
  brands: Array<{ id: string; brand_name: string; instagram_handle: string }>;
  influencers: Array<{ id: string; influencer_handle: string; display_name: string | null }>;
  campaigns: Array<{ id: string; name: string }>;
  igAccounts: Array<{ id: string; username: string }>;
}) {
  const [brandFilter, setBrandFilter] = useState("all");
  const [igFilter, setIgFilter] = useState("all");
  const [infFilter, setInfFilter] = useState("all");
  const [campFilter, setCampFilter] = useState("all");
  const [dateDays, setDateDays] = useState(0);
  const [durationFilter, setDurationFilter] = useState("all");
  const [hookPerfFilter, setHookPerfFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("score_desc");
  const [page, setPage] = useState(1);
  const [selectedReel, setSelectedReel] = useState<AnalyzedReelHook | null>(null);

  const preFiltered = useMemo(() => {
    const nowMs = Date.now();
    const q = searchQuery.trim().toLowerCase();

    return reels.filter((r) => {
      if (brandFilter !== "all" && r.brand_account_id !== brandFilter) return false;
      if (igFilter !== "all" && r.instagram_handle !== igFilter) return false;
      if (infFilter !== "all" && r.influencer_channel_id !== infFilter) return false;
      if (campFilter !== "all" && r.campaign_id !== campFilter) return false;

      if (dateDays > 0) {
        const pubMs = new Date(r.published_at).getTime();
        if (nowMs - pubMs > dateDays * 86_400_000) return false;
      }

      if (durationFilter === "short" && (r.duration_seconds === null || r.duration_seconds >= 15))
        return false;
      if (
        durationFilter === "medium" &&
        (r.duration_seconds === null || r.duration_seconds < 15 || r.duration_seconds > 30)
      )
        return false;
      if (durationFilter === "long" && (r.duration_seconds === null || r.duration_seconds <= 30))
        return false;
      if (durationFilter === "unknown" && r.duration_seconds !== null) return false;

      if (q) {
        const captionMatch = (r.caption ?? "").toLowerCase().includes(q);
        const infMatch =
          (r.influencer_handle ?? "").toLowerCase().includes(q) ||
          (r.influencer_display_name ?? "").toLowerCase().includes(q) ||
          (r.brand_name ?? "").toLowerCase().includes(q);
        if (!captionMatch && !infMatch) return false;
      }

      return true;
    });
  }, [
    reels,
    brandFilter,
    igFilter,
    infFilter,
    campFilter,
    dateDays,
    durationFilter,
    searchQuery,
  ]);

  const { analyzed } = useMemo(
    () => analyzeAllHooks(preFiltered),
    [preFiltered]
  );

  const filteredAndSorted = useMemo(() => {
    const byPerf = analyzed.filter((item) => {
      if (hookPerfFilter === "top") return item.classification === "Top Performing";
      if (hookPerfFilter === "mid") return item.classification === "Mid Performing";
      if (hookPerfFilter === "low") return item.classification === "Lowest Performing";
      return true;
    });

    return [...byPerf].sort((a, b) => {
      if (sortBy === "ret3s_desc") {
        return (
          (getEffective3sRetention(b.reel) ?? -1) -
          (getEffective3sRetention(a.reel) ?? -1)
        );
      }
      if (sortBy === "ret3s_asc") {
        return (
          (getEffective3sRetention(a.reel) ?? 999) -
          (getEffective3sRetention(b.reel) ?? 999)
        );
      }
      if (sortBy === "watch_desc") {
        return (b.reel.avg_watch_time_ms ?? -1) - (a.reel.avg_watch_time_ms ?? -1);
      }
      return (b.hook_score ?? -1) - (a.hook_score ?? -1);
    });
  }, [analyzed, hookPerfFilter, sortBy]);

  const brandSummaries = useMemo(
    () => analyzeBrandHookPerformance(brands, preFiltered),
    [brands, preFiltered]
  );

  // Summary KPIs
  const avg3s = computeAverage(preFiltered.map(getEffective3sRetention));
  const avg5s = computeAverage(preFiltered.map((r) => r.retention_5s_pct));
  const avg10s = computeAverage(preFiltered.map((r) => r.retention_10s_pct));
  const avgWatchMs = computeAverage(preFiltered.map((r) => r.avg_watch_time_ms));
  const scoredCount = analyzed.filter((a) => a.hook_score !== null).length;
  const topCount = analyzed.filter((a) => a.classification === "Top Performing").length;
  const hookSuccessRate =
    scoredCount > 0 ? Math.round((topCount / scoredCount) * 1000) / 10 : null;

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedItems = filteredAndSorted.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  // Similar Reels for modal
  const similarReels = useMemo(() => {
    if (!selectedReel) return [];
    return analyzed
      .filter(
        (a) =>
          a.reel.id !== selectedReel.reel.id &&
          ((selectedReel.reel.brand_account_id &&
            a.reel.brand_account_id === selectedReel.reel.brand_account_id) ||
            (selectedReel.reel.influencer_channel_id &&
              a.reel.influencer_channel_id === selectedReel.reel.influencer_channel_id))
      )
      .sort((a, b) => (b.hook_score ?? -1) - (a.hook_score ?? -1))
      .slice(0, 5);
  }, [analyzed, selectedReel]);

  const uniqueIgHandles = useMemo(() => {
    const set = new Set<string>();
    for (const b of brands) if (b.instagram_handle) set.add(b.instagram_handle);
    for (const ig of igAccounts) if (ig.username) set.add(ig.username);
    return Array.from(set);
  }, [brands, igAccounts]);

  return (
    <div className="space-y-6 text-slate-900">
      {/* Header */}
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-950">
          <Target className="h-6 w-6 text-indigo-600" />
          Hook Intelligence
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Analyze opening 3-second retention, watch duration, drop-off intervals, and which Reel hooks to reuse.
        </p>
      </div>

      {/* Sync Notice if retention columns aren't populated yet */}
      {scoredCount === 0 && preFiltered.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">Retention metrics have not been synced yet</p>
            <p className="mt-0.5 text-xs text-amber-800">
              Apply <code className="rounded bg-amber-100 px-1">supabase/migrations/008_hook_intelligence.sql</code> and run a Metrics Sync on Overview to populate <code className="rounded bg-amber-100 px-1">reels_skip_rate</code> and <code className="rounded bg-amber-100 px-1">ig_reels_avg_watch_time</code> from Meta Graph API.
            </p>
          </div>
        </div>
      )}

      {/* 6 Summary Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Reels Analyzed</p>
          <p className="mt-1 text-2xl font-bold text-slate-950">{scoredCount}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">of {preFiltered.length} in filter</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Avg 3s Retention</p>
          <p className="mt-1 text-xl font-bold text-slate-950">{fmtPct(avg3s)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Avg 5s Retention</p>
          <p className="mt-1 text-xl font-bold text-slate-950">{fmtPct(avg5s)}</p>
          {avg5s === null && (
            <p className="mt-0.5 text-[10px] text-slate-400">Not exposed by IG API</p>
          )}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Avg 10s Retention</p>
          <p className="mt-1 text-xl font-bold text-slate-950">{fmtPct(avg10s)}</p>
          {avg10s === null && (
            <p className="mt-0.5 text-[10px] text-slate-400">Not exposed by IG API</p>
          )}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Avg Watch Time</p>
          <p className="mt-1 text-xl font-bold text-slate-950">{fmtSec(avgWatchMs)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Hook Success Rate</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">
            {hookSuccessRate !== null ? `${hookSuccessRate}%` : "Unavailable"}
          </p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search caption or influencer..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400"
            />
          </div>

          <select
            value={brandFilter}
            onChange={(e) => {
              setBrandFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
          >
            <option value="all">All Brands</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.brand_name}
              </option>
            ))}
          </select>

          <select
            value={igFilter}
            onChange={(e) => {
              setIgFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
          >
            <option value="all">All Instagram Accounts</option>
            {uniqueIgHandles.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>

          <select
            value={infFilter}
            onChange={(e) => {
              setInfFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
          >
            <option value="all">All Influencers</option>
            {influencers.map((i) => (
              <option key={i.id} value={i.id}>
                {i.display_name || i.influencer_handle}
              </option>
            ))}
          </select>

          <select
            value={campFilter}
            onChange={(e) => {
              setCampFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
          >
            <option value="all">All Campaigns</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={dateDays}
            onChange={(e) => {
              setDateDays(Number(e.target.value));
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
          >
            <option value={0}>All Dates</option>
            <option value={7}>Last 7 Days</option>
            <option value={30}>Last 30 Days</option>
            <option value={90}>Last 90 Days</option>
            <option value={180}>Last 6 Months</option>
          </select>

          <select
            value={durationFilter}
            onChange={(e) => {
              setDurationFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
          >
            <option value="all">All Durations</option>
            <option value="short">Under 15s</option>
            <option value="medium">15s – 30s</option>
            <option value="long">Over 30s</option>
            <option value="unknown">Duration Unknown</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
          >
            <option value="score_desc">Sort: Highest Hook Score</option>
            <option value="ret3s_desc">Sort: Highest Hook Retention (3s)</option>
            <option value="ret3s_asc">Sort: Lowest Hook Retention (3s)</option>
            <option value="watch_desc">Sort: Highest Avg Watch Time</option>
          </select>
        </div>

        {/* Hook Performance Tabs */}
        <div className="flex flex-wrap gap-2 pt-1">
          {[
            { id: "all", label: "All Hooks" },
            { id: "top", label: "Top Performing Hooks" },
            { id: "mid", label: "Mid Performing Hooks" },
            { id: "low", label: "Lowest Performing Hooks" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setHookPerfFilter(tab.id);
                setPage(1);
              }}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                hookPerfFilter === tab.id
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Brand-Wise Hook Intelligence */}
      {brandSummaries.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-950">
            Brand-Wise Hook Intelligence
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-900">
              <thead className="border-b border-slate-200 font-semibold text-slate-700">
                <tr>
                  <th className="py-2 pr-3">Brand</th>
                  <th className="py-2 pr-3">Reels</th>
                  <th className="py-2 pr-3">Avg 3s Ret.</th>
                  <th className="py-2 pr-3">Avg 5s Ret.</th>
                  <th className="py-2 pr-3">Avg 10s Ret.</th>
                  <th className="py-2 pr-3">Avg Hook Score</th>
                  <th className="py-2 pr-3">Reuse %</th>
                  <th className="py-2">Common Drop-off</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                {brandSummaries.map((b) => (
                  <tr key={b.brand_id}>
                    <td className="py-2 pr-3 font-semibold text-slate-950">
                      {b.brand_name}
                    </td>
                    <td className="py-2 pr-3">{b.total_reels}</td>
                    <td className="py-2 pr-3">{fmtPct(b.avg_retention_3s_pct)}</td>
                    <td className="py-2 pr-3">{fmtPct(b.avg_retention_5s_pct)}</td>
                    <td className="py-2 pr-3">{fmtPct(b.avg_retention_10s_pct)}</td>
                    <td className="py-2 pr-3 font-semibold">
                      {b.avg_hook_score !== null ? `${b.avg_hook_score}/100` : "Unavailable"}
                    </td>
                    <td className="py-2 pr-3 text-emerald-700 font-medium">
                      {b.reuse_recommended_pct !== null ? `${b.reuse_recommended_pct}%` : "—"}
                    </td>
                    <td className="py-2 text-slate-600">
                      {b.most_common_dropoff_interval ?? "Unavailable"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Reel List Grid */}
      {pagedItems.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          No Reels match the selected filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {pagedItems.map((item) => {
            const r = item.reel;
            const r3s = getEffective3sRetention(r);
            return (
              <div
                key={r.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedReel(item)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") setSelectedReel(item);
                }}
                className="group cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-indigo-300 hover:shadow-md"
              >
                <ReelThumbnail
                  thumbnailUrl={r.thumbnail_url}
                  permalink={r.permalink}
                  caption={r.caption}
                  statusBadge={
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${REC_BADGE[item.recommendation]}`}
                    >
                      {item.recommendation}
                    </span>
                  }
                />
                <div className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-950">
                        {r.brand_name ?? "Workspace"}{" "}
                        {r.influencer_handle ? `· @${r.influencer_handle}` : ""}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {r.published_at.slice(0, 10)}
                        {r.duration_seconds ? ` · ${r.duration_seconds}s` : ""}
                      </p>
                    </div>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${CLASS_BADGE[item.classification]}`}
                    >
                      {item.classification}
                    </span>
                  </div>

                  <p className="line-clamp-2 text-xs text-slate-700">
                    {r.caption || "No caption"}
                  </p>

                  <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2.5 text-[11px]">
                    <div>
                      <span className="text-slate-500">3s Retention:</span>{" "}
                      <span className="font-semibold text-slate-900">{fmtPct(r3s)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">5s Retention:</span>{" "}
                      <span className="font-semibold text-slate-900">
                        {fmtPct(r.retention_5s_pct)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">10s Retention:</span>{" "}
                      <span className="font-semibold text-slate-900">
                        {fmtPct(r.retention_10s_pct)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Avg Watch:</span>{" "}
                      <span className="font-semibold text-slate-900">
                        {fmtSec(r.avg_watch_time_ms)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">
                      Hook Score:{" "}
                      <strong className="text-slate-950">
                        {item.hook_score !== null ? `${item.hook_score}/100` : "Unavailable"}
                      </strong>
                    </span>
                    <span className="font-medium text-indigo-600 group-hover:underline">
                      View Hook Analysis →
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs">
          <span className="text-slate-600">
            Page {currentPage} of {totalPages} ({filteredAndSorted.length} Reels)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-700 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-700 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Reel Detail Modal */}
      {selectedReel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-950">
                  Reel Hook Analysis
                </h2>
                <p className="text-xs text-slate-500">
                  {selectedReel.reel.brand_name ?? "Workspace"} ·{" "}
                  {selectedReel.reel.published_at.slice(0, 10)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReel(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-6 p-6">
              {/* A. Reel Preview & B. Hook Performance Overview */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <ReelThumbnail
                    thumbnailUrl={selectedReel.reel.thumbnail_url}
                    permalink={selectedReel.reel.permalink}
                    caption={selectedReel.reel.caption}
                  />
                  <div className="space-y-2 p-3 text-xs">
                    <p className="line-clamp-3 text-slate-700">
                      {selectedReel.reel.caption || "No caption"}
                    </p>
                    <p className="text-slate-500">
                      Duration:{" "}
                      {selectedReel.reel.duration_seconds
                        ? `${selectedReel.reel.duration_seconds}s`
                        : "Unavailable"}
                    </p>
                    {selectedReel.reel.permalink && (
                      <a
                        href={selectedReel.reel.permalink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline"
                      >
                        Open on Instagram <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>

                <div className="space-y-4 md:col-span-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${REC_BADGE[selectedReel.recommendation]}`}
                    >
                      {selectedReel.recommendation}
                    </span>
                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${CLASS_BADGE[selectedReel.classification]}`}
                    >
                      {selectedReel.classification}
                    </span>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                      Confidence: {selectedReel.confidence}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <div className="rounded-lg border border-slate-200 p-3">
                      <p className="text-[11px] text-slate-500">Hook Score</p>
                      <p className="text-lg font-bold text-slate-950">
                        {selectedReel.hook_score !== null
                          ? `${selectedReel.hook_score}/100`
                          : "Unavailable"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-3">
                      <p className="text-[11px] text-slate-500">3s Retention</p>
                      <p className="text-lg font-bold text-slate-950">
                        {fmtPct(getEffective3sRetention(selectedReel.reel))}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-3">
                      <p className="text-[11px] text-slate-500">5s / 10s Retention</p>
                      <p className="text-sm font-semibold text-slate-950">
                        {fmtPct(selectedReel.reel.retention_5s_pct)} /{" "}
                        {fmtPct(selectedReel.reel.retention_10s_pct)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-3">
                      <p className="text-[11px] text-slate-500">Avg Watch Time</p>
                      <p className="text-lg font-bold text-slate-950">
                        {fmtSec(selectedReel.reel.avg_watch_time_ms)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-3">
                      <p className="text-[11px] text-slate-500">Completion Rate</p>
                      <p className="text-lg font-bold text-slate-950">
                        {fmtPct(selectedReel.reel.completion_rate_pct)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-3">
                      <p className="text-[11px] text-slate-500">Replay Ratio</p>
                      <p className="text-lg font-bold text-slate-950">
                        {selectedReel.replay_ratio !== null
                          ? `${selectedReel.replay_ratio}x`
                          : "Unavailable"}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* C. Audience Retention Graph (Measured Intervals Only) */}
              <div className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-950">
                    <Clock className="h-4 w-4 text-indigo-600" />
                    Audience Retention (Measured Intervals Only)
                  </h3>
                  {selectedReel.biggest_dropoff && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700">
                      <TrendingDown className="h-3.5 w-3.5" />
                      Biggest drop-off: -{selectedReel.biggest_dropoff.drop_pct}% (
                      {selectedReel.biggest_dropoff.from_label} →{" "}
                      {selectedReel.biggest_dropoff.to_label})
                    </span>
                  )}
                </div>

                {selectedReel.retention_timeline.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">
                    No measured retention intervals are available for this Reel yet.
                  </p>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    {selectedReel.retention_timeline.map((pt) => (
                      <div key={pt.label} className="flex items-center gap-3 text-xs">
                        <span className="w-24 shrink-0 font-medium text-slate-700">
                          {pt.label}
                        </span>
                        <div className="h-5 flex-1 overflow-hidden rounded-md bg-slate-100">
                          <div
                            className="h-full rounded-md bg-indigo-600 transition-all"
                            style={{ width: `${pt.retention_pct}%` }}
                          />
                        </div>
                        <span className="w-14 text-right font-semibold text-slate-900">
                          {pt.retention_pct}%
                        </span>
                      </div>
                    ))}
                    <p className="pt-1 text-[11px] text-slate-500">
                      Only intervals genuinely provided by Instagram Graph API / database are plotted. Unmeasured 5s/10s/completion points are not interpolated.
                    </p>
                  </div>
                )}
              </div>

              {/* D. Why Did This Hook Perform This Way? & E. Final Recommendation */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-sm font-semibold text-slate-950">
                    Why Did This Hook Perform This Way?
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-700">
                    {selectedReel.why_performed_this_way}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-sm font-semibold text-slate-950">
                    Final Recommendation: {selectedReel.recommendation}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-700">
                    {selectedReel.recommendation_text}
                  </p>
                </div>
              </div>

              {/* F. Similar Reel Comparison */}
              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="text-sm font-semibold text-slate-950">
                  Similar Reel Comparison
                </h3>
                {similarReels.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No other Reels from the same brand or influencer to compare.
                  </p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs text-slate-900">
                      <thead className="border-b border-slate-200 font-semibold text-slate-700">
                        <tr>
                          <th className="py-2 pr-3">Date</th>
                          <th className="py-2 pr-3">Caption</th>
                          <th className="py-2 pr-3">3s Retention</th>
                          <th className="py-2 pr-3">Avg Watch</th>
                          <th className="py-2">Hook Score</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-800">
                        {similarReels.map((sim) => (
                          <tr
                            key={sim.reel.id}
                            onClick={() => setSelectedReel(sim)}
                            className="cursor-pointer hover:bg-slate-50"
                          >
                            <td className="py-2 pr-3">{sim.reel.published_at.slice(0, 10)}</td>
                            <td className="py-2 pr-3 max-w-xs truncate">
                              {sim.reel.caption || "No caption"}
                            </td>
                            <td className="py-2 pr-3">
                              {fmtPct(getEffective3sRetention(sim.reel))}
                            </td>
                            <td className="py-2 pr-3">
                              {fmtSec(sim.reel.avg_watch_time_ms)}
                            </td>
                            <td className="py-2 font-semibold">
                              {sim.hook_score !== null ? `${sim.hook_score}/100` : "Unavailable"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
