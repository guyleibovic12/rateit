"use client";

import { useDeferredValue, useRef, useState } from "react";
import { Download, FileSpreadsheet, Plus } from "lucide-react";
import { Filters, ModelRow } from "@/components/admin";
import { Choice, Empty, Loading, Modal, Notice, PageTitle, SearchBox } from "@/components/ui";
import { api, errorText, many, matches, num, unique, useLoad, useSession } from "@/lib/client";
import { downloadSheets, FIELDS, guessMapping, itemsFrom, readSheet, type FieldId, type ImportItem, type Mapping } from "@/lib/spreadsheet";
import type { Model } from "@/lib/types";

type Item = Model & { images: string[]; ratingCount: number; inFilter: number };

export default function ItemsScreen({ initialShow }: { initialShow: string }) {
  const { data, error, reload } = useLoad<{ models: Item[] }>("/api/models");
  const { season, reload: reloadSeason } = useSession();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [show, setShow] = useState(initialShow);
  const [editing, setEditing] = useState<Item | "new" | null>(null);
  const [sheet, setSheet] = useState<{ name: string; rows: string[][] } | null>(null);
  const [message, setMessage] = useState("");
  const [fileError, setFileError] = useState("");
  const typed = useDeferredValue(query);
  const input = useRef<HTMLInputElement>(null);

  async function pick(file?: File) {
    if (input.current) input.current.value = "";
    if (!file) return;
    setMessage("");
    setFileError("");
    try {
      const rows = await readSheet(file);
      if (rows.length < 2) throw new Error("בקובץ אין שורות נתונים");
      setSheet({ name: file.name, rows });
    } catch (e) {
      setFileError(errorText(e));
    }
  }
  const template = () => downloadSheets("תבנית קטלוג", [{ name: "קטלוג", rows: [
    ['מק"ט', "פריט מרכז", "דגם-צבע", "טווח מידות לפריט", "תיאור הפריט", "מותג", "משפחה", "מין", "סדרת רשת", "פרמטר 22"],
  ] }]);

  if (!data) return <Loading error={error} />;
  const models = data.models;
  const shown = models.filter((m) =>
    (!category || m.category === category) &&
    (show === "" || (show === "pairs" && m.active && m.inFilter && !m.pairs) || (show === "photo" && m.active && m.inFilter && !m.images.length) || (show === "off" && !m.active) || (show === "filtered" && !m.inFilter)) &&
    matches(typed, m.name, m.sku, m.brand, m.category));

  return (
    <div className="space-y-5" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void pick(e.dataTransfer.files[0]); }}>
      <PageTitle title="קטלוג" sub="כל דגם מוגדר פעם אחת, ומשמש גם לדירוג וגם להזמנה.">
        <button className="btn" onClick={() => void template()}><Download size={17} /> תבנית</button>
        <button className="btn" onClick={() => setEditing("new")}><Plus size={17} /> דגם חדש</button>
        <button className="btn btn-primary" onClick={() => input.current?.click()}><FileSpreadsheet size={17} /> ייבוא מקובץ</button>
      </PageTitle>
      <input ref={input} type="file" hidden accept=".xlsx,.xls,.csv,.tsv" onChange={(e) => void pick(e.target.files?.[0])} />
      {(fileError || error) && <Notice>{fileError || error}</Notice>}
      {message && <Notice type="success">{message}</Notice>}
      {sheet && <ImportPanel key={sheet.name + sheet.rows.length} sheet={sheet} onCancel={() => setSheet(null)} onDone={async (m) => { setSheet(null); setMessage(m); await reload(); }} />}

      {models.length === 0 ? (
        <div className="card"><Empty title="הקטלוג ריק"><p>גררו לכאן כרטיס פריט מ-Priority או רשימת דגמים, בפורמט Excel או CSV.</p></Empty></div>
      ) : (
        <>
          {season && <AudienceFilter models={models} value={season.param22} onSaved={async () => { await Promise.all([reload(), reloadSeason()]); }} />}
          <Filters>
            <SearchBox value={query} onChange={setQuery} placeholder="חיפוש שם, קוד או מותג" />
            <Choice label="משפחה" all="כל המשפחות" value={category} options={unique(models.map((m) => m.category))} onChange={setCategory} />
            <Choice label="הצגה" all="כל הדגמים" value={show} onChange={setShow} options={[{ id: "pairs", label: "חסר זוגות בקרטון" }, { id: "photo", label: "בלי תמונה" }, { id: "off", label: "מושבתים" }, ...(season?.param22 ? [{ id: "filtered", label: "לא מוצגים בגלל פרמטר 22" }] : [])]} />
          </Filters>
          {show === "pairs" && shown.length > 0 && <FillPairs key={shown.length} models={shown} onSaved={async (m) => { setMessage(m); await reload(); }} />}
          <p className="text-xs text-muted">{num(shown.length)} מתוך {num(models.length)} דגמים</p>
          {shown.length === 0 ? <div className="card"><Empty title={show === "pairs" || show === "photo" ? "הכל הושלם" : "אין דגמים מתאימים"} /></div> : (
            <div className="card divide-y divide-border">
              {shown.map((m) => (
                <ModelRow key={m.id} item={m} image={m.images[0]} faded={!m.active || !m.inFilter} onOpen={() => setEditing(m)}
                  note={<>
                    {!m.active && <span className="font-medium">מושבת · </span>}{!m.inFilter && <span className="font-medium">לא מוצג · </span>}
                    <span className="text-muted">{m.sizes && <>מידות <bdi>{m.sizes}</bdi> · </>}</span>{m.pairs ? <span className="text-muted">{m.pairs} זוגות בקרטון</span> : <span className="text-danger">חסר זוגות בקרטון</span>}
                  </>}>
                  <span className="hidden md:block w-24 text-xs text-muted">{m.param22}</span>
                  <span className="hidden md:block w-24 text-xs text-muted">{m.ratingCount ? many(m.ratingCount, "דירוג אחד", "דירוגים") : "לא דורג"}</span>
                  <button className="btn btn-sm shrink-0" onClick={() => setEditing(m)}>עריכה</button>
                </ModelRow>
              ))}
            </div>
          )}
        </>
      )}
      {editing && <ItemForm item={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={reload} />}
    </div>
  );
}

