"use client";

import Link from "next/link";
import { TopBar } from "@/components/ui";
import { useRate } from "./RateContext";

export default function RateBar({ here }: { here: "list" | "summary" | "model" }) {
  const { session, season } = useRate();
  const link = (href: string, label: string, active: boolean) => (
    <Link href={href} aria-current={active ? "page" : undefined}
      className={`px-2.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap ${active ? "text-accent" : "text-muted hover:text-foreground"}`}>
      {label}
    </Link>
  );
  return (
    <TopBar season={season.name} name={session.name}>
      {link("/rate", "דגמים", here === "list")}
      {link("/rate/summary", "הסיכום שלי", here === "summary")}
      {session.role === "admin" && link("/admin", "ניהול", false)}
    </TopBar>
  );
}
