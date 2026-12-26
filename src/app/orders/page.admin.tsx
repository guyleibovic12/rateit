"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { ChevronRight, Download } from "lucide-react";
import { ModelRow } from "@/components/admin";
import { Choice, Empty, LevelBadge, Loading, Modal, Notice, PageTitle, SearchBox, Segments, Stat } from "@/components/ui";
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
    allByStore: groupBy(data.lines, (l) => l.storeId),
    totals: new Map([...byStore].map(([id, lines]) => [id, sum(lines)])),
    withdrawn: data.lines.filter((l) => l.cartons > 0 && !items.get(l.modelId)?.orderable).length,
    submitted: data.stores.filter((s) => s.submittedAt),
  };
}

type Book = ReturnType<typeof arrange>;

export default function OrdersPage() {
  return <Suspense fallback={<Loading />}><Orders /></Suspense>;
}

function Orders() {
  const { data, error } = useLoad<Data>("/api/admin/orders");
  const [view, setView] = useState<"stores" | "models">("stores");
  const storeId = useSearchParams().get("store"); // in the address, so that "back" returns to the list
  const [zero, setZero] = useState(false);
  const [opened, setOpened] = useState<Book["models"][number] | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [state, setState] = useState("");
  const typed = useDeferredValue(query);
  const book = useMemo(() => (data ? arrange(data) : null), [data]);
  if (!data || !book) return <Loading error={error} />;
  const { items, live, withdrawn, submitted, total, code, models, byStore, allByStore, totals } = book;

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
  const store = data.stores.find((s) => s.id === storeId && s.submittedAt);
  if (store) {
    const all = [...(allByStore.get(store.id) ?? [])].sort((a, b) => code(a.modelId).localeCompare(code(b.modelId)));
    const ordered = all.filter((l) => l.cartons > 0);
    const t = sum(ordered.filter((l) => items.get(l.modelId)?.orderable));
    const lines = (zero ? all.filter((l) => !l.cartons) : ordered).filter((l) => matches(typed, items.get(l.modelId)!.name, items.get(l.modelId)!.sku));
    return (
      <>
        <Link className="btn btn-sm" href="/orders" onClick={() => { setQuery(""); setZero(false); }}><ChevronRight size={16} /> כל ההזמנות</Link>
        <PageTitle title={store.name} sub={`נשלחה ב-${fmtDateTime(store.submittedAt!)}${store.byName ? ` על ידי ${store.byName}` : ""}`}><button className="btn btn-primary" onClick={() => void priority([store])}><Download size={17} /> קובץ לפריוריטי</button><button className="btn" onClick={() => void exportStore(store)}><Download size={17} /> Excel</button></PageTitle>
        {store.drafted > 0 && <Notice type="info">בסניף התחילו לשנות את ההזמנה ועוד לא שלחו. כאן מוצג מה שנשלח.</Notice>}
        <div className="grid grid-cols-3 gap-3"><Stat label="דגמים" value={ordered.length} /><Stat label="קרטונים" value={num(t.cartons)} /><Stat label="זוגות" value={num(t.pairs)} /></div>
        <div className="flex flex-wrap gap-2">
          <Segments label="אילו דגמים" value={zero ? "no" : "yes"} onChange={(v) => setZero(v === "no")} options={[{ id: "yes", label: `הוזמנו (${ordered.length})` }, { id: "no", label: `לא הוזמנו (${all.length - ordered.length})` }]} />
          <SearchBox value={query} onChange={setQuery} placeholder="חיפוש דגם" />
        </div>
        {lines.length === 0 ? <div className="card"><Empty title="אין דגמים להצגה" /></div> : (
          <div className="card divide-y divide-border">{lines.map((l) => { const i = items.get(l.modelId)!; return (
            <ModelRow key={l.modelId} item={i} image={i.image} faded={!i.orderable}
              note={!i.orderable ? <span className="text-danger">הוסתר מהקטלוג, לא נכלל בסיכום</span> : l.score && <LevelBadge level={l.score} />}>
              <Amount cartons={l.cartons} pairs={l.cartons * l.pairs}>{l.suggested !== null && l.suggested !== l.cartons && `הוצע ${l.suggested}`}</Amount>
            </ModelRow>); })}</div>
        )}
      </>
    );
  }

  const shownStores = data.stores
    .filter((s) => matches(typed, s.name) && (!state || (state === "sent") === !!s.submittedAt))
    .sort((a, b) => Number(!!b.submittedAt) - Number(!!a.submittedAt)); // sent ones first, each group by name
  const shownModels = models.filter((m) => (!category || m.item.category === category) && matches(typed, m.item.name, m.item.sku));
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
        <Stat label="דגמים שהוזמנו" value={models.filter((m) => m.cartons).length} sub={`מתוך ${models.length}`} />
        <Stat label="קרטונים" value={num(total.cartons)} /><Stat label="זוגות" value={num(total.pairs)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Segments label="תצוגה" value={view} onChange={(v) => { setView(v); setQuery(""); setState(""); setCategory(""); }} options={[{ id: "stores", label: "לפי סניף" }, { id: "models", label: "לפי דגם" }]} />
        <SearchBox value={query} onChange={setQuery} placeholder={view === "models" ? "חיפוש דגם" : "חיפוש סניף"} />
        {view === "models" ? <Choice label="משפחה" all="כל המשפחות" value={category} options={unique(data.items.map((i) => i.category))} onChange={setCategory} />
          : <Choice label="מצב" all="כל הסניפים" value={state} options={[{ id: "sent", label: "שלחו" }, { id: "waiting", label: "עוד לא שלחו" }]} onChange={setState} />}
      </div>
      <div className="card divide-y divide-border">
        {view === "models" ? (
          shownModels.length === 0 ? <Empty title={models.length ? "אין דגמים מתאימים" : "אין דגמים שנפתחו להזמנה"} /> : shownModels.map((m) => (
            <ModelRow key={m.item.id} item={m.item} image={m.item.image} faded={!m.cartons} onOpen={() => setOpened(m)}
              note={<span className="text-muted">{m.item.avg !== null && `דירוג ${m.item.avg.toFixed(1)} · `}{m.lines.length ? many(m.lines.length, "סניף אחד הזמין", "סניפים הזמינו") : "אף סניף לא הזמין"}</span>}>
              <Amount cartons={m.cartons} pairs={m.pairs} />
            </ModelRow>
          ))
        ) : shownStores.length === 0 ? <Empty title={data.stores.length ? "אין סניפים מתאימים" : "עדיין אין סניפים"} /> : shownStores.map((s) => {
          const t = totals.get(s.id);
          return (
            <article key={s.id} className="px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-3 text-sm">
              <div className="flex-1 min-w-0 basis-40">
                <h2 className="font-medium">{s.submittedAt ? <Link className="hover:underline underline-offset-4" href={`/orders?store=${s.id}`} onClick={() => setQuery("")}>{s.name}</Link> : s.name}</h2>
                <p className="text-xs text-muted mt-0.5">{s.submittedAt ? <>נשלחה {fmtDateTime(s.submittedAt)}{s.byName && ` · ${s.byName}`}{s.drafted > 0 && <span className="block">יש עדכון שעוד לא נשלח</span>}</> : s.drafted ? `באמצע, החליטו על ${many(s.drafted, "דגם אחד", "דגמים")}` : "עוד לא התחילו"}</p>
              </div>
              {s.submittedAt && <>
                <Amount cartons={t?.cartons ?? 0} pairs={t?.pairs ?? 0} />
                <div className="flex gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
                  <Link className="btn btn-sm" href={`/orders?store=${s.id}`} onClick={() => setQuery("")}>צפייה</Link>
                  <button className="btn btn-sm whitespace-nowrap" onClick={() => void priority([s])}>לפריוריטי</button>
                  <button className="btn btn-sm" onClick={() => void exportStore(s)}>Excel</button>
                </div>
              </>}
            </article>
          );
        })}
      </div>
      {opened && (
        <Modal title={opened.item.name} onClose={() => setOpened(null)}>
          {opened.lines.length === 0 ? <p className="text-sm text-muted">אף סניף לא הזמין את הדגם.</p> : (
            <ul className="text-sm divide-y divide-border">
              {[...opened.lines].sort((a, b) => b.cartons - a.cartons).map((l) => (
                <li key={l.storeId} className="flex items-center justify-between gap-3 py-2"><span>{storeNames.get(l.storeId)}</span><Amount cartons={l.cartons} pairs={l.cartons * l.pairs} /></li>
              ))}
            </ul>
          )}
        </Modal>
      )}
    </>
  );
}

function Amount({ cartons, pairs, children }: { cartons: number; pairs: number; children?: ReactNode }) {
  return (
    <div className="shrink-0 text-left">
      <p className="font-bold whitespace-nowrap">{many(cartons, "קרטון אחד", "קרטונים")}</p>
      <p className="text-xs text-muted whitespace-nowrap">{num(pairs)} זוגות{children && <> · {children}</>}</p>
    </div>
  );
}
