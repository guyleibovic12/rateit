"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, ChevronLeft } from "lucide-react";
import { Loading, Modal, Notice, PageTitle, Progress, Stat } from "@/components/ui";
import { api, errorText, fmtDay, many, num, useLoad } from "@/lib/client";
import type { Season, Stage } from "@/lib/types";

type Counts = Record<
  | "items" | "withPhoto" | "missingPairs" | "unassignedPhotos" | "raters" | "ratings" | "ratedItems" | "undecided"
  | "approved" | "rejected" | "orderable" | "stores" | "submitted" | "cartons" | "pairs", number>;

const STAGES: { id: Stage; title: string; now: string; next?: string }[] = [
  { id: "rating", title: "דירוג", now: "הצוות מדרג את הקולקציה. החנויות עוד לא רואות כלום.", next: "סגירת הדירוג ומעבר להחלטות" },
  { id: "decision", title: "החלטות רכש", now: "הדירוג סגור. מחליטים מה נכנס לקולקציה ובאיזו כמות מומלצת.", next: "פתיחת ההזמנות לחנויות" },
  { id: "ordering", title: "הזמנות זכיינים", now: "החנויות מזמינות מתוך הדגמים שאושרו.", next: "סגירת ההזמנות" },
  { id: "closed", title: "סיכום רכש", now: "ההזמנות סגורות. אפשר להוריד את ריכוז הרכש." },
];

