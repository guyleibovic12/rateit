"use client";

import { useState } from "react";
import { Download, Plus } from "lucide-react";
import { CopyButton } from "@/components/admin";
import { Empty, Loading, Modal, Notice, PageTitle, SearchBox } from "@/components/ui";
import { api, errorText, fmtDateTime, many, matches, useLoad } from "@/lib/client";
import { downloadSheets } from "@/lib/spreadsheet";

interface StoreRow { id: string; name: string; active: number; submittedAt: number | null }
interface Saved { name: string; code: string }

/** Six digits, easy to read out over the phone. */
const newCode = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));

export default function StoresPage() {
  const { data, error, reload } = useLoad<{ stores: StoreRow[] }>("/api/admin/stores");
  const [editing, setEditing] = useState<StoreRow | null>(null);
  const [adding, setAdding] = useState(false);
  const [codes, setCodes] = useState<Saved[]>([]);
  const [query, setQuery] = useState("");
  if (!data) return <Loading error={error} />;
  const saved = (list: Saved[]) => setCodes((c) => [...c.filter((x) => !list.some((l) => l.name === x.name)), ...list]);
  return (
    <>
      <PageTitle title="סניפים" sub="כדי להזמין בוחרים סניף ומקלידים את הקוד שלו.">
        <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={17} /> הוספת סניפים</button>
      </PageTitle>
      {error && <Notice>{error}</Notice>}
      {codes.length > 0 && (
        <section className="card !border-accent p-4 space-y-3">
          <div>
            <h2 className="font-semibold">שמרו את הקודים עכשיו</h2>
            <p className="text-sm text-muted mt-0.5">אחרי שיוצאים מהמסך אי אפשר לראות אותם שוב, רק להחליף.</p>
          </div>
          <ul className="text-sm divide-y divide-border max-h-72 overflow-y-auto">
            {codes.map((c) => <li key={c.name} className="flex justify-between gap-3 py-2"><span>{c.name}</span><bdi className="font-bold tabular-nums">{c.code}</bdi></li>)}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-sm" onClick={() => void downloadSheets("קודי סניפים", [{ name: "קודים", rows: [["סניף", "קוד"], ...codes.map((c) => [c.name, c.code])] }])}><Download size={15} /> הורדה ל-Excel</button>
            <CopyButton label="העתקה" text={codes.map((c) => `${c.name}: ${c.code}`).join("\n")} />
            <button className="btn btn-sm" onClick={() => setCodes([])}>שמרתי, אפשר להסתיר</button>
          </div>
        </section>
      )}
      {data.stores.length > 8 && <SearchBox value={query} onChange={setQuery} placeholder="חיפוש סניף" />}
      <div className="card divide-y divide-border">
        {data.stores.length === 0 ? <Empty title="עדיין אין סניפים"><p>אפשר להדביק את כל הרשימה בבת אחת, והקודים נוצרים לבד.</p></Empty> : data.stores.filter((s) => matches(query, s.name)).map((s) => (
          <article key={s.id} className={`flex items-center gap-3 px-4 py-3 text-sm ${s.active ? "" : "opacity-55"}`}>
            <div className="flex-1 min-w-0">
              <h2 className="font-medium">{s.name}</h2>
              <p className="text-xs text-muted mt-0.5">{!s.active && "מושבת · "}{s.submittedAt ? `הזמנה נשלחה ${fmtDateTime(s.submittedAt)}` : "עוד לא נשלחה הזמנה"}</p>
            </div>
            <button className="btn btn-sm shrink-0" onClick={() => setEditing(s)}>עריכה וקוד</button>
          </article>
        ))}
      </div>
      {adding && <AddStores existing={data.stores.map((s) => s.name)} onClose={() => setAdding(false)} onSaved={async (list) => { saved(list); await reload(); }} />}
      {editing && <StoreForm store={editing} onClose={() => setEditing(null)} onSaved={async (s) => { if (s) saved([s]); await reload(); }} />}
    </>
  );
}

