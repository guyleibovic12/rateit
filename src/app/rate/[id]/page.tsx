"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Empty, Notice, Photo, Progress } from "@/components/ui";
import { LEVELS, type Level } from "@/lib/levels";
import RateBar from "../RateBar";
import { useRate } from "../RateContext";

export default function RateModelPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { models, rated, rate, season, setLastId, error } = useRate();
  const [photo, setPhoto] = useState(0);
  const [saving, setSaving] = useState(false);
  const advance = useRef<ReturnType<typeof setTimeout> | null>(null);

  const index = models.findIndex((m) => m.id === id);
  const model = models[index];
  const prevId = models[index - 1]?.id;
  const nextId = models[index + 1]?.id;

  const go = useCallback((to?: string) => {
    if (advance.current) clearTimeout(advance.current);
    router.push(to ? `/rate/${to}` : "/rate");
  }, [router]);

  useEffect(() => {
    if (model) setLastId(model.id);
  }, [model, setLastId]);
  useEffect(() => () => { if (advance.current) clearTimeout(advance.current); }, []);

  const choose = useCallback(async (score: Level) => {
    if (!model || saving || !season.ratingOpen) return;
    if (advance.current) clearTimeout(advance.current);
    setSaving(true);
    const clearing = model.myRating === score;
    const saved = await rate(model.id, clearing ? null : score);
    setSaving(false);
    // Leave the choice visible for a moment before moving on.
    if (saved && !clearing) advance.current = setTimeout(() => go(nextId), 350);
  }, [model, saving, season.ratingOpen, rate, go, nextId]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[1-4]$/.test(e.key)) void choose(Number(e.key) as Level);
      else if (e.key === "ArrowLeft") go(nextId);
      else if (e.key === "ArrowRight" && prevId) go(prevId);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [choose, go, nextId, prevId]);

  if (!model) return <><RateBar here="model" /><Empty title="הדגם לא נמצא" /></>;

  return (
    <>
      <RateBar here="model" />
      <main className="max-w-5xl mx-auto p-4 pb-10 space-y-4">
        <div className="flex items-center gap-3 text-xs text-muted">
          <span className="whitespace-nowrap">{index + 1} מתוך {models.length}</span>
          <div className="flex-1"><Progress value={rated} total={models.length} label="התקדמות הדירוג" /></div>
          <span className="whitespace-nowrap">{rated} דורגו</span>
        </div>
        <div className="grid md:grid-cols-2 gap-5 md:gap-8 md:items-center">
          <div>
            <Photo file={model.images[photo] ?? model.images[0]} alt={model.name} className="w-full aspect-[4/3] md:aspect-square rounded-2xl border border-border" />
            {model.images.length > 1 && (
              <div className="flex gap-2 mt-2 overflow-x-auto no-scrollbar">
                {model.images.map((f, i) => (
                  <button key={f} onClick={() => setPhoto(i)} aria-label={`תמונה ${i + 1}`} aria-pressed={i === photo}
                    className={`shrink-0 rounded-lg overflow-hidden border-2 cursor-pointer ${i === photo ? "border-accent" : "border-border"}`}>
                    <Photo file={f} alt="" className="w-14 h-14" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="space-y-4">
            <div>
              <h1 className="text-xl md:text-2xl font-bold">{model.name}</h1>
              <p className="text-sm text-muted mt-1">
                {[model.brand, model.category, model.gender, model.sizes && `מידות ${model.sizes}`].filter(Boolean).join(" · ")}
                {model.sku && <> <bdi className="whitespace-nowrap">({model.sku})</bdi></>}
              </p>
              {model.notes && <p className="text-sm mt-2">{model.notes}</p>}
            </div>
            {error && <Notice>{error}</Notice>}
            {!season.ratingOpen && <Notice type="info">שלב הדירוג הסתיים.</Notice>}
            <div className="grid grid-cols-2 gap-2.5">
              {LEVELS.map((l) => (
                <button key={l.value} onClick={() => void choose(l.value)} disabled={saving || !season.ratingOpen} aria-pressed={model.myRating === l.value}
                  className={`lvl-${l.value} rounded-2xl border p-3.5 text-right transition cursor-pointer active:scale-[0.98] disabled:cursor-default ${model.myRating === l.value ? "lvl-solid" : "bg-surface border-border hover:border-[var(--lvl)]"}`}>
                  <span className="text-2xl font-extrabold" style={model.myRating === l.value ? undefined : { color: "var(--lvl)" }}>{l.value}</span>
                  <span className="block font-semibold mt-1">{l.label}</span>
                  <span className="block text-xs opacity-80">{l.detail}</span>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button className="btn" disabled={!prevId} onClick={() => go(prevId)}><ChevronRight size={18} /> הקודם</button>
              <button className="btn" onClick={() => go(nextId)}>{nextId ? (model.myRating ? "הבא" : "דילוג") : "סיום"} <ChevronLeft size={18} /></button>
            </div>
            <p className="hidden md:block text-xs text-muted">מקלדת: 1 עד 4 לדירוג, חצים למעבר. לחיצה חוזרת על ציון מבטלת אותו.</p>
          </div>
        </div>
      </main>
    </>
  );
}
