"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import DepthPhoto from "@/components/DepthPhoto";
import type { Level } from "@/lib/levels";
import { useRate } from "../RateContext";
import ThemeToggle from "@/components/ThemeToggle";

const SCORES = [
  { value: 1, label: "לא להביא", detail: undefined, className: "lvl-1 lvl-solid" },
  { value: 2, label: "להביא", detail: "בלי השלמות", className: "lvl-2 lvl-solid" },
  { value: 3, label: "דגם טוב", detail: "2 קרטונים", className: "lvl-3 lvl-solid" },
  { value: 4, label: "דגם מצוין", detail: "להביא הרבה", className: "lvl-4 lvl-solid" },
] as const;

export default function RateModelPage() {
  return <Suspense><RateModel /></Suspense>;
}

function RateModel() {
  const { session, models, rated: ratedCount, season, setLastId, rate: save, error } = useRate();
  const router = useRouter();
  const id = useSearchParams().get("id");

  const [imageIdx, setImageIdx] = useState(0);
  const [saving, setSaving] = useState(false);
  const advanceTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  function clearPendingAdvance() {
    if (advanceTimeout.current) {
      clearTimeout(advanceTimeout.current);
      advanceTimeout.current = null;
    }
  }

  useEffect(() => clearPendingAdvance, []);

  const index = useMemo(
    () => models.findIndex((m) => m.id === id),
    [models, id]
  );
  const current = index >= 0 ? models[index] : null;

  const currentId = current?.id;
  useEffect(() => {
    if (currentId) setLastId(currentId);
  }, [currentId, setLastId]);

  const goNext = useCallback(() => {
    clearPendingAdvance();
    if (index < 0) return;
    if (index < models.length - 1) {
      router.push(`/rate/model?id=${models[index + 1].id}`);
    } else {
      router.push("/rate");
    }
  }, [models, index, router]);

  const goPrev = useCallback(() => {
    clearPendingAdvance();
    if (index <= 0) return;
    router.push(`/rate/model?id=${models[index - 1].id}`);
  }, [models, index, router]);

  const rate = useCallback(
    async (score: Level) => {
      if (!current || saving || !season.open) return;
      clearPendingAdvance();
      setSaving(true);
      const clearing = current.myRating === score;
      const saved = await save(current.id, clearing ? null : score);
      setSaving(false);
      if (saved && !clearing) advanceTimeout.current = setTimeout(goNext, 350);
    },
    [current, saving, season.open, save, goNext]
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (["1", "2", "3", "4"].includes(e.key)) {
        void rate(Number(e.key) as Level);
      } else if (e.key === "ArrowLeft") {
        goNext();
      } else if (e.key === "ArrowRight") {
        goPrev();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rate, goNext, goPrev]);

  if (!current) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6 text-center">
        <p className="text-muted">דגם לא נמצא</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex flex-col">
      <header className="flex items-center justify-between px-4 py-3 border-b border-border">
        <button onClick={() => router.push("/rate")} className="text-muted text-sm">
          → בית
        </button>
        <span className="text-sm text-muted">
          {ratedCount} מתוך {models.length} דורגו
        </span>
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium truncate max-w-[100px]">{session.user?.name}</span>
          <ThemeToggle />
        </div>
      </header>

      <div className="flex-1 flex flex-col px-4 py-4 max-w-md w-full mx-auto">
        <div className="relative aspect-square w-full rounded-2xl bg-white overflow-hidden border border-border mb-4">
          <DepthPhoto file={current.images[imageIdx]} alt={current.name} />

          {current.images.length > 1 && (
            <div className="absolute bottom-3 inset-x-0 flex pointer-events-none justify-center gap-1.5">
              {current.images.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setImageIdx(i)}
                  aria-label={`תמונה ${i + 1}`}
                  className={`pointer-events-auto h-2 w-2 rounded-full transition ${
                    i === imageIdx ? "bg-accent w-6" : "bg-black/15"
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        <div className="text-center mb-5 space-y-1">
          <h1 className="text-xl font-bold">{current.name}</h1>
          <p className="text-muted text-sm">
            {[current.brand, current.category, current.sku].filter(Boolean).join(" · ")}
          </p>
          {current.notes && <p className="text-muted text-sm pt-1">{current.notes}</p>}
        </div>

        {error && <p className="text-danger text-sm text-center mb-2">{error}</p>}
        {!season.open && <p className="text-muted text-sm text-center mb-2">הדירוג סגור כרגע</p>}
        <div className="grid grid-cols-2 gap-2">
          {SCORES.map((s) => (
            <button
              key={s.value}
              disabled={saving || !season.open}
              aria-pressed={current.myRating === s.value}
              onClick={() => rate(s.value)}
              className={`rounded-xl py-4 px-2 font-semibold transition active:scale-[0.97] disabled:opacity-50 ${
                current.myRating === s.value ? s.className : "bg-surface-2 text-foreground border border-border"
              }`}
            >
              <span className="block text-lg leading-none">{s.value}</span>
              <span className="block text-sm mt-1.5">{s.label}</span>
              {s.detail && <span className="block text-xs opacity-80 mt-0.5">{s.detail}</span>}
            </button>
          ))}
        </div>
        <p className="text-center text-muted text-xs mt-2">
          אפשר להקיש 1-4 במקלדת, חצים לניווט, ולחיצה חוזרת על אותו ציון מבטלת אותו
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            onClick={goPrev}
            disabled={index === 0}
            className="rounded-xl border border-border py-3.5 font-medium text-muted disabled:opacity-40 active:scale-[0.98] transition"
          >
            → הקודם
          </button>
          <button
            onClick={goNext}
            className="rounded-xl border border-border py-3.5 font-medium text-muted active:scale-[0.98] transition"
          >
            {index === models.length - 1 ? "סיום" : current.myRating !== null ? "הבא ←" : "דלג ←"}
          </button>
        </div>
      </div>
    </main>
  );
}