/** Most cartons hold the same number of pairs, so a whole family is filled at once. */
function FillPairs({ models, onSaved }: { models: Item[]; onSaved: (message: string) => Promise<void> }) {
  const [pairs, setPairs] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const all = models.length === 1 ? "לדגם שמוצג כאן" : `לכל ${num(models.length)} הדגמים שמוצגים כאן`;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (models.length > 1 && !confirm(`לקבוע ${pairs} זוגות בקרטון ${all}?`)) return;
    setBusy(true);
    try {
      await api("/api/models", "PATCH", { ids: models.map((m) => m.id), pairs: Number(pairs) });
      await onSaved(`נקבעו ${pairs} זוגות בקרטון: ${many(models.length, "דגם אחד", "דגמים")}.`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }
  return (
    <form className="card p-4 space-y-2" onSubmit={save}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2 font-semibold">זוגות בקרטון {all}
          <input className="input !w-20 text-center shrink-0" type="number" min={1} max={10000} required value={pairs} onChange={(e) => setPairs(e.target.value)} />
        </label>
        <button className="btn btn-primary" disabled={busy}>שמירה</button>
      </div>
      <p className="text-xs text-muted">אפשר לבחור קודם משפחה, או ללחוץ על דגם ולקבוע רק לו.</p>
      {error && <Notice>{error}</Notice>}
    </form>
  );
}

/** The one place that limits what everybody sees: only items with this value in parameter 22. */
function AudienceFilter({ models, value, onSaved }: { models: Item[]; value: string | null; onSaved: () => Promise<void> }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const counts = new Map<string, number>();
  for (const m of models) if (m.param22) counts.set(m.param22, (counts.get(m.param22) ?? 0) + 1);
  if (value && !counts.has(value)) counts.set(value, 0);
  async function save(next: string) {
    setBusy(true);
    try {
      await api("/api/season", "PATCH", { param22: next || null });
      await onSaved();
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }
  return (
    <section className="card p-4 space-y-2">
      <label className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="font-semibold">אילו דגמים מוצגים לדירוג ולהזמנה (פרמטר 22)</span>
        <select className="input !w-auto min-w-52" value={value ?? ""} disabled={busy || !counts.size} onChange={(e) => void save(e.target.value)}>
          <option value="">כל הדגמים ({models.length})</option>
          {[...counts].sort((a, b) => b[1] - a[1]).map(([v, n]) => <option key={v} value={v}>רק {v} ({n})</option>)}
        </select>
      </label>
      <p className="text-xs text-muted">
        {!counts.size ? 'אין עדיין ערכים בפרמטר 22. ייבאו שוב את כרטיס הפריט, ובחרו את העמודה של פרמטר 22.'
          : value ? "שאר הדגמים נשארים בקטלוג, אבל המשתמשים לא רואים אותם. אפשר לשנות בכל רגע." : "בחרו ערך כדי להציג למשתמשים רק את הדגמים האלה."}
      </p>
      {error && <Notice>{error}</Notice>}
    </section>
  );
}

function ImportPanel({ sheet, onCancel, onDone }: { sheet: { name: string; rows: string[][] }; onCancel: () => void; onDone: (message: string) => Promise<void> }) {
  const [map, setMap] = useState<Mapping>(() => guessMapping(sheet.rows[0]));
  // Decided once, so the list does not close while columns are being chosen.
  const [unsure] = useState(() => map.name < 0 || (map.code < 0 && map.sku < 0));
  const [pairs, setPairs] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { items, warnings } = itemsFrom(sheet.rows.slice(1), map);
  const keyOf = (i: ImportItem) => i.code || i.name;
  const pairsOf = (i: ImportItem) => pairs[keyOf(i)] ?? i.pairs;
  const missing = items.filter((i) => !pairsOf(i)).length;
  const sorted = [...items].sort((a, b) => Number(!!a.pairs) - Number(!!b.pairs));

  async function run() {
    setBusy(true);
    setError("");
    try {
      const r = await api<{ created: number; updated: number; linked: number }>("/api/models/import", "POST", { items: items.map((i) => ({ ...i, pairs: pairsOf(i) || null })) });
      await onDone(`נוספו: ${r.created}. עודכנו: ${r.updated}.${r.linked ? ` תמונות ששויכו: ${r.linked}.` : ""}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <section className="card p-5 space-y-4">
      <div><h2 className="font-semibold">ייבוא: <bdi>{sheet.name}</bdi></h2><p className="text-xs text-muted mt-1">דגם קיים מתעדכן, ותא ריק בקובץ לא מוחק מידע. הדירוגים לא משתנים.</p></div>
      <details open={unsure} className="border border-border rounded-xl px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium">{unsure ? "בחרו איזו עמודה בקובץ היא מה" : `זוהו ${FIELDS.filter((f) => map[f.id] >= 0).length} עמודות. לבדיקה או לשינוי`}</summary>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 mt-3">
        {FIELDS.map((f) => (
          <label key={f.id} className="label"><span>{f.label}</span>
            <select className="input" value={map[f.id]} onChange={(e) => setMap({ ...map, [f.id as FieldId]: Number(e.target.value) })}>
              <option value={-1}>לא קיים בקובץ</option>
              {sheet.rows[0].map((h, i) => <option key={i} value={i}>{h || `עמודה ${i + 1}`}</option>)}
            </select>
          </label>
        ))}
      </div>
      </details>
      {warnings.length > 0 && <Notice type="info">{warnings.map((w) => <p key={w}>{w}</p>)}</Notice>}
      {items.length === 0 ? <Notice>לא נמצאו דגמים לייבוא. בדקו את התאמת העמודות.</Notice> : (
        <>
          {missing > 0 && <Notice type="info">חסר מספר זוגות בקרטון: {many(missing, "דגם אחד", "דגמים")}. אפשר לייבא ולדרג, אבל בלי המספר דגם לא ייפתח להזמנה.</Notice>}
          <div className="overflow-auto max-h-96 border border-border rounded-xl">
            <table className="table">
              <thead className="sticky top-0 bg-surface"><tr><th>קוד</th><th>שם</th><th>משפחה / מין</th><th>מידות</th><th>פרמטר 22</th><th>זוגות בקרטון</th></tr></thead>
              <tbody>
                {sorted.slice(0, 300).map((i) => (
                  <tr key={keyOf(i)}>
                    <td className="whitespace-nowrap"><bdi>{i.code || "–"}</bdi></td><td>{i.name}</td>
                    <td className="whitespace-nowrap">{[i.category, i.gender].filter(Boolean).join(" / ") || "–"}</td><td><bdi>{i.sizes || "–"}</bdi></td><td>{i.param22 || "–"}</td>
                    <td><input className="input !w-20 !min-h-9 text-center" type="number" min={1} max={10000} aria-label={`זוגות בקרטון ${i.code || i.name}`} value={pairsOf(i) || ""} onChange={(e) => setPairs({ ...pairs, [keyOf(i)]: Math.trunc(Number(e.target.value)) })} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {items.length > 300 && <p className="text-xs text-muted">מוצגים 300 מתוך {items.length} דגמים, כולם ייובאו.</p>}
        </>
      )}
      {error && <Notice>{error}</Notice>}
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={busy || !items.length} onClick={() => void run()}>{busy ? "מייבא..." : `ייבוא ${many(items.length, "דגם אחד", "דגמים")}`}</button>
        <button className="btn" disabled={busy} onClick={onCancel}>ביטול</button>
      </div>
    </section>
  );
}

const TEXT_FIELDS = [["name", "שם הדגם"], ["sku", "קוד דגם-צבע"], ["brand", "מותג"], ["category", "משפחה"], ["gender", "מין"], ["sizes", "טווח מידות"], ["param22", "פרמטר 22"]] as const;

function ItemForm({ item, onClose, onSaved }: { item: Item | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const [v, setV] = useState({
    name: item?.name ?? "", sku: item?.sku ?? "", brand: item?.brand ?? "", category: item?.category ?? "", gender: item?.gender ?? "",
    sizes: item?.sizes ?? "", param22: item?.param22 ?? "", notes: item?.notes ?? "", pairs: item?.pairs?.toString() ?? "", active: item ? !!item.active : true,
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function act(run: () => Promise<unknown>) {
    setBusy(true);
    try {
      await run();
      await onSaved();
      onClose();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <Modal title={item ? "עריכת דגם" : "דגם חדש"} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void act(() => api(item ? `/api/models/${item.id}` : "/api/models", item ? "PATCH" : "POST", v)); }}>
        <div className="grid grid-cols-2 gap-3">
          {TEXT_FIELDS.map(([k, label]) => (
            <label key={k} className={`label ${k === "name" ? "col-span-2" : ""}`}><span>{label}</span><input className="input" required={k === "name"} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></label>
          ))}
          <label className="label"><span>זוגות בקרטון</span><input className="input" type="number" min={1} max={10000} value={v.pairs} onChange={(e) => setV({ ...v, pairs: e.target.value })} /></label>
        </div>
        <label className="label"><span>הערות</span><textarea className="input py-2.5" rows={2} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} /> דגם פעיל (מוצג לדירוג ולהזמנה)</label>
        {error && <Notice>{error}</Notice>}
        <div className="flex gap-2">
          <button className="btn btn-primary flex-1" disabled={busy}>שמירה</button>
          {item && <button type="button" className="btn text-danger" disabled={busy} onClick={() => {
            if (confirm(`למחוק את "${item.name}"?${item.ratingCount ? ` יימחקו גם ${item.ratingCount} דירוגים.` : ""} אי אפשר לשחזר.`)) void act(() => api(`/api/models/${item.id}`, "DELETE"));
          }}>מחיקה</button>}
        </div>
      </form>
    </Modal>
  );
}
