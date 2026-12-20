import type { User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type UserRole = "admin" | "user";

export interface AuthenticatedProfile {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  created_at: string;
}

export function isAllowedAdminEmail(email: string | null | undefined): boolean {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!adminEmail || !email) {
    return false;
  }
  return email.trim().toLowerCase() === adminEmail;
}

export type AuthResult =
  | { ok: true; user: User; profile: AuthenticatedProfile }
  | { ok: false; status: 401 | 403; error: string };

export type AdminAuthResult = AuthResult;

async function resolveProfileForUser(user: User): Promise<AuthenticatedProfile> {
  const fallbackRole: UserRole = isAllowedAdminEmail(user.email)
    ? "admin"
    : "user";
  const fallbackName =
    (user.user_metadata?.full_name as string | undefined) ??
    (user.user_metadata?.name as string | undefined) ??
    null;

  try {
    const admin = createAdminClient();
    const { data: existing, error } = await admin
      .from("profiles")
      .select("id, email, full_name, role, created_at")
      .eq("id", user.id)
      .maybeSingle();

    if (error) {
      // Graceful fallback if migration 009 has not been applied yet
      return {
        id: user.id,
        email: user.email ?? "",
        full_name: fallbackName,
        role: fallbackRole,
        created_at: user.created_at,
      };
    }

    if (existing) {
      const effectiveRole: UserRole =
        isAllowedAdminEmail(user.email) || existing.role === "admin"
          ? "admin"
          : "user";

      if (effectiveRole === "admin" && existing.role !== "admin") {
        await admin
          .from("profiles")
          .update({ role: "admin" })
          .eq("id", user.id);
      }

      return {
        id: existing.id,
        email: existing.email || user.email || "",
        full_name: existing.full_name ?? fallbackName,
        role: effectiveRole,
        created_at: existing.created_at,
      };
    }

    const { data: created } = await admin
      .from("profiles")
      .insert({
        id: user.id,
        email: user.email ?? "",
        full_name: fallbackName,
        role: fallbackRole,
      })
      .select("id, email, full_name, role, created_at")
      .single();

    if (created) {
      return {
        id: created.id,
        email: created.email,
        full_name: created.full_name,
        role: created.role === "admin" ? "admin" : "user",
        created_at: created.created_at,
      };
    }
  } catch {
    // Fallback if admin client or profiles table is unavailable
  }

  return {
    id: user.id,
    email: user.email ?? "",
    full_name: fallbackName,
    role: fallbackRole,
    created_at: user.created_at,
  };
}

/**
 * Verifies the current Supabase Auth session for any authenticated user (`admin` or `user`).
 */
export async function requireAuthenticatedUser(): Promise<AuthResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const profile = await resolveProfileForUser(user);
  return { ok: true, user, profile };
}

/**
 * Verifies the current Supabase Auth session and ensures `profile.role === "admin"`.
 */
export async function requireAdminUser(): Promise<AdminAuthResult> {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) {
    return auth;
  }

  if (auth.profile.role !== "admin") {
    return {
      ok: false,
      status: 403,
      error: "Forbidden: admin role required.",
    };
  }

  return auth;
}

export function adminUnauthorizedResponse(auth: {
  status: 401 | 403;
  error: string;
}) {
  return NextResponse.json({ error: auth.error }, { status: auth.status });
}
