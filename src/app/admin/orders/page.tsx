"use client";

import { useState } from "react";
import { ChevronRight, Download } from "lucide-react";
import { Choice, Empty, LevelBadge, Loading, Notice, PageTitle, Photo, SearchBox, Segments, Stat } from "@/components/ui";
import { fmtDateTime, many, matches, num, unique, useLoad } from "@/lib/client";
import { LEVELS, type Level } from "@/lib/levels";
import { downloadSheets } from "@/lib/spreadsheet";

interface StoreRow { id: string; name: string; active: number; submittedAt: number | null; drafted: number }
interface Line { storeId: string; modelId: string; cartons: number; pairs: number }
interface Item {
  id: string; sku: string | null; name: string; category: string | null; gender: string | null; sizes: string | null;
  level: Level | null; recommended: number | null; orderable: number; avg: number | null; votes: number; image: string | null;
}
const sum = (lines: Line[]) => ({ cartons: lines.reduce((n, l) => n + l.cartons, 0), pairs: lines.reduce((n, l) => n + l.cartons * l.pairs, 0) });

export default function OrdersPage() {
  const { data, error } = useLoad<{ stores: StoreRow[]; lines: Line[]; items: Item[] }>("/api/admin/orders");
  const [view, setView] = useState<"models" | "stores">("models");
  const [storeId, setStoreId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [state, setState] = useState("");
  if (!data) return <Loading error={error} />;

  const items = new Map(data.items.map((i) => [i.id, i]));
  // A model withdrawn after it was ordered stays visible in the store's order, but is not bought.
  const live = data.lines.filter((l) => items.get(l.modelId)?.orderable);
  const withdrawn = data.lines.length - live.length;
  const submitted = data.stores.filter((s) => s.submittedAt);
  const total = sum(live);
  const code = (id: string) => items.get(id)?.sku || items.get(id)?.name || "";

  const models = data.items.filter((i) => i.orderable).map((item) => {
    const lines = live.filter((l) => l.modelId === item.id);
    return { item, lines, ...sum(lines) };
  }).sort((a, b) => b.cartons - a.cartons);

  const exportAll = () => downloadSheets("ריכוז רכש", [
    { name: "ריכוז לפי דגם", rows: [
      ["קוד", "דגם", "משפחה", "מין", "החלטה", "ממוצע דירוג", "חנויות", "קרטונים", "זוגות", ...submitted.map((s) => s.name)],
      ...models.map((m) => [m.item.sku ?? "", m.item.name, m.item.category ?? "", m.item.gender ?? "", m.item.level ? LEVELS[m.item.level - 1].short : "", m.item.avg === null ? "" : Number(m.item.avg.toFixed(2)), m.lines.length, m.cartons, m.pairs, ...submitted.map((s) => m.lines.find((l) => l.storeId === s.id)?.cartons ?? 0)]),
    ] },
    { name: "הזמנות לפי חנות", rows: [["חנות", "דגם-צבע", "כמות קרטונים"], ...data.stores.flatMap((s) => live.filter((l) => l.storeId === s.id).map((l) => [s.name, code(l.modelId), l.cartons]))] },
  ]);
  const exportStore = (s: StoreRow) => downloadSheets(`הזמנה - ${s.name}`, [{ name: "הזמנה", rows: [["דגם-צבע", "כמות קרטונים"], ...live.filter((l) => l.storeId === s.id).map((l) => [code(l.modelId), l.cartons])] }]);

  const store = data.stores.find((s) => s.id === storeId);
  if (store) {
    const lines = data.lines.filter((l) => l.storeId === store.id).sort((a, b) => code(a.modelId).localeCompare(code(b.modelId)));
    const t = sum(lines.filter((l) => items.get(l.modelId)?.orderable));
    return (
      <>
        <button className="btn btn-sm" onClick={() => setStoreId(null)}><ChevronRight size={16} /> כל ההזמנות</button>
        <PageTitle title={store.name} sub={`נשלחה ב-${fmtDateTime(store.submittedAt!)}`}><button className="btn btn-primary" onClick={() => void exportStore(store)}><Download size={17} /> Excel</button></PageTitle>
        <div className="grid grid-cols-3 gap-3"><Stat label="דגמים" value={lines.length} /><Stat label="קרטונים" value={num(t.cartons)} /><Stat label="זוגות" value={num(t.pairs)} /></div>
        {lines.length === 0 ? <Empty title="החנות סימנה שלא להזמין אף דגם" /> : (
          <div className="card overflow-x-auto"><table className="table">
            <thead><tr><th>דגם</th><th>קרטונים</th><th>מומלץ</th><th>זוגות</th></tr></thead>
            <tbody>{lines.map((l) => { const i = items.get(l.modelId)!; return (
              <tr key={l.modelId} className={i.orderable ? "" : "opacity-55"}>
                <td><Cell item={i} />{!i.orderable && <p className="text-xs text-danger mt-1">ירד מהקולקציה, לא נכלל בסיכום</p>}</td>
                <td className="font-bold">{l.cartons}</td><td className="text-muted">{i.recommended ?? "–"}</td><td>{num(l.cartons * l.pairs)}</td>
              </tr>); })}</tbody>
          </table></div>
        )}
      </>
    );
  }

  return (
    <>
      <PageTitle title="הזמנות" sub={`${submitted.length} מתוך ${data.stores.length} חנויות שלחו הזמנה`}>
        <button className="btn btn-primary" disabled={!submitted.length} onClick={() => void exportAll()}><Download size={17} /> ריכוז רכש ל-Excel</button>
      </PageTitle>
      {error && <Notice>{error}</Notice>}
      {withdrawn > 0 && <Notice type="info">{many(withdrawn, "שורת הזמנה אחת", "שורות הזמנה")} של דגמים שירדו מהקולקציה לא נכללות בסיכומים.</Notice>}
      <div className="grid grid-cols-3 gap-3">
        <Stat label="דגמים שהוזמנו" value={models.filter((m) => m.cartons).length} sub={`מתוך ${models.length} שנפתחו`} />
        <Stat label="קרטונים" value={num(total.cartons)} /><Stat label="זוגות" value={num(total.pairs)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Segments label="תצוגה" value={view} onChange={(v) => { setView(v); setQuery(""); setState(""); }} options={[{ id: "models", label: "לפי דגם" }, { id: "stores", label: "לפי חנות" }]} />
        <SearchBox value={query} onChange={setQuery} placeholder={view === "models" ? "חיפוש דגם" : "חיפוש חנות"} />
        {view === "models" ? <Choice label="משפחה" all="כל המשפחות" value={category} options={unique(data.items.map((i) => i.category))} onChange={setCategory} />
          : <Choice label="מצב" all="כל החנויות" value={state} options={[{ id: "sent", label: "שלחו" }, { id: "waiting", label: "עוד לא שלחו" }]} onChange={setState} />}
      </div>
      {view === "models" ? (
        <div className="card overflow-x-auto">
          {models.length === 0 ? <Empty title="אין דגמים שנפתחו להזמנה" /> : (
            <table className="table">
              <thead><tr><th>דגם</th><th>החלטה</th><th>דירוג</th><th>חנויות</th><th>ממוצע לחנות</th><th>מומלץ</th><th>קרטונים</th><th>זוגות</th></tr></thead>
              <tbody>
                {models.filter((m) => (!category || m.item.category === category) && matches(query, m.item.name, m.item.sku)).map((m) => (
                  <tr key={m.item.id}>
                    <td><Cell item={m.item} /></td><td><LevelBadge level={m.item.level} /></td>
                    <td className="whitespace-nowrap">{m.item.avg === null ? "–" : <>{m.item.avg.toFixed(1)} <span className="text-xs text-muted">({m.item.votes})</span></>}</td>
                    <td title={m.lines.map((l) => `${data.stores.find((s) => s.id === l.storeId)?.name}: ${l.cartons}`).join("\n")}>{m.lines.length}</td>
                    <td>{submitted.length ? (m.cartons / submitted.length).toFixed(1) : "–"}</td><td className="text-muted">{m.item.recommended}</td>
                    <td className="font-bold">{num(m.cartons)}</td><td>{num(m.pairs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <div className="card overflow-x-auto">
          {data.stores.length === 0 ? <Empty title="עדיין אין חנויות" /> : (
            <table className="table">
              <thead><tr><th>חנות</th><th>מצב</th><th>דגמים</th><th>קרטונים</th><th>זוגות</th><th><span className="sr-only">פעולות</span></th></tr></thead>
              <tbody>
                {data.stores.filter((s) => s.name.includes(query.trim()) && (!state || (state === "sent") === !!s.submittedAt)).map((s) => {
                  const lines = live.filter((l) => l.storeId === s.id);
                  const t = sum(lines);
                  return (
                    <tr key={s.id}>
                      <td className="font-medium">{s.name}</td>
                      <td className="text-xs">{s.submittedAt ? <>נשלחה {fmtDateTime(s.submittedAt)}{s.drafted > 0 && <span className="block text-muted">יש עדכון שעוד לא נשלח</span>}</> : <span className="text-muted">{s.drafted ? `בעבודה, ${s.drafted} דגמים הוחלטו` : "עוד לא התחילה"}</span>}</td>
                      <td>{s.submittedAt ? lines.length : "–"}</td><td>{s.submittedAt ? num(t.cartons) : "–"}</td><td>{s.submittedAt ? num(t.pairs) : "–"}</td>
                      <td>{s.submittedAt && <div className="flex gap-1.5 justify-end"><button className="btn btn-sm" onClick={() => setStoreId(s.id)}>צפייה</button><button className="btn btn-sm" onClick={() => void exportStore(s)}>Excel</button></div>}</td>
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

function Cell({ item }: { item: Item }) {
  return (
    <div className="flex items-center gap-3 min-w-48">
      <Photo file={item.image} alt="" className="w-11 h-11 rounded-lg border border-border shrink-0" />
      <div><p className="font-medium">{item.name}</p><p className="text-xs text-muted"><bdi>{item.sku}</bdi>{[item.category, item.gender].filter(Boolean).map((x) => ` · ${x}`)}</p></div>
    </div>
  );
}