/** A store on each line, as pasted from Excel. A code can follow the name; otherwise one is made. */
function parse(text: string): Saved[] {
  const out = new Map<string, Saved>();
  for (const line of text.split("\n")) {
    const [name, code] = line.split(/[\t,]/).map((x) => x.trim());
    if (name) out.set(name, { name, code: code ?? "" });
  }
  return [...out.values()];
}

function AddStores({ existing, onClose, onSaved }: { existing: string[]; onClose: () => void; onSaved: (list: Saved[]) => Promise<void> }) {
  const [text, setText] = useState("");
  const [done, setDone] = useState<number | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const list = parse(text);
  const known = list.filter((s) => existing.includes(s.name));
  const fresh = list.filter((s) => !existing.includes(s.name));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const ok: Saved[] = [];
    const failed: { store: Saved; why: string }[] = [];
    for (const [i, s] of fresh.entries()) {
      setDone(i);
      const store = { name: s.name, code: s.code || newCode() };
      try {
        await api("/api/admin/stores", "POST", { ...store, active: true });
        ok.push(store);
      } catch (err) {
        failed.push({ store: s, why: errorText(err) });
      }
    }
    await onSaved(ok);
    if (!failed.length) return onClose();
    // What was not saved stays in the box, to be corrected.
    setText(failed.map(({ store: s }) => (s.code ? `${s.name}, ${s.code}` : s.name)).join("\n"));
    setErrors(failed.map(({ store: s, why }) => `${s.name}: ${why}`));
    setDone(null);
  }
  return (
    <Modal title="הוספת סניפים" onClose={onClose}>
      <form className="space-y-4" onSubmit={save}>
        <label className="label"><span>שמות הסניפים, כל סניף בשורה</span>
          <textarea className="input py-2.5" rows={7} required value={text} disabled={done !== null} onChange={(e) => setText(e.target.value)} placeholder={"רחובות\nחיפה\nנתניה"} />
        </label>
        <p className="text-xs text-muted">לכל סניף נוצר קוד, והוא מוצג לכם אחרי השמירה. רוצים קוד משלכם? כתבו אותו אחרי פסיק: <bdi>רחובות, 4821</bdi></p>
        {known.length > 0 && <Notice type="info">כבר קיימים, ולא יתווספו שוב: {known.map((s) => s.name).join(", ")}</Notice>}
        {errors.length > 0 && <Notice>{errors.map((x) => <p key={x}>{x}</p>)}</Notice>}
        <button className="btn btn-primary w-full" disabled={!fresh.length || done !== null}>{done !== null ? `שומר ${done + 1} מתוך ${fresh.length}` : fresh.length ? `הוספת ${many(fresh.length, "סניף אחד", "סניפים")}` : "הוספה"}</button>
      </form>
    </Modal>
  );
}

function StoreForm({ store, onClose, onSaved }: { store: StoreRow; onClose: () => void; onSaved: (newCode: Saved | null) => Promise<void> }) {
  const [name, setName] = useState(store.name);
  const [code, setCode] = useState("");
  const [active, setActive] = useState(!!store.active);
  const [error, setError] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/admin/stores", "POST", { id: store.id, name, code, active });
      await onSaved(code ? { name: name.trim(), code } : null);
      onClose();
    } catch (err) {
      setError(errorText(err));
    }
  }
  return (
    <Modal title={`עריכת ${store.name}`} onClose={onClose}>
      <form className="space-y-4" onSubmit={save}>
        <label className="label"><span>שם הסניף</span><input className="input" required maxLength={150} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <div className="flex items-end gap-2">
          <label className="label flex-1"><span>קוד חדש (ריק = הקוד הקיים נשאר)</span><input className="input" autoComplete="off" minLength={4} maxLength={100} value={code} onChange={(e) => setCode(e.target.value)} /></label>
          <button type="button" className="btn" onClick={() => setCode(newCode())}>יצירת קוד</button>
        </div>
        {code && <p className="text-xs text-muted">הקוד הישן יפסיק לעבוד, ומי שמחובר לסניף יצטרך להיכנס שוב.</p>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> סניף פעיל</label>
        {error && <Notice>{error}</Notice>}
        <button className="btn btn-primary w-full">שמירה</button>
      </form>
    </Modal>
  );
}
