"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { ChevronRight, Download } from "lucide-react";
import { Choice, Empty, LevelBadge, Loading, Notice, PageTitle, Photo, SearchBox, Segments, Stat } from "@/components/ui";
import { fmtDateTime, groupBy, many, matches, num, unique, useLoad } from "@/lib/client";
import { LEVELS, type Level } from "@/lib/levels";
import { downloadSheets, priorityRows, type Cell } from "@/lib/spreadsheet";

interface StoreRow { id: string; name: string; active: number; submittedAt: number | null; byName: string | null; drafted: number }
interface Line { storeId: string; modelId: string; cartons: number; pairs: number; score: Level | null; suggested: number | null }
interface Item {
  id: string; sku: string | null; name: string; category: string | null; gender: string | null;
  orderable: number; avg: number | null; votes: number; image: string | null;
}
interface Data { stores: StoreRow[]; lines: Line[]; items: Item[] }
const sum = (lines: Line[]) => ({ cartons: lines.reduce((n, l) => n + l.cartons, 0), pairs: lines.reduce((n, l) => n + l.cartons * l.pairs, 0) });

/** Everything the screens and files need, worked out once: a season has tens of thousands of lines. */
function arrange(data: Data) {
  const items = new Map(data.items.map((i) => [i.id, i]));
  // A model withdrawn after it was ordered stays visible in the store's order, but is not bought.
  const live = data.lines.filter((l) => items.get(l.modelId)?.orderable);
  const code = (id: string) => items.get(id)?.sku || items.get(id)?.name || "";
  const byModel = groupBy(live.filter((l) => l.cartons > 0), (l) => l.modelId);
  const byStore = groupBy(live, (l) => l.storeId);
  const place = new Map(data.items.map((i) => i.id).sort((a, b) => code(a).localeCompare(code(b))).map((id, n) => [id, n]));
  for (const lines of byStore.values()) lines.sort((a, b) => place.get(a.modelId)! - place.get(b.modelId)!);
  const models = data.items.filter((i) => i.orderable).map((item) => {
    const lines = byModel.get(item.id) ?? [];
    return { item, lines, ...sum(lines) };
  }).sort((a, b) => b.cartons - a.cartons);
  return {
    items, live, code, models, byStore, total: sum(live),
    withdrawn: data.lines.filter((l) => l.cartons > 0 && !items.get(l.modelId)?.orderable).length,
    submitted: data.stores.filter((s) => s.submittedAt),
  };
}

