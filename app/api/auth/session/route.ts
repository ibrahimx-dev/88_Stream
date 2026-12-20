import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/auth";

/**
 * Verifies the current Supabase session and returns user role & profile.
 * GET /api/auth/session
 */
export async function GET() {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status }
    );
  }

  return NextResponse.json({
    ok: true,
    userId: auth.profile.id,
    email: auth.profile.email,
    full_name: auth.profile.full_name,
    role: auth.profile.role,
  });
}
