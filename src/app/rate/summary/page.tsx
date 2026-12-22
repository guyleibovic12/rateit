"use client";

import Link from "next/link";
import { useState } from "react";
import { Choice, Empty, LevelBadge, Photo } from "@/components/ui";
import { unique, useLoad, groupBy } from "@/lib/client";
import { LEVELS, type Level } from "@/lib/levels";
import RateBar from "../RateBar";
import { useRate } from "../RateContext";

const dayOf = (at: string) =>
  new Date(at.replace(" ", "T") + "Z").toLocaleDateString("he-IL", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Jerusalem" });

export default function MySummaryPage() {
  const { models, rated } = useRate();
  const { data } = useLoad<{ ratings: { modelId: string; updated_at: string }[] }>("/api/ratings");
  const [level, setLevel] = useState<Level | null>(null);
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState("");

  const mine = models.filter((m) => m.myRating !== null);
  const when = new Map(data?.ratings.map((r) => [r.modelId, r.updated_at]));
  const brands = unique(mine.map((m) => m.brand));
  const categories = unique(mine.filter((m) => !brand || m.brand === brand).map((m) => m.category));
  const shown = mine
    .filter((m) => (!level || m.myRating === level) && (!brand || m.brand === brand) && (!category || m.category === category))
    .sort((a, b) => (when.get(b.id) ?? "").localeCompare(when.get(a.id) ?? ""));
  const days = groupBy(shown, (m) => (when.has(m.id) ? dayOf(when.get(m.id)!) : "היום"));

  return (
    <>
      <RateBar here="summary" />
      <main className="max-w-3xl mx-auto p-4 pb-12 space-y-5">
        <div>
          <h1 className="text-2xl font-bold">הסיכום שלי</h1>
          <p className="text-sm text-muted mt-1">דירגת {rated} מתוך {models.length} דגמים{rated < models.length && `, נשארו ${models.length - rated}`}</p>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {LEVELS.map((l) => (
            <button key={l.value} onClick={() => setLevel(level === l.value ? null : l.value)} aria-pressed={level === l.value}
              className={`lvl-${l.value} rounded-2xl border p-3 text-center cursor-pointer transition ${level === l.value ? "lvl-solid" : "bg-surface border-border"}`}>
              <span className="block text-2xl font-bold">{mine.filter((m) => m.myRating === l.value).length}</span>
              <span className="block text-[11px] mt-0.5">{l.short}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {brands.length > 1 && <Choice label="מותג" all="כל המותגים" value={brand} options={brands} onChange={(v) => { setBrand(v); setCategory(""); }} />}
          {categories.length > 1 && <Choice label="משפחה" all="כל המשפחות" value={category} options={categories} onChange={setCategory} />}
        </div>
        {shown.length === 0 && <Empty title={mine.length ? "אין דירוגים שמתאימים לסינון" : "עדיין לא דירגת"}><Link className="btn" href="/rate">לרשימת הדגמים</Link></Empty>}
        {[...days].map(([day, list]) => (
          <section key={day}>
            <h2 className="text-sm text-muted mb-2">{day}</h2>
            <div className="card divide-y divide-border overflow-hidden">
              {list.map((m) => (
                <Link key={m.id} href={`/rate/${m.id}`} className="flex items-center gap-3 p-3 hover:bg-surface-2">
                  <Photo file={m.images[0]} alt="" className="w-12 h-12 rounded-lg shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{m.name}</p>
                    <p className="text-xs text-muted truncate"><bdi>{m.sku}</bdi></p>
                  </div>
                  <LevelBadge level={m.myRating} />
                </Link>
              ))}
            </div>
          </section>
        ))}
      </main>
    </>
  );
}
