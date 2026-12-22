"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Download, Sparkles, Users } from "lucide-react";
import { Choice, Empty, LevelBadge, Loading, Notice, PageTitle, Photo, SearchBox, Segments, Stat } from "@/components/ui";
import { api, errorText, fmtDateTime, matches, unique, useLoad, useSession, groupBy } from "@/lib/client";
import { DEFAULT_CARTONS, LEVELS, recommendLevel, statsOf, type Level, type RatingStats } from "@/lib/levels";
import { downloadSheets } from "@/lib/spreadsheet";

interface Item {
  id: string; sku: string | null; name: string; brand: string | null; category: string | null; gender: string | null;
  pairs: number | null; decision_level: Level | null; rec_cartons: number | null; ordered: number; image: string | null;
}
interface Data {
  items: Item[];
  votes: { modelId: string; userId: string; score: Level; at: string }[];
  raters: { id: string; name: string; anonymous: number }[];
}
type Who = "all" | "named" | "anonymous" | "manual";

export default function DecisionsPage() {
  const { data, setData, error, reload } = useLoad<Data>("/api/admin/decisions");
  const { season } = useSession();
  const [who, setWho] = useState<Who>("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [showRaters, setShowRaters] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [state, setState] = useState("");
  const [sort, setSort] = useState("avg");
  const [saveError, setSaveError] = useState("");
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => {
    if (!data) return [];
    const counted = new Set(data.raters.filter((r) =>
      who === "all" || (who === "named" ? !r.anonymous : who === "anonymous" ? !!r.anonymous : picked.has(r.id))).map((r) => r.id));
    const byModel = groupBy(data.votes.filter((v) => counted.has(v.userId)), (v) => v.modelId);
    return data.items.map((item) => {
      const stats = statsOf((byModel.get(item.id) ?? []).map((v) => v.score));
      return { item, stats, suggested: recommendLevel(stats) };
    });
  }, [data, who, picked]);

  if (!data) return <Loading error={error} />;
  const cartonsFor = season?.cartons ?? DEFAULT_CARTONS;

  const shown = rows
    .filter(({ item, suggested }) =>
      (!category || item.category === category) && matches(query, item.name, item.sku, item.brand) &&
      (!state || (state === "open" && item.decision_level === null) || (state === "in" && (item.decision_level ?? 0) >= 2) || (state === "out" && item.decision_level === 1) ||
        (state === "differs" && item.decision_level !== null && suggested !== null && item.decision_level !== suggested)))
    .sort((a, b) =>
      sort === "avg" ? (b.stats.avg ?? 0) - (a.stats.avg ?? 0) || b.stats.count - a.stats.count
      : sort === "low" ? (a.stats.avg ?? 9) - (b.stats.avg ?? 9)
      : sort === "split" ? spread(b.stats) - spread(a.stats)
      : (a.item.category ?? "").localeCompare(b.item.category ?? "", "he") || (a.item.sku ?? "").localeCompare(b.item.sku ?? ""));
  const ready = shown.filter((r) => r.item.decision_level === null && r.suggested !== null);
  const count = (f: (i: Item) => boolean) => data.items.filter(f).length;

  async function decide(changes: { id: string; level: Level | null; cartons?: number }[]) {
    setBusy(true);
    const patch = new Map(changes.map((c) => [c.id, {
      decision_level: c.level, rec_cartons: c.level === null || c.level === 1 ? null : (c.cartons ?? cartonsFor[c.level]),
    }]));
    setData((d) => d && { ...d, items: d.items.map((i) => ({ ...i, ...patch.get(i.id) })) });
    try {
      await api("/api/admin/decisions", "PUT", { changes });
      setSaveError("");
    } catch (e) {
      setSaveError(`ההחלטה לא נשמרה: ${errorText(e)}`);
      await reload();
    }
    setBusy(false);
  }

  function exportAll() {
    const names = new Map(data!.raters.map((r) => [r.id, r]));
    const items = new Map(data!.items.map((i) => [i.id, i]));
    void downloadSheets("דירוגים והחלטות", [
      { name: "החלטות", rows: [
        ["קוד", "דגם", "מותג", "משפחה", "מין", "ממוצע", "מדרגים", "לא להביא", "בלי השלמות", "דגם טוב", "דגם מצוין", "המלצת הצוות", "החלטה", "קרטונים מומלצים לחנות"],
        ...rows.map(({ item: i, stats: s, suggested }) => [i.sku ?? "", i.name, i.brand ?? "", i.category ?? "", i.gender ?? "", s.avg === null ? "" : Number(s.avg.toFixed(2)), s.count, ...s.votes, suggested ? LEVELS[suggested - 1].short : "", i.decision_level ? LEVELS[i.decision_level - 1].short : "", i.rec_cartons ?? ""]),
      ] },
      { name: "דירוגים", rows: [
        ["מדרג", "אנונימי", "קוד", "דגם", "ציון", "משמעות", "עודכן"],
        ...data!.votes.map((v) => [names.get(v.userId)?.name ?? "", names.get(v.userId)?.anonymous ? "כן" : "לא", items.get(v.modelId)?.sku ?? "", items.get(v.modelId)?.name ?? "", v.score, LEVELS[v.score - 1].short, fmtDateTime(v.at)]),
      ] },
    ]);
  }

  return (
    <>
      <PageTitle title="דירוג והחלטות" sub="הצוות ממליץ לפי הדירוגים, ואתם קובעים מה נכנס לקולקציה ובאיזו כמות.">
        <button className="btn" onClick={exportAll} disabled={!data.items.length}><Download size={17} /> Excel</button>
        <button className="btn btn-primary" disabled={busy || !ready.length} onClick={() => {
          if (confirm(`לאשר את המלצת הצוות ל-${ready.length} דגמים שעוד לא הוחלט עליהם?`)) void decide(ready.map((r) => ({ id: r.item.id, level: r.suggested })));
        }}><Sparkles size={17} /> אישור המלצות ({ready.length})</button>
      </PageTitle>
      {(saveError || error) && <Notice>{saveError || error}</Notice>}
      {season?.stage === "ordering" && <Notice type="info">ההזמנות פתוחות. שינוי כאן מופיע מיד אצל החנויות.</Notice>}
      <div className="grid grid-cols-3 gap-3">
        <Stat label="נכנסים לקולקציה" value={count((i) => (i.decision_level ?? 0) >= 2)} />
        <Stat label="לא להביא" value={count((i) => i.decision_level === 1)} />
        <Stat label="ממתינים להחלטה" value={count((i) => i.decision_level === null)} />
      </div>

      <section className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">דירוגים של</span>
          <Segments label="אילו מדרגים נספרים" value={who} onChange={(w) => { setWho(w); if (w === "manual") setShowRaters(true); }} options={[{ id: "all", label: "כולם" }, { id: "named", label: "בעלי שם" }, { id: "anonymous", label: "אנונימיים" }, { id: "manual", label: "בחירה" }]} />
          <button className="btn btn-sm mr-auto" aria-expanded={showRaters} onClick={() => setShowRaters(!showRaters)}><Users size={15} /> {data.raters.length} מדרגים</button>
        </div>
        {showRaters && (data.raters.length === 0 ? <p className="text-sm text-muted">עדיין אין דירוגים.</p> : (
          <div className="overflow-x-auto max-h-80">
            <table className="table">
              <thead><tr>{who === "manual" && <th><span className="sr-only">נספר</span></th>}<th>מדרג</th><th>דירוגים</th><th>ממוצע</th></tr></thead>
              <tbody>
                {data.raters.map((r) => {
                  const s = statsOf(data.votes.filter((v) => v.userId === r.id).map((v) => v.score));
                  return (
                    <tr key={r.id}>
                      {who === "manual" && <td><input type="checkbox" aria-label={`לספור את ${r.name}`} checked={picked.has(r.id)} onChange={() => setPicked((p) => { const n = new Set(p); if (!n.delete(r.id)) n.add(r.id); return n; })} /></td>}
                      <td>{r.name}</td><td>{s.count} מתוך {data.items.length}</td><td>{s.avg?.toFixed(2) ?? "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </section>

      <div className="flex flex-wrap gap-2">
        <SearchBox value={query} onChange={setQuery} placeholder="חיפוש שם, קוד או מותג" />
        <Choice label="משפחה" all="כל המשפחות" value={category} options={unique(data.items.map((i) => i.category))} onChange={setCategory} />
        <Choice label="מצב" all="כל המצבים" value={state} onChange={setState} options={[{ id: "open", label: "ממתינים להחלטה" }, { id: "in", label: "נכנסים לקולקציה" }, { id: "out", label: "לא להביא" }, { id: "differs", label: "שונה מהמלצת הצוות" }]} />
        <Choice label="מיון" value={sort} onChange={setSort} options={[{ id: "avg", label: "מהגבוה לנמוך" }, { id: "low", label: "מהנמוך לגבוה" }, { id: "split", label: "הכי שנויים במחלוקת" }, { id: "category", label: "לפי משפחה" }]} />
      </div>

      {shown.length === 0 ? <Empty title={data.items.length ? "אין דגמים מתאימים" : "הקטלוג ריק"} /> : (
        <div className="card divide-y divide-border">
          {shown.map(({ item: i, stats, suggested }) => (
            <article key={i.id} className="p-4 grid gap-x-5 gap-y-3 md:grid-cols-[minmax(0,1fr)_10rem_auto] md:items-center">
              <div className="flex items-center gap-3 min-w-0">
                <Photo file={i.image} alt="" className="w-16 h-16 rounded-xl border border-border shrink-0" />
                <div className="min-w-0">
                  <h2 className="font-medium truncate">{i.name}</h2>
                  <p className="text-xs text-muted truncate"><bdi>{i.sku}</bdi>{[i.brand, i.category, i.gender].filter(Boolean).map((x) => ` · ${x}`)}</p>
                  {i.ordered > 0 && <p className="text-xs text-muted mt-0.5">כבר הוזמנו {i.ordered} קרטונים</p>}
                  {(i.decision_level ?? 0) >= 2 && !i.pairs && <Link className="text-xs text-danger underline" href="/admin/items?show=pairs">חסר זוגות בקרטון, לא ייפתח להזמנה</Link>}
                </div>
              </div>
              <Votes stats={stats} suggested={suggested} />
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex gap-1" role="group" aria-label={`החלטה על ${i.name}`}>
                  {LEVELS.map((l) => (
                    <button key={l.value} disabled={busy} title={`${l.label}, ${l.detail}`} aria-label={l.short} aria-pressed={i.decision_level === l.value}
                      onClick={() => void decide([{ id: i.id, level: i.decision_level === l.value ? null : l.value }])}
                      className={`lvl-${l.value} rounded-lg border px-2.5 min-h-10 text-xs font-semibold cursor-pointer whitespace-nowrap ${i.decision_level === l.value ? "lvl-solid" : "border-border hover:border-[var(--lvl)]"}`}>{l.short}</button>
                  ))}
                </div>
                <label className={`flex items-center gap-1.5 text-xs text-muted ${(i.decision_level ?? 0) >= 2 ? "" : "invisible"}`}>
                  <input key={i.rec_cartons} className="input !w-14 !min-h-10 !px-1 text-center" type="number" min={1} max={99} defaultValue={i.rec_cartons ?? ""} aria-label={`קרטונים מומלצים לחנות, ${i.name}`}
                    onBlur={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 1 && n <= 99) { if (n !== i.rec_cartons) void decide([{ id: i.id, level: i.decision_level, cartons: n }]); } else e.target.value = String(i.rec_cartons ?? ""); }} />
                  קרט׳ לחנות
                </label>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

/** How far apart the raters are: the variance of the votes. */
function spread(s: RatingStats): number {
  if (s.avg === null) return -1;
  return s.votes.reduce((sum, n, i) => sum + n * (i + 1 - s.avg!) ** 2, 0) / s.count;
}

function Votes({ stats, suggested }: { stats: RatingStats; suggested: Level | null }) {
  if (!stats.count) return <p className="text-xs text-muted">עוד לא דורג</p>;
  const text = LEVELS.map((l) => `${l.short}: ${stats.votes[l.value - 1]}`).join(", ");
  return (
    <div className="space-y-1.5" title={text}>
      <div className="flex items-center gap-2"><strong>{stats.avg!.toFixed(1)}</strong><LevelBadge level={suggested} /></div>
      <div className="flex gap-0.5 h-1.5" role="img" aria-label={text}>
        {LEVELS.map((l) => stats.votes[l.value - 1] > 0 && <span key={l.value} className={`lvl-${l.value} rounded-full`} style={{ flex: stats.votes[l.value - 1], background: "var(--lvl)" }} />)}
      </div>
      <p className="text-xs text-muted">{stats.count === 1 ? "מדרג אחד" : `${stats.count} מדרגים`}</p>
    </div>
  );
}
