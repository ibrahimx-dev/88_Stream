import { NextRequest, NextResponse } from "next/server";
import {
  adminUnauthorizedResponse,
  requireAdminUser,
  requireAuthenticatedUser,
  type UserRole,
} from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST /api/profile
 * Admin-only: creates a new Supabase Auth user + `stream88.profiles` row directly from 88_Stream.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAdminUser();
  if (!auth.ok) return adminUnauthorizedResponse(auth);

  const body = (await request.json().catch(() => ({}))) as {
    email?: string;
    password?: string;
    full_name?: string;
    role?: UserRole;
  };

  const email = body.email?.trim().toLowerCase();
  const password = body.password;
  const fullName = body.full_name?.trim() || null;
  const role: UserRole = body.role === "admin" ? "admin" : "user";

  if (!email || !email.includes("@")) {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400 }
    );
  }
  if (!password || password.length < 6) {
    return NextResponse.json(
      { error: "Password must be at least 6 characters." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: createdAuth, error: authErr } =
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: fullName ? { full_name: fullName } : undefined,
    });

  if (authErr || !createdAuth.user) {
    return NextResponse.json(
      { error: authErr?.message ?? "Failed to create user." },
      { status: 400 }
    );
  }

  const { data: profile, error: profErr } = await admin
    .from("profiles")
    .upsert(
      {
        id: createdAuth.user.id,
        email,
        full_name: fullName,
        role,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    )
    .select("id, email, full_name, role, created_at")
    .single();

  if (profErr) {
    return NextResponse.json({ error: profErr.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, user: profile });
}

/**
 * GET /api/profile
 * Returns the logged-in user's profile; admins also receive the full user list.
 */
export async function GET() {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return adminUnauthorizedResponse(auth);

  if (auth.profile.role !== "admin") {
    return NextResponse.json({
      profile: auth.profile,
      users: [],
    });
  }

  const admin = createAdminClient();
  const { data: users, error } = await admin
    .from("profiles")
    .select("id, email, full_name, role, created_at")
    .order("created_at", { ascending: true });

  return NextResponse.json({
    profile: auth.profile,
    users: error ? [] : (users ?? []),
  });
}

/**
 * PATCH /api/profile
 * - Any user can update their own `full_name`.
 * - Admins can update any user's `role` (`admin` | `user`).
 */
export async function PATCH(request: NextRequest) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return adminUnauthorizedResponse(auth);

  const body = (await request.json().catch(() => ({}))) as {
    full_name?: string;
    target_user_id?: string;
    role?: UserRole;
  };

  const admin = createAdminClient();

  if (body.target_user_id && body.role) {
    if (auth.profile.role !== "admin") {
      return NextResponse.json(
        { error: "Forbidden: admin role required to change user roles." },
        { status: 403 }
      );
    }

    if (body.role !== "admin" && body.role !== "user") {
      return NextResponse.json(
        { error: "Invalid role. Must be 'admin' or 'user'." },
        { status: 400 }
      );
    }

    const { data, error } = await admin
      .from("profiles")
      .update({
        role: body.role,
        updated_at: new Date().toISOString(),
      })
      .eq("id", body.target_user_id)
      .select("id, email, full_name, role, created_at")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, updatedUser: data });
  }

  const nextName =
    typeof body.full_name === "string" ? body.full_name.trim() || null : null;

  const { data, error } = await admin
    .from("profiles")
    .upsert(
      {
        id: auth.profile.id,
        email: auth.profile.email,
        full_name: nextName,
        role: auth.profile.role,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    )
    .select("id, email, full_name, role, created_at")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, profile: data });
}
