"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, Images, LayoutDashboard, Package, Star, Store } from "lucide-react";
import { Loading, TopBar } from "@/components/ui";
import { useSession } from "@/lib/client";

// In the order the season runs.
const NAV = [
  { href: "/", label: "העונה", icon: LayoutDashboard },
  { href: "/items", label: "קטלוג", icon: Package },
  { href: "/photos", label: "תמונות", icon: Images },
  { href: "/ratings", label: "דירוגים", icon: Star },
  { href: "/stores", label: "סניפים", icon: Store },
  { href: "/orders", label: "הזמנות", icon: ClipboardList },
];

export default function AdminFrame({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { session, season, error } = useSession();
  if (!session) return <Loading error={error} />;
  return (
    <>
      <TopBar season={season?.name} name="" onLogout={null} />
      <div className="max-w-7xl mx-auto lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-6 lg:px-4">
        <nav aria-label="ניהול" className="grid grid-cols-6 fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-border px-1 pt-1 pb-[max(.25rem,env(safe-area-inset-bottom))] lg:flex lg:flex-col lg:gap-1 lg:sticky lg:top-16 lg:self-start lg:bg-transparent lg:border-0 lg:p-0 lg:pt-6">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
              className={`flex flex-col lg:flex-row items-center justify-center lg:justify-start gap-1 lg:gap-2.5 rounded-xl lg:px-3 min-h-13 lg:min-h-11 text-[11px] lg:text-sm font-medium whitespace-nowrap border border-transparent ${path === href ? "text-accent lg:bg-surface lg:border-border" : "text-muted hover:text-foreground"}`}>
              <Icon size={18} /> {label}
            </Link>
          ))}
        </nav>
        <main className="p-4 lg:px-0 lg:py-6 pb-28 lg:pb-14 space-y-5 min-w-0">{children}</main>
      </div>
    </>
  );
}