export default function OrdersPage() {
  const { data, error } = useLoad<Data>("/api/admin/orders");
  const [view, setView] = useState<"models" | "stores">("models");
  const [storeId, setStoreId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [state, setState] = useState("");
  const typed = useDeferredValue(query);
  const book = useMemo(() => (data ? arrange(data) : null), [data]);
  if (!data || !book) return <Loading error={error} />;
  const { items, live, withdrawn, submitted, total, code, models, byStore } = book;

  const HEAD = ["דגם-צבע", "דגם", "משפחה", "מין", "דירוג", "משמעות הדירוג", "קרטונים שהוצעו", "קרטונים שנבחרו", "זוגות בקרטון", 'סה"כ זוגות'];
  const row = (l: Line): Cell[] => {
    const i = items.get(l.modelId)!;
    return [i.sku ?? "", i.name, i.category ?? "", i.gender ?? "", l.score ?? "", l.score ? LEVELS[l.score - 1].short : "", l.suggested ?? "", l.cartons, l.pairs, l.cartons * l.pairs];
  };
  const linesOf = (id: string) => byStore.get(id) ?? [];
  const priority = (stores: StoreRow[]) => {
    const lines = stores.flatMap((s) => linesOf(s.id).map((l) => ({ store: s.name, sku: items.get(l.modelId)?.sku ?? "", cartons: l.cartons, pairs: l.pairs })));
    const several = stores.length > 1;
    return downloadSheets(several ? "פריוריטי - כל הסניפים" : `פריוריטי - ${stores[0].name}`, [{ name: "הזמנה", rows: priorityRows(lines, several) }]);
  };
  const noCode = live.filter((l) => l.cartons > 0 && !items.get(l.modelId)?.sku).length;
  const perStore = (lines: Line[]) => {
    const cartons = new Map(lines.map((l) => [l.storeId, l.cartons]));
    return submitted.map((s) => cartons.get(s.id) ?? 0);
  };
  const exportAll = () => downloadSheets("כל ההזמנות", [
    { name: "סיכום לפי דגם", rows: [
      ["דגם-צבע", "דגם", "משפחה", "מין", "ממוצע דירוג", "סניפים", "קרטונים", "זוגות", ...submitted.map((s) => s.name)],
      ...models.map((m) => [m.item.sku ?? "", m.item.name, m.item.category ?? "", m.item.gender ?? "", m.item.avg === null ? "" : Number(m.item.avg.toFixed(2)), m.lines.length, m.cartons, m.pairs, ...perStore(m.lines)]),
    ] },
    { name: "פירוט לפי סניף", rows: [["סניף", "הזמין/ה", ...HEAD], ...submitted.flatMap((s) => linesOf(s.id).map((l) => [s.name, s.byName ?? "", ...row(l)]))] },
  ]);
  const exportStore = (s: StoreRow) => downloadSheets(`הזמנה - ${s.name}`, [{ name: "הזמנה", rows: [HEAD, ...linesOf(s.id).map(row)] }]);

  const storeNames = new Map(data.stores.map((s) => [s.id, s.name]));
  const store = data.stores.find((s) => s.id === storeId);
  if (store) {
    const lines = data.lines.filter((l) => l.storeId === store.id).sort((a, b) => code(a.modelId).localeCompare(code(b.modelId)));
    const t = sum(lines.filter((l) => items.get(l.modelId)?.orderable));
    return (
      <>
        <button className="btn btn-sm" onClick={() => setStoreId(null)}><ChevronRight size={16} /> כל ההזמנות</button>
        <PageTitle title={store.name} sub={`נשלחה ב-${fmtDateTime(store.submittedAt!)}${store.byName ? ` על ידי ${store.byName}` : ""}`}><button className="btn btn-primary" onClick={() => void priority([store])}><Download size={17} /> קובץ לפריוריטי</button><button className="btn" onClick={() => void exportStore(store)}><Download size={17} /> Excel</button></PageTitle>
        <div className="grid grid-cols-3 gap-3"><Stat label="דגמים" value={lines.filter((l) => l.cartons).length} /><Stat label="קרטונים" value={num(t.cartons)} /><Stat label="זוגות" value={num(t.pairs)} /></div>
        {lines.length === 0 ? <Empty title="אין שורות בהזמנה" /> : (
          <div className="card overflow-x-auto"><table className="table">
            <thead><tr><th>דגם</th><th>דירוג</th><th>הוצע</th><th>נבחר</th><th>זוגות</th></tr></thead>
            <tbody>{lines.map((l) => { const i = items.get(l.modelId)!; return (
              <tr key={l.modelId} className={i.orderable ? "" : "opacity-55"}>
                <td><ItemCell item={i} />{!i.orderable && <p className="text-xs text-danger mt-1">הוסתר מהקטלוג, לא נכלל בסיכום</p>}</td>
                <td>{l.score ? <LevelBadge level={l.score} /> : "–"}</td><td className="text-muted">{l.suggested ?? "–"}</td><td className="font-bold">{l.cartons}</td><td>{num(l.cartons * l.pairs)}</td>
              </tr>); })}</tbody>
          </table></div>
        )}
      </>
    );
  }

  return (
    <>
      <PageTitle title="הזמנות" sub={`${submitted.length} מתוך ${data.stores.length} סניפים שלחו הזמנה`}>
        <button className="btn btn-primary" disabled={!submitted.length} onClick={() => void priority(submitted)}><Download size={17} /> קובץ לפריוריטי</button>
        <button className="btn" disabled={!submitted.length} onClick={() => void exportAll()}><Download size={17} /> כל ההזמנות ל-Excel</button>
      </PageTitle>
      {error && <Notice>{error}</Notice>}
      {withdrawn > 0 && <Notice type="info">{many(withdrawn, "שורת הזמנה אחת", "שורות הזמנה")} של דגמים שהוסתרו מהקטלוג לא נכללות בסיכומים.</Notice>}
      {noCode > 0 && <Notice>{many(noCode, "שורת הזמנה אחת", "שורות הזמנה")} של דגמים בלי מק&quot;ט לא ייכנסו לקובץ לפריוריטי. מוסיפים להם מק&quot;ט במסך הקטלוג.</Notice>}
      <div className="grid grid-cols-3 gap-3">
        <Stat label="דגמים שהוזמנו" value={models.filter((m) => m.cartons).length} sub={`מתוך ${models.length} שנפתחו`} />
        <Stat label="קרטונים" value={num(total.cartons)} /><Stat label="זוגות" value={num(total.pairs)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Segments label="תצוגה" value={view} onChange={(v) => { setView(v); setQuery(""); setState(""); }} options={[{ id: "models", label: "לפי דגם" }, { id: "stores", label: "לפי סניף" }]} />
        <SearchBox value={query} onChange={setQuery} placeholder={view === "models" ? "חיפוש דגם" : "חיפוש סניף"} />
        {view === "models" ? <Choice label="משפחה" all="כל המשפחות" value={category} options={unique(data.items.map((i) => i.category))} onChange={setCategory} />
          : <Choice label="מצב" all="כל הסניפים" value={state} options={[{ id: "sent", label: "שלחו" }, { id: "waiting", label: "עוד לא שלחו" }]} onChange={setState} />}
      </div>
      {view === "models" ? (
        <div className="card overflow-x-auto">
          {models.length === 0 ? <Empty title="אין דגמים שנפתחו להזמנה" /> : (
            <table className="table">
              <thead><tr><th>דגם</th><th>דירוג ממוצע</th><th>סניפים</th><th>קרטונים</th><th>זוגות</th></tr></thead>
              <tbody>
                {models.filter((m) => (!category || m.item.category === category) && matches(typed, m.item.name, m.item.sku)).map((m) => (
                  <tr key={m.item.id}>
                    <td><ItemCell item={m.item} /></td>
                    <td className="whitespace-nowrap">{m.item.avg === null ? "–" : <>{m.item.avg.toFixed(1)} <span className="text-xs text-muted">({m.item.votes})</span></>}</td>
                    <td title={m.lines.map((l) => `${storeNames.get(l.storeId)}: ${l.cartons}`).join("\n")}>{m.lines.length}</td>
                    <td className="font-bold">{num(m.cartons)}</td><td>{num(m.pairs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <div className="card overflow-x-auto">
          {data.stores.length === 0 ? <Empty title="עדיין אין סניפים" /> : (
            <table className="table">
              <thead><tr><th>סניף</th><th>מצב</th><th>דגמים</th><th>קרטונים</th><th>זוגות</th><th><span className="sr-only">פעולות</span></th></tr></thead>
              <tbody>
                {data.stores.filter((s) => s.name.includes(query.trim()) && (!state || (state === "sent") === !!s.submittedAt)).map((s) => {
                  const lines = linesOf(s.id);
                  const t = sum(lines);
                  return (
                    <tr key={s.id}>
                      <td className="font-medium">{s.name}</td>
                      <td className="text-xs">{s.submittedAt ? <>נשלחה {fmtDateTime(s.submittedAt)}{s.byName && ` · ${s.byName}`}{s.drafted > 0 && <span className="block text-muted">יש עדכון שעוד לא נשלח</span>}</> : <span className="text-muted">{s.drafted ? `בעבודה, ${s.drafted} דגמים הוחלטו` : "עוד לא התחילה"}</span>}</td>
                      <td>{s.submittedAt ? lines.filter((l) => l.cartons).length : "–"}</td><td>{s.submittedAt ? num(t.cartons) : "–"}</td><td>{s.submittedAt ? num(t.pairs) : "–"}</td>
                      <td>{s.submittedAt && <div className="flex gap-1.5 justify-end"><button className="btn btn-sm" onClick={() => setStoreId(s.id)}>צפייה</button><button className="btn btn-sm whitespace-nowrap" onClick={() => void priority([s])}>לפריוריטי</button><button className="btn btn-sm" onClick={() => void exportStore(s)}>Excel</button></div>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </>
  );
}

function ItemCell({ item }: { item: Item }) {
  return (
    <div className="flex items-center gap-3 min-w-48">
      <Photo file={item.image} alt="" className="w-11 h-11 rounded-lg border border-border shrink-0" />
      <div><p className="font-medium">{item.name}</p><p className="text-xs text-muted"><bdi>{item.sku}</bdi>{[item.category, item.gender].filter(Boolean).map((x) => ` · ${x}`)}</p></div>
    </div>
  );
}
