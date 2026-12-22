"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { ClipboardList, Images, LayoutDashboard, ExternalLink, Package, Star, Store } from "lucide-react";
import AdminLogin from "./AdminLogin";
import { Loading, TopBar } from "@/components/ui";
import { logout, useSession } from "@/lib/client";

// In the order the season runs.
const NAV = [
  { href: "/admin", label: "העונה", icon: LayoutDashboard },
  { href: "/admin/items", label: "קטלוג", icon: Package },
  { href: "/admin/photos", label: "תמונות", icon: Images },
  { href: "/admin/ratings", label: "דירוגים", icon: Star },
  { href: "/admin/stores", label: "סניפים", icon: Store },
  { href: "/admin/orders", label: "הזמנות", icon: ClipboardList },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { session, season, error, reload } = useSession();
  const ready = !!session?.admin;
  const nav = useRef<HTMLElement>(null);
  // On a phone the menu scrolls sideways: keep the current screen in view.
  useEffect(() => {
    nav.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [path, ready]);
  if (!session) return <Loading error={error} />;
  if (!session.admin) return <AdminLogin onDone={reload} />;
  return (
    <>
      <TopBar season={season?.name} name={session.user?.name ?? ""} onLogout={() => void logout("/admin")} />
      <div className="max-w-7xl mx-auto lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-6 lg:px-4">
        <nav ref={nav} aria-label="ניהול" className="flex lg:flex-col gap-1 overflow-x-auto no-scrollbar px-4 pt-3 lg:px-0 lg:pt-6 lg:sticky lg:top-16 lg:self-start">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
              className={`flex items-center gap-2.5 rounded-xl px-3 min-h-11 text-sm font-medium whitespace-nowrap ${path === href ? "bg-surface border border-border text-accent" : "text-muted hover:text-foreground border border-transparent"}`}>
              <Icon size={18} /> {label}
            </Link>
          ))}
          <Link href="/rate" className="flex items-center gap-2.5 rounded-xl px-3 min-h-11 text-sm font-medium whitespace-nowrap text-muted hover:text-foreground lg:mt-3 lg:border-t lg:border-border lg:rounded-none">
            <ExternalLink size={18} /> מסך המשתמשים
          </Link>
        </nav>
        <main className="p-4 lg:px-0 lg:py-6 pb-14 space-y-5 min-w-0">{children}</main>
      </div>
    </>
  );
}
