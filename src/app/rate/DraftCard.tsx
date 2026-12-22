"use client";

import Link from "next/link";
import { useRate } from "./RateContext";

/** The bridge from rating to ordering. It takes over the screen's main button once everything is rated. */
export default function DraftCard() {
  const { models, rated, season } = useRate();
  if (!season.orderingOpen) return null;
  const done = rated === models.length;
  return (
    <section className={`rounded-2xl border p-4 space-y-3 bg-surface ${done ? "border-accent" : "border-border"}`}>
      <div>
        <h2 className="font-bold">{done ? "סיימת לדרג! 🎉" : "אפשר כבר להכין הזמנה"}</h2>
        <p className="text-sm text-muted mt-0.5">
          נכין לך טיוטה עם כמות מוצעת לכל דגם, לפי מה שדירגת. {done ? "" : "דגמים שלא דירגת יחכו להחלטה שלך. "}אחר כך משנים מה שרוצים.
        </p>
      </div>
      <Link
        href="/shop?draft=1"
        className={`block text-center w-full rounded-xl py-3.5 font-semibold active:scale-[0.98] transition ${done ? "bg-accent text-white" : "border border-border"}`}
      >
        הכנת טיוטת הזמנה מהדירוגים שלי
      </Link>
    </section>
  );
}
