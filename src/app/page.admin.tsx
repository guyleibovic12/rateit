"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Settings } from "lucide-react";
import { CopyButton } from "@/components/admin";
import { Loading, Modal, Notice, PageTitle, Progress } from "@/components/ui";
import { api, errorText, fmtDay, many, num, useLoad } from "@/lib/client";
import type { Season } from "@/lib/types";

type Counts = Record<
  "items" | "withPhoto" | "missingPairs" | "unassignedPhotos" | "raters" | "ratings" | "ratedItems" | "shoes" | "stores" | "submitted" | "cartons" | "pairs",
  number
>;

/** What the manager does in a season, in order. */
interface Step { title: string; text: string; href: string; to?: string; cta: string; done: boolean; progress?: [number, number] }

export default function SeasonPage() {
  const { data, error, reload } = useLoad<{ season: Season; counts: Counts; waiting: { id: string; name: string; started: number }[] }>("/api/admin/overview");
  const [editing, setEditing] = useState(false);
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading error={error} />;
  const { season, counts: c, waiting } = data;

  async function toggle() {
    if (!confirm(season.open ? "לסגור את הדירוג וההזמנות? אף אחד לא יוכל לשנות עד שתפתחו שוב." : "לפתוח את הדירוג וההזמנות?")) return;
    setBusy(true);
    try {
      await api("/api/season", "PATCH", { open: !season.open });
      setActionError("");
      await reload();
    } catch (e) {
      setActionError(errorText(e));
    }
    setBusy(false);
  }

  const noPhoto = c.items - c.withPhoto;
  const steps: Step[] = [
    {
      title: "קטלוג", href: "/items", done: c.items > 0 && !c.missingPairs,
      text: !c.items ? "מעלים את כרטיס הפריט מפריוריטי."
        : c.missingPairs ? `ל${c.missingPairs === 1 ? "דגם אחד" : `-${num(c.missingPairs)} דגמים`} חסר מספר זוגות בקרטון, ולכן אי אפשר להזמין אותם.`
        : `${many(c.items, "דגם אחד", "דגמים")} מוכנים.`,
      cta: !c.items ? "העלאת קובץ" : c.missingPairs ? "השלמה" : "לקטלוג", to: c.missingPairs ? "/items?show=pairs" : "/items",
    },
    {
      title: "תמונות", href: "/photos", done: c.items > 0 && !noPhoto && !c.unassignedPhotos,
      text: [noPhoto > 0 && `${many(noPhoto, "דגם אחד", "דגמים")} בלי תמונה.`, c.unassignedPhotos > 0 && (c.unassignedPhotos === 1 ? "תמונה אחת לא שויכה לדגם." : `${num(c.unassignedPhotos)} תמונות לא שויכו לדגם.`)].filter(Boolean).join(" ")
        || (c.items ? "לכל הדגמים יש תמונה." : "מעלים אחרי שיש קטלוג."),
      cta: noPhoto || c.unassignedPhotos ? "השלמה" : "לתמונות",
    },
    {
      title: "סניפים", href: "/stores", done: c.stores > 0,
      text: c.stores ? `${many(c.stores, "סניף אחד", "סניפים")} עם קוד כניסה.` : "מוסיפים את הסניפים ומקבלים קוד לכל אחד.",
      cta: c.stores ? "לסניפים" : "הוספת סניפים",
    },
    {
      title: "דירוגים", href: "/ratings", done: c.shoes > 0 && c.ratedItems === c.shoes, progress: [c.ratedItems, c.shoes],
      text: `${num(c.ratedItems)} מתוך ${num(c.shoes)} דגמים דורגו, על ידי ${many(c.raters, "מדרג אחד", "מדרגים")}.`, cta: "לדירוגים",
    },
    {
      title: "הזמנות", href: "/orders", done: c.stores > 0 && c.submitted === c.stores, progress: [c.submitted, c.stores],
      text: `${c.submitted} מתוך ${c.stores} סניפים שלחו.${c.cartons ? ` ${many(c.cartons, "קרטון אחד", "קרטונים")}, ${num(c.pairs)} זוגות.` : ""}`, cta: "להזמנות",
    },
  ];
  const next = steps.find((s) => !s.done);

  return (
    <>
      <PageTitle title={season.name} sub={season.deadline ? `הזמנות עד ${fmtDay(season.deadline)}` : "לא נקבע תאריך אחרון להזמנות"}>
        <button className="btn" onClick={() => setEditing(true)}><Settings size={17} /> הגדרות</button>
      </PageTitle>
      {(actionError || error) && <Notice>{actionError || error}</Notice>}
      <section className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2.5 font-semibold">
          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${!season.open ? "bg-muted" : season.orderingOpen ? "bg-success" : "bg-accent"}`} />
          {!season.open ? "הדירוג וההזמנות סגורים." : !season.orderingOpen ? "התאריך האחרון עבר: אפשר לדרג, אי אפשר להזמין." : "הדירוג וההזמנות פתוחים."}
        </p>
        <div className="flex flex-wrap gap-2">
          {season.open && !season.orderingOpen && <button className="btn btn-primary" onClick={() => setEditing(true)}>הארכת התאריך</button>}
          <button className={`btn ${season.open ? "" : "btn-primary"}`} disabled={busy} onClick={() => void toggle()}>{season.open ? "סגירת הדירוג וההזמנות" : "פתיחת הדירוג וההזמנות"}</button>
        </div>
      </section>
      {season.param22 && <Notice type="info">מוצגים רק דגמים שפרמטר 22 שלהם הוא {season.param22}. <Link className="underline font-medium" href="/items">שינוי בקטלוג</Link></Notice>}

      <div className="grid xl:grid-cols-[minmax(0,1fr)_20rem] gap-4 items-start">
        <ol className="card divide-y divide-border">
          {steps.map((s, i) => (
            <li key={s.href} className="p-4 flex flex-wrap sm:flex-nowrap items-center gap-x-4 gap-y-3">
              <span className={`w-9 h-9 rounded-full grid place-items-center shrink-0 font-bold text-sm ${s.done ? "lvl-4 lvl-soft" : s === next ? "bg-accent text-on-accent" : "bg-surface-2 text-muted"}`}>
                {s.done ? <Check size={18} aria-label="הושלם" /> : i + 1}
              </span>
              <div className="flex-1 min-w-0 basis-40">
                <h2 className="font-semibold">{s.title}</h2>
                <p className="text-sm text-muted mt-0.5">{s.text}</p>
                {s.progress && s.progress[1] > 0 && !s.done && <div className="mt-2 max-w-sm"><Progress value={s.progress[0]} total={s.progress[1]} label={s.title} /></div>}
              </div>
              <Link className={`btn btn-sm !min-h-10 ${s === next ? "btn-primary max-sm:w-full" : ""}`} href={s.to ?? s.href}>{s.cta}</Link>
            </li>
          ))}
        </ol>
        {c.stores > 0 && (
          <section className="card p-4 space-y-3">
            <h2 className="font-semibold">{waiting.length ? `עוד לא שלחו הזמנה (${waiting.length})` : "כל הסניפים שלחו הזמנה"}</h2>
            {waiting.length > 0 && (
              <>
                <ul className="text-sm max-h-72 overflow-y-auto divide-y divide-border">
                  {waiting.map((s) => <li key={s.id} className="py-2 flex justify-between gap-3"><span>{s.name}</span><span className="text-xs text-muted shrink-0">{s.started ? "באמצע" : "לא התחילו"}</span></li>)}
                </ul>
                <CopyButton label="העתקת הרשימה" text={waiting.map((s) => s.name).join("\n")} />
              </>
            )}
          </section>
        )}
      </div>
      {editing && <SeasonForm season={season} onClose={() => setEditing(false)} onSaved={reload} />}
    </>
  );
}

function SeasonForm({ season, onClose, onSaved }: { season: Season; onClose: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(season.name);
  const [deadline, setDeadline] = useState(season.deadline ?? "");
  const [rules, setRules] = useState(season.rules);
  const [error, setError] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/season", "PATCH", { name, deadline: deadline || null, rules });
      await onSaved();
      onClose();
    } catch (err) {
      setError(errorText(err));
    }
  }
  const number = (label: string, value: number, min: number, onChange: (n: number) => void) => (
    <label key={label} className="flex items-center justify-between gap-3 text-sm">{label}
      <input className="input !w-20 text-center shrink-0" type="number" min={min} max={999} required value={Number.isNaN(value) ? "" : value} onChange={(e) => onChange(e.target.valueAsNumber)} />
    </label>
  );
  return (
    <Modal title="הגדרות" onClose={onClose}>
      <form className="space-y-4" onSubmit={save}>
        <label className="label"><span>שם העונה</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} placeholder="קיץ 2027" /></label>
        <label className="label"><span>יום אחרון להזמנות (לא חובה)</span><input className="input" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></label>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold mb-2">איך מכינים את הטיוטה</legend>
          {([[2, "קרטונים לדירוג 2, בלי השלמות"], [3, "קרטונים לדירוג 3, דגם טוב"], [4, "קרטונים לדירוג 4, דגם מצוין"]] as const).map(([level, label]) =>
            number(label, rules.cartons[level], 1, (n) => setRules({ ...rules, cartons: { ...rules.cartons, [level]: n } })))}
          {number("קרטון פחות לכל דגם, כשבחרו במשפחה יותר מ-", rules.crowdedAbove, 1, (n) => setRules({ ...rules, crowdedAbove: n }))}
          {number("קרטון נוסף לדגם מצוין, כשבחרו במשפחה עד", rules.fewUpTo, 0, (n) => setRules({ ...rules, fewUpTo: n }))}
          <p className="text-xs text-muted">צבע נוסף של אותו דגם מקבל קרטון אחד פחות. שינוי כאן משפיע על טיוטות חדשות בלבד.</p>
        </fieldset>
        {error && <Notice>{error}</Notice>}
        <button className="btn btn-primary w-full">שמירה</button>
      </form>
    </Modal>
  );
}