export default function SeasonPage() {
  const { data, error, reload } = useLoad<{ season: Season; counts: Counts }>("/api/admin/overview");
  const [editing, setEditing] = useState(false);
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading error={error} />;
  const { season, counts: c } = data;
  const at = STAGES.findIndex((s) => s.id === season.stage);
  const stage = STAGES[at];

  async function moveTo(to: Stage) {
    const target = STAGES.findIndex((s) => s.id === to);
    const question =
      target < at ? `לחזור לשלב "${STAGES[target].title}"? הנתונים שנאספו נשמרים.`
      : to === "ordering" ? `לפתוח הזמנות? ${c.orderable} דגמים יופיעו ל-${c.stores} חנויות.${c.undecided ? ` ${c.undecided} דגמים שעוד לא הוחלט עליהם לא יופיעו.` : ""}`
      : `לעבור לשלב "${STAGES[target].title}"?`;
    if (!confirm(question)) return;
    setBusy(true);
    try {
      await api("/api/season", "PATCH", { stage: to });
      setActionError("");
      await reload();
    } catch (e) {
      setActionError(errorText(e));
    }
    setBusy(false);
  }

  const todo = [
    !c.items && { text: "הקטלוג ריק. מתחילים מהעלאת קובץ הדגמים.", href: "/admin/items", cta: "לקטלוג" },
    c.items > c.withPhoto && { text: `${many(c.items - c.withPhoto, "דגם אחד", "דגמים")} בלי תמונה`, href: "/admin/photos", cta: "העלאת תמונות" },
    c.unassignedPhotos > 0 && { text: c.unassignedPhotos === 1 ? "תמונה אחת לא שויכה לדגם" : `${c.unassignedPhotos} תמונות לא שויכו לדגם`, href: "/admin/photos", cta: "שיוך" },
    c.undecided > 0 && c.ratings > 0 && { text: c.undecided === 1 ? "דגם אחד ממתין להחלטת רכש" : `${c.undecided} דגמים ממתינים להחלטת רכש`, href: "/admin/decisions", cta: "להחלטות" },
    c.missingPairs > 0 && { text: c.missingPairs === 1 ? "לדגם אחד חסר מספר זוגות בקרטון, ולכן אי אפשר להזמין אותו" : `ל-${c.missingPairs} דגמים חסר מספר זוגות בקרטון, ולכן אי אפשר להזמין אותם`, href: "/admin/items?show=pairs", cta: "השלמה" },
    !c.stores && { text: "עוד לא הוגדרו חנויות", href: "/admin/stores", cta: "הוספת חנות" },
  ].filter((x) => !!x);

  return (
    <>
      <PageTitle title={season.name} sub={season.deadline ? `הזמנות עד ${fmtDay(season.deadline)}` : "לא נקבע תאריך אחרון להזמנות"}>
        <button className="btn" onClick={() => setEditing(true)}>הגדרות העונה</button>
      </PageTitle>
      {(actionError || error) && <Notice>{actionError || error}</Notice>}

      <section className="card p-5 space-y-5">
        <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {STAGES.map((s, i) => (
            <li key={s.id}>
              <button disabled={busy || i === at || i > at + 1} onClick={() => void moveTo(s.id)} aria-current={i === at ? "step" : undefined}
                className={`w-full h-full text-right rounded-xl border p-3 flex items-center gap-2.5 enabled:cursor-pointer enabled:hover:border-muted ${i === at ? "border-accent" : "border-border"} ${i > at ? "text-muted" : ""}`}>
                <span className={`w-7 h-7 rounded-full grid place-items-center text-xs font-bold shrink-0 ${i === at ? "bg-accent text-on-accent" : "bg-surface-2"}`}>{i < at ? <Check size={15} /> : i + 1}</span>
                <span className="text-sm font-semibold">{s.title}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">{stage.now}</p>
          {stage.next ? <button className="btn btn-primary" disabled={busy} onClick={() => void moveTo(STAGES[at + 1].id)}>{stage.next} <ChevronLeft size={17} /></button>
            : <Link className="btn btn-primary" href="/admin/orders">לריכוז הרכש <ChevronLeft size={17} /></Link>}
        </div>
        {season.stage === "ordering" && !season.orderingOpen && <Notice type="info">התאריך האחרון להזמנות עבר, ולכן החנויות כבר לא יכולות להזמין. אפשר להאריך אותו בהגדרות העונה.</Notice>}
      </section>

      <section className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <Stat label="דגמים בקטלוג" value={num(c.items)} sub={`${c.withPhoto} עם תמונה`} />
        <Stat label="דירוגים" value={num(c.ratings)} sub={`${many(c.raters, "מדרג אחד", "מדרגים")} · ${c.ratedItems} דגמים דורגו`} />
        <Stat label="אושרו לקולקציה" value={num(c.approved)} sub={`${c.rejected} נדחו · ${c.undecided} ממתינים`} />
        <Stat label="הוזמנו" value={`${num(c.cartons)} קרט׳`} sub={`${num(c.pairs)} זוגות`} />
      </section>

      <div className="grid md:grid-cols-2 gap-3 items-start">
        <section className="card p-5 space-y-3">
          <h2 className="font-semibold">דורש טיפול</h2>
          {todo.length === 0 ? <p className="text-sm text-muted">הכל מוכן.</p> : (
            <ul className="divide-y divide-border">
              {todo.map((t) => (
                <li key={t.text} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span>{t.text}</span><Link className="btn btn-sm shrink-0" href={t.href}>{t.cta}</Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card p-5 space-y-4">
          <h2 className="font-semibold">התקדמות</h2>
          {[
            ["דגמים שקיבלו דירוג", c.ratedItems, c.items],
            ["דגמים שהוחלט עליהם", c.items - c.undecided, c.items],
            ["חנויות ששלחו הזמנה", c.submitted, c.stores],
          ].map(([label, v, t]) => (
            <div key={label} className="space-y-1.5">
              <p className="flex justify-between text-sm"><span>{label}</span><span className="text-muted">{v} מתוך {t}</span></p>
              <Progress value={v as number} total={t as number} label={label as string} />
            </div>
          ))}
        </section>
      </div>
      {editing && <SeasonForm season={season} onClose={() => setEditing(false)} onSaved={reload} />}
    </>
  );
}

function SeasonForm({ season, onClose, onSaved }: { season: Season; onClose: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(season.name);
  const [deadline, setDeadline] = useState(season.deadline ?? "");
  const [cartons, setCartons] = useState(season.cartons);
  const [error, setError] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/season", "PATCH", { name, deadline: deadline || null, cartons });
      await onSaved();
      onClose();
    } catch (err) {
      setError(errorText(err));
    }
  }
  return (
    <Modal title="הגדרות העונה" onClose={onClose}>
      <form className="space-y-4" onSubmit={save}>
        <label className="label"><span>שם העונה</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} placeholder="קיץ 2027" /></label>
        <label className="label"><span>יום אחרון להזמנות (לא חובה)</span><input className="input" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></label>
        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-muted mb-1.5">קרטונים מומלצים לחנות, לפי החלטת הרכש</legend>
          {([[2, "להביא, בלי השלמות"], [3, "דגם טוב"], [4, "דגם מצוין"]] as const).map(([level, label]) => (
            <label key={level} className="flex items-center justify-between gap-3 text-sm">{label}
              <input className="input !w-20 text-center" type="number" min={1} max={99} required value={cartons[level] || ""} onChange={(e) => setCartons({ ...cartons, [level]: Number(e.target.value) })} />
            </label>
          ))}
          <p className="text-xs text-muted">השינוי חל על החלטות חדשות. החלטות קיימות לא משתנות.</p>
        </fieldset>
        {error && <Notice>{error}</Notice>}
        <button className="btn btn-primary w-full">שמירה</button>
      </form>
    </Modal>
  );
}
