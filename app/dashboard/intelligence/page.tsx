import { Suspense } from "react";
import { connection } from "next/server";
import { IntelligenceDashboard } from "@/components/intelligence-dashboard";
import { fetchWorkspaceReelsWithMetrics } from "@/mcp-server/src/supabase";

async function IntelligenceContent() {
  await connection();
  const { reels, brands } = await fetchWorkspaceReelsWithMetrics();

  return (
    <IntelligenceDashboard
      reels={reels}
      brands={brands.map((b) => ({
        id: b.id,
        brand_name: b.brand_name,
        instagram_handle: b.instagram_handle,
      }))}
    />
  );
}

export default function IntelligencePage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          Loading 88_Stream Intelligence...
        </div>
      }
    >
      <IntelligenceContent />
    </Suspense>
  );
}
