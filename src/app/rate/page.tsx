"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { Choice, Empty, LevelBadge, Notice, Photo, Progress, SearchBox, Segments } from "@/components/ui";
import { matches, unique } from "@/lib/client";
import RateBar from "./RateBar";
import { useRate } from "./RateContext";

export default function RateListPage() {
  const { models, rated, season, lastId } = useRate();
  const [query, setQuery] = useState("");
  const [state, setState] = useState<"all" | "todo" | "done">("all");
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState("");
  const [gender, setGender] = useState("");

  const inBrand = models.filter((m) => !brand || m.brand === brand);
  const brands = unique(models.map((m) => m.brand));
  const categories = unique(inBrand.map((m) => m.category));
  const genders = unique(inBrand.map((m) => m.gender));
  const shown = inBrand.filter(
    (m) =>
      (state === "all" || (state === "done") === (m.myRating !== null)) &&
      (!category || m.category === category) &&
      (!gender || m.gender === gender) &&
      matches(query, m.name, m.sku, m.brand)
  );
  const last = models.find((m) => m.id === lastId && m.myRating === null);
  const next = last ?? models.find((m) => m.myRating === null);

  return (
    <>
      <RateBar here="list" />
      <main className="max-w-5xl mx-auto p-4 pb-12 space-y-5">
        <section className="card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold">{rated === models.length && rated > 0 ? "סיימת לדרג את הקולקציה" : "מה להביא לעונה?"}</h1>
              <p className="text-sm text-muted mt-0.5">{rated} מתוך {models.length} דגמים דורגו</p>
            </div>
            {season.ratingOpen && next && (
              <Link href={`/rate/${next.id}`} className="btn btn-primary min-h-12 px-6">
                {rated === 0 ? "התחלת דירוג" : "המשך לדרג"} <ChevronLeft size={18} />
              </Link>
            )}
          </div>
          <Progress value={rated} total={models.length} label="התקדמות הדירוג" />
        </section>
        {!season.ratingOpen && <Notice type="info">שלב הדירוג הסתיים. אפשר לראות את הדירוגים שלך, אבל לא לשנות אותם.</Notice>}

        {models.length === 0 ? (
          <Empty title="אין עדיין דגמים לדירוג">הדגמים יופיעו כאן אחרי שהמנהל יעלה את הקטלוג.</Empty>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <SearchBox value={query} onChange={setQuery} placeholder="חיפוש שם, מותג או קוד" />
              {brands.length > 1 && <Choice label="מותג" all="כל המותגים" value={brand} options={brands} onChange={(v) => { setBrand(v); setCategory(""); setGender(""); }} />}
              {categories.length > 1 && <Choice label="משפחה" all="כל המשפחות" value={category} options={categories} onChange={setCategory} />}
              {genders.length > 1 && <Choice label="מין" all="כל המינים" value={gender} options={genders} onChange={setGender} />}
              <Segments label="מצב דירוג" value={state} onChange={setState} options={[{ id: "all", label: "הכל" }, { id: "todo", label: "טרם דורגו" }, { id: "done", label: "דורגו" }]} />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {shown.map((m) => (
                <Link key={m.id} href={`/rate/${m.id}`} className="card overflow-hidden hover:border-muted transition">
                  <div className="relative">
                    <Photo file={m.images[0]} alt={m.name} className="aspect-square" />
                    {m.myRating && <span className="absolute bottom-2 right-2"><LevelBadge level={m.myRating} /></span>}
                  </div>
                  <div className="p-3">
                    <p className="text-sm font-medium truncate">{m.name}</p>
                    <p className="text-xs text-muted truncate"><bdi>{m.sku}</bdi></p>
                  </div>
                </Link>
              ))}
            </div>
            {shown.length === 0 && <Empty title="לא נמצאו דגמים מתאימים" />}
          </>
        )}
      </main>
    </>
  );
}
