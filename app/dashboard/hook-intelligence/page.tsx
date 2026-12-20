import { Suspense } from "react";
import { connection } from "next/server";
import { HookIntelligenceDashboard } from "@/components/hook-intelligence-dashboard";
import type { HookReelInput } from "@/lib/hook-intelligence";
import { filterTrialReelDuplicates } from "@/lib/slack";
import {
  createAdminClient,
  getOrCreateActiveWorkspace,
} from "@/lib/supabase/admin";

async function HookIntelligenceContent() {
  await connection();
  const supabase = createAdminClient();

  // Resolve the workspace that owns active brand_accounts (consistent with MCP & Intelligence)
  const { data: brandWs } = await supabase
    .from("brand_accounts")
    .select("workspace_id")
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();

  const workspaceId =
    brandWs?.workspace_id ?? (await getOrCreateActiveWorkspace(supabase)).id;

  const [brandsRes, infRes, campRes, igRes] = await Promise.all([
    supabase
      .from("brand_accounts")
      .select("id, brand_name, instagram_handle")
      .eq("workspace_id", workspaceId)
      .eq("is_active", true)
      .order("brand_name", { ascending: true }),
    supabase
      .from("influencer_channels")
      .select("id, influencer_handle, display_name")
      .eq("workspace_id", workspaceId)
      .eq("is_active", true),
    supabase
      .from("campaigns")
      .select("id, name")
      .eq("workspace_id", workspaceId),
    supabase
      .from("instagram_accounts")
      .select("id, username")
      .eq("workspace_id", workspaceId)
      .eq("is_active", true),
  ]);

  const brands = (brandsRes.data ?? []) as Array<{
    id: string;
    brand_name: string;
    instagram_handle: string;
  }>;
  const influencers = (infRes.data ?? []) as Array<{
    id: string;
    influencer_handle: string;
    display_name: string | null;
  }>;
  const campaigns = (campRes.data ?? []) as Array<{ id: string; name: string }>;
  const igAccounts = (igRes.data ?? []) as Array<{ id: string; username: string }>;

  const brandById = new Map(brands.map((b) => [b.id, b]));
  const infById = new Map(influencers.map((i) => [i.id, i]));
  const campById = new Map(campaigns.map((c) => [c.id, c]));

  const queryReels = (withDuration: boolean) =>
    supabase
      .from("reels")
      .select(
        withDuration
          ? "id, instagram_media_id, permalink, thumbnail_url, caption, is_shared_to_feed, published_at, duration_seconds, brand_account_id, influencer_channel_id, campaign_id"
          : "id, instagram_media_id, permalink, thumbnail_url, caption, is_shared_to_feed, published_at, brand_account_id, influencer_channel_id, campaign_id"
      )
      .eq("workspace_id", workspaceId)
      .order("published_at", { ascending: false })
      .limit(1000);

  let { data: rawReels, error: reelsErr } = await queryReels(true);
  if (reelsErr?.message.includes("duration_seconds")) {
    const retry = await queryReels(false);
    rawReels = retry.data;
    reelsErr = retry.error;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const reelRows = (rawReels ?? []) as Array<Record<string, any>>;
  const reelIds = reelRows.map((r) => r.id as string);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const latestMetricByReelId = new Map<string, Record<string, any>>();
  if (reelIds.length > 0) {
    const queryMetricsChunk = (chunkIds: string[], withRetention: boolean) =>
      supabase
        .from("reel_metrics")
        .select(
          withRetention
            ? "reel_id, views, reach, likes, comments, shares, skip_rate_pct, retention_3s_pct, retention_5s_pct, retention_10s_pct, avg_watch_time_ms, total_view_time_ms, completion_rate_pct, saved, total_interactions, recorded_at"
            : "reel_id, views, reach, likes, comments, shares, recorded_at"
        )
        .in("reel_id", chunkIds)
        .order("recorded_at", { ascending: false })
        .limit(1000);

    // Batch in chunks of 30 Reels so PostgREST's 1,000-row limit never truncates older brands
    const CHUNK_SIZE = 30;
    for (let i = 0; i < reelIds.length; i += CHUNK_SIZE) {
      const chunk = reelIds.slice(i, i + CHUNK_SIZE);
      let { data: mRows, error: mErr } = await queryMetricsChunk(chunk, true);
      if (
        mErr &&
        (mErr.message.includes("skip_rate_pct") ||
          mErr.message.includes("avg_watch_time_ms"))
      ) {
        const retry = await queryMetricsChunk(chunk, false);
        mRows = retry.data;
      }

      for (const row of ((mRows ?? []) as unknown) as Array<Record<string, unknown>>) {
        const rid = row.reel_id as string;
        if (!latestMetricByReelId.has(rid)) {
          latestMetricByReelId.set(rid, row);
        }
      }
    }
  }

  const toNum = (v: unknown): number | null => {
    if (v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };

  const combined = reelRows.map((r) => {
    const m = latestMetricByReelId.get(r.id);
    const b = r.brand_account_id ? brandById.get(r.brand_account_id) : undefined;
    const inf = r.influencer_channel_id
      ? infById.get(r.influencer_channel_id)
      : undefined;
    const camp = r.campaign_id ? campById.get(r.campaign_id) : undefined;

    return {
      id: r.id as string,
      instagram_media_id: r.instagram_media_id as string,
      permalink: (r.permalink as string | null) ?? null,
      thumbnail_url: (r.thumbnail_url as string | null) ?? null,
      caption: (r.caption as string | null) ?? null,
      is_shared_to_feed: (r.is_shared_to_feed as boolean | null) ?? null,
      timestamp: r.published_at as string,
      published_at: r.published_at as string,
      duration_seconds: toNum(r.duration_seconds),
      brand_account_id: (r.brand_account_id as string | null) ?? null,
      brand_name: b?.brand_name ?? null,
      instagram_handle: b?.instagram_handle ?? null,
      influencer_channel_id: (r.influencer_channel_id as string | null) ?? null,
      influencer_handle: inf?.influencer_handle ?? null,
      influencer_display_name: inf?.display_name ?? null,
      campaign_id: (r.campaign_id as string | null) ?? null,
      campaign_name: camp?.name ?? null,
      views: toNum(m?.views),
      reach: toNum(m?.reach),
      likes: toNum(m?.likes),
      comments: toNum(m?.comments),
      shares: toNum(m?.shares),
      skip_rate_pct: toNum(m?.skip_rate_pct),
      retention_3s_pct: toNum(m?.retention_3s_pct),
      retention_5s_pct: toNum(m?.retention_5s_pct),
      retention_10s_pct: toNum(m?.retention_10s_pct),
      avg_watch_time_ms: toNum(m?.avg_watch_time_ms),
      total_view_time_ms: toNum(m?.total_view_time_ms),
      completion_rate_pct: toNum(m?.completion_rate_pct),
      saved: toNum(m?.saved),
      total_interactions: toNum(m?.total_interactions),
      recorded_at: (m?.recorded_at as string | null) ?? null,
    };
  });

  // Deduplicate Trial Reels using existing helper (pass numeric views/likes for deduplication)
  const { kept } = filterTrialReelDuplicates(
    combined.map((item) => ({
      ...item,
      views: item.views ?? 0,
      likes: item.likes ?? 0,
    }))
  );

  // Restore exact null-vs-zero values from combined
  const keptIds = new Set(kept.map((k) => k.id));
  const finalReels: HookReelInput[] = combined.filter((c) => keptIds.has(c.id));

  return (
    <HookIntelligenceDashboard
      reels={finalReels}
      brands={brands}
      influencers={influencers}
      campaigns={campaigns}
      igAccounts={igAccounts}
    />
  );
}

export default function HookIntelligencePage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          Loading Hook Intelligence...
        </div>
      }
    >
      <HookIntelligenceContent />
    </Suspense>
  );
}
