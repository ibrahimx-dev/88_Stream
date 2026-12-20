"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  LayoutDashboard,
  Sparkles,
  Target,
  Building2,
  Users,
  Settings,
  LogOut,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, adminOnly: false },
  { href: "/dashboard/intelligence", label: "Intelligence", icon: Sparkles, adminOnly: false },
  { href: "/dashboard/hook-intelligence", label: "Hook Intelligence", icon: Target, adminOnly: false },
  { href: "/dashboard/brands", label: "Brand Accounts", icon: Building2, adminOnly: true },
  { href: "/dashboard/influencers", label: "Influencer Routing", icon: Users, adminOnly: true },
  { href: "/dashboard/settings", label: "Integrations & Settings", icon: Settings, adminOnly: true },
];

export function DashboardShell({
  children,
  workspaceName,
  userEmail,
  userName,
  userRole = "user",
}: {
  children: React.ReactNode;
  workspaceName?: string;
  userEmail?: string;
  userName?: string;
  userRole?: "admin" | "user";
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const visibleNavItems = NAV_ITEMS.filter(
    (item) => !item.adminOnly || userRole === "admin"
  );

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50">
      {/* Sidebar */}
      <aside className="w-full md:w-64 md:shrink-0 border-b md:border-b-0 md:border-r border-slate-200 bg-white flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-xs font-bold text-white">
              88
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 leading-tight">
                88_Stream
              </p>
              <p className="text-[11px] text-slate-500 truncate max-w-[140px]">
                {workspaceName ?? "Agency Console"}
              </p>
            </div>
          </Link>
          <button
            type="button"
            disabled={signingOut}
            onClick={handleSignOut}
            className="inline-flex md:hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            {signingOut ? "Signing out..." : "Logout"}
          </button>
        </div>

        <nav className="flex md:flex-col gap-1 p-3 overflow-x-auto">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto hidden md:block border-t border-slate-200 p-4">
          {(userName || userEmail) && (
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                {userName && (
                  <p className="truncate text-xs font-semibold text-slate-900">
                    {userName}
                  </p>
                )}
                {userEmail && (
                  <p className="truncate text-xs text-slate-500">{userEmail}</p>
                )}
              </div>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                  userRole === "admin"
                    ? "bg-indigo-50 text-indigo-700"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {userRole}
              </span>
            </div>
          )}
          <button
            type="button"
            disabled={signingOut}
            onClick={handleSignOut}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            {signingOut ? "Signing out..." : "Logout"}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8">
          {children}
        </div>
      </main>
    </div>
  );
}
