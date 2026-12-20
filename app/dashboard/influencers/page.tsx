import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { requireAdminUser } from "@/lib/auth";
import {
  createAdminClient,
  getOrCreateActiveWorkspace,
} from "@/lib/supabase/admin";
import { InfluencersClient } from "@/components/influencers-client";
import type { InfluencerChannel } from "@/lib/types";

async function InfluencersContent() {
  await connection();
  const auth = await requireAdminUser();
  if (!auth.ok) {
    redirect("/dashboard");
  }

  const supabase = createAdminClient();
  const workspace = await getOrCreateActiveWorkspace(supabase);

  const { data } = await supabase
    .from("influencer_channels")
    .select("*")
    .eq("workspace_id", workspace.id)
    .order("created_at", { ascending: false });

  return (
    <InfluencersClient
      initialInfluencers={(data ?? []) as InfluencerChannel[]}
    />
  );
}

export default function InfluencersPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-slate-500">
          Loading influencer routing...
        </div>
      }
    >
      <InfluencersContent />
    </Suspense>
  );
}
