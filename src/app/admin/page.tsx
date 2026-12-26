"use client";

import Link from "next/link";
import { useState } from "react";
import { Loading, Modal, Notice, PageTitle, Progress, Stat } from "@/components/ui";
import { api, errorText, fmtDay, many, num, useLoad } from "@/lib/client";
import type { Season } from "@/lib/types";

type Counts = Record<
  "items" | "withPhoto" | "missingPairs" | "unassignedPhotos" | "raters" | "ratings" | "ratedItems" | "shoes" | "stores" | "submitted" | "cartons" | "pairs",
  number
>;

export default function SeasonPage() {
  const { data, error, reload } = useLoad<{ season: Season; counts: Counts }>("/api/admin/overview");
  const [editing, setEditing] = useState(false);
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading error={error} />;
  const { season, counts: c } = data;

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

  const todo = [
    !c.items && { text: "הקטלוג ריק. מתחילים מהעלאת קובץ הדגמים.", href: "/admin/items", cta: "לקטלוג" },
    c.items > c.withPhoto && { text: `${many(c.items - c.withPhoto, "דגם אחד", "דגמים")} בלי תמונה`, href: "/admin/photos", cta: "העלאת תמונות" },
    c.unassignedPhotos > 0 && { text: c.unassignedPhotos === 1 ? "תמונה אחת לא שויכה לדגם" : `${c.unassignedPhotos} תמונות לא שויכו לדגם`, href: "/admin/photos", cta: "שיוך" },
    c.missingPairs > 0 && { text: c.missingPairs === 1 ? "לדגם אחד חסר מספר זוגות בקרטון, ולכן אי אפשר להזמין אותו" : `ל-${c.missingPairs} דגמים חסר מספר זוגות בקרטון, ולכן אי אפשר להזמין אותם`, href: "/admin/items?show=pairs", cta: "השלמה" },
    !c.stores && { text: "עוד לא הוגדרו סניפים", href: "/admin/stores", cta: "הוספת סניף" },
  ].filter((x) => !!x);

  return (
    <>
      <PageTitle title={season.name} sub={season.deadline ? `הזמנות עד ${fmtDay(season.deadline)}` : "לא נקבע תאריך אחרון להזמנות"}>
        <button className="btn" onClick={() => setEditing(true)}>הגדרות</button>
        <button className={`btn ${season.open ? "" : "btn-primary"}`} disabled={busy} onClick={() => void toggle()}>{season.open ? "סגירת הדירוג וההזמנות" : "פתיחת הדירוג וההזמנות"}</button>
      </PageTitle>
      {(actionError || error) && <Notice>{actionError || error}</Notice>}
      {!season.open ? <Notice type="info">הדירוג וההזמנות סגורים.</Notice>
        : !season.orderingOpen ? <Notice type="info">התאריך האחרון להזמנות עבר, ולכן אי אפשר להזמין. אפשר להאריך אותו בהגדרות.</Notice>
        : <Notice type="success">הדירוג וההזמנות פתוחים.</Notice>}

      {season.param22 && <Notice type="info">מוצגים רק דגמים שפרמטר 22 שלהם הוא {season.param22}. <Link className="underline font-medium" href="/admin/items">שינוי בקטלוג</Link></Notice>}

      <section className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <Stat label="דגמים בקטלוג" value={num(c.items)} sub={`${c.withPhoto} עם תמונה`} />
        <Stat label="דירוגים" value={num(c.ratings)} sub={many(c.raters, "מדרג אחד", "מדרגים")} />
        <Stat label="סניפים ששלחו" value={`${c.submitted} מתוך ${c.stores}`} />
        <Stat label="הוזמנו" value={many(c.cartons, "קרטון אחד", "קרטונים")} sub={`${num(c.pairs)} זוגות`} />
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
          {([["דגמים שקיבלו דירוג", c.ratedItems, c.shoes], ["סניפים ששלחו הזמנה", c.submitted, c.stores]] as const).map(([label, v, t]) => (
            <div key={label} className="space-y-1.5">
              <p className="flex justify-between text-sm"><span>{label}</span><span className="text-muted">{v} מתוך {t}</span></p>
              <Progress value={v} total={t} label={label} />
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
