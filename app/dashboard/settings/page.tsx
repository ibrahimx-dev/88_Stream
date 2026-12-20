import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { requireAdminUser, type AuthenticatedProfile } from "@/lib/auth";
import {
  createAdminClient,
  getOrCreateActiveWorkspace,
} from "@/lib/supabase/admin";
import { SettingsClient } from "@/components/settings-client";

async function SettingsContent() {
  await connection();
  const auth = await requireAdminUser();
  if (!auth.ok) {
    redirect("/dashboard");
  }

  const supabase = createAdminClient();
  const workspace = await getOrCreateActiveWorkspace(supabase);

  const { data: userRows } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, created_at")
    .order("created_at", { ascending: true });

  return (
    <div className="space-y-8">
      <SettingsClient
        initialWorkspace={workspace}
        currentUser={auth.profile}
        initialUsers={(userRows ?? []) as AuthenticatedProfile[]}
      />
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-slate-500">
          Loading workspace settings...
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}
