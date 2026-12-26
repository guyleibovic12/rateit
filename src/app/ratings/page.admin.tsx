"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { Download, Eye, EyeOff, Users } from "lucide-react";
import { Filters } from "@/components/admin";
import { Choice, Empty, LevelBadge, Loading, Notice, PageTitle, Photo, SearchBox, Segments, Stat } from "@/components/ui";
import { api, errorText, fmtDateTime, many, matches, unique, useLoad, groupBy } from "@/lib/client";
import { averageLevel, LEVELS, statsOf, type Level, type RatingStats } from "@/lib/levels";
import { downloadSheets } from "@/lib/spreadsheet";

interface Item {
  id: string; ids: string[]; sku: string | null; name: string; brand: string | null; category: string | null; gender: string | null;
  active: number; ordered: number; image: string | null;
}
interface Data {
  items: Item[];
  votes: { modelId: string; userId: string; score: Level; at: string }[];
  raters: { id: string; name: string; anonymous: number }[];
}
type Who = "all" | "named" | "anonymous" | "manual";

export default function RatingsPage() {
  const { data, setData, error } = useLoad<Data>("/api/admin/ratings");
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
      return { item, stats, level: averageLevel(stats) };
    });
  }, [data, who, picked]);

  const typed = useDeferredValue(query);
  const byRater = useMemo(() => groupBy(data?.votes ?? [], (v) => v.userId), [data]);
  if (!data) return <Loading error={error} />;
  const shown = rows
    .filter(({ item, stats, level }) =>
      (!category || item.category === category) && matches(typed, item.name, item.sku, item.brand) &&
      (state === "hidden" ? !item.active : !!item.active) &&
      (state === "none" ? !stats.count : !/^[1-4]$/.test(state) || level === Number(state)))
    .sort((a, b) =>
      sort === "avg" ? (b.stats.avg ?? 0) - (a.stats.avg ?? 0) || b.stats.count - a.stats.count
      : sort === "low" ? (a.stats.avg ?? 9) - (b.stats.avg ?? 9)
      : sort === "split" ? spread(b.stats) - spread(a.stats)
      : (a.item.category ?? "").localeCompare(b.item.category ?? "", "he") || (a.item.sku ?? "").localeCompare(b.item.sku ?? ""));

  async function setActive(item: Item, active: boolean) {
    setBusy(true);
    try {
      for (const id of item.ids) await api(`/api/models/${id}`, "PATCH", { active });
      setData((d) => d && { ...d, items: d.items.map((i) => (i.id === item.id ? { ...i, active: Number(active) } : i)) });
      setSaveError("");
    } catch (e) {
      setSaveError(errorText(e));
    }
    setBusy(false);
  }

  function exportAll() {
    const names = new Map(data!.raters.map((r) => [r.id, r]));
    const items = new Map(data!.items.map((i) => [i.id, i]));
    void downloadSheets("דירוגים", [
      { name: "סיכום לפי דגם", rows: [
        ["קוד", "דגם", "מותג", "משפחה", "מין", "ממוצע", "מדרגים", "לא להביא", "בלי השלמות", "דגם טוב", "דגם מצוין", "רמה ממוצעת", "קרטונים שהוזמנו"],
        ...rows.map(({ item: i, stats: s, level }) => [i.sku ?? "", i.name, i.brand ?? "", i.category ?? "", i.gender ?? "", s.avg === null ? "" : Number(s.avg.toFixed(2)), s.count, ...s.votes, level ? LEVELS[level - 1].short : "", i.ordered]),
      ] },
      { name: "דירוגים", rows: [
        ["מדרג", "אנונימי", "קוד", "דגם", "ציון", "משמעות", "עודכן"],
        ...data!.votes.map((v) => [names.get(v.userId)?.name ?? "", names.get(v.userId)?.anonymous ? "כן" : "לא", items.get(v.modelId)?.sku ?? "", items.get(v.modelId)?.name ?? "", v.score, LEVELS[v.score - 1].short, fmtDateTime(v.at)]),
      ] },
    ]);
  }

  return (
    <>
      <PageTitle title="דירוגים" sub="מה הצוות חושב על כל דגם. דגם מוסתר לא מוצג לדירוג ולא להזמנה.">
        <button className="btn btn-primary" onClick={exportAll} disabled={!data.items.length}><Download size={17} /> Excel</button>
      </PageTitle>
      {(saveError || error) && <Notice>{saveError || error}</Notice>}
      <div className="grid grid-cols-3 gap-3">
        <Stat label="דירוגים" value={data.votes.length} />
        <Stat label="מדרגים" value={data.raters.length} />
        <Stat label="דגמים שדורגו" value={rows.filter((r) => r.stats.count).length} sub={`מתוך ${data.items.length}`} />
      </div>

      <section className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">דירוגים של</span>
          <Segments label="אילו מדרגים נספרים" value={who} onChange={(w) => { setWho(w); if (w === "manual") setShowRaters(true); }} options={[{ id: "all", label: "כולם" }, { id: "named", label: "בעלי שם" }, { id: "anonymous", label: "אנונימיים" }, { id: "manual", label: "בחירה" }]} />
          <button className="btn btn-sm mr-auto" aria-expanded={showRaters} onClick={() => setShowRaters(!showRaters)}><Users size={15} /> {many(data.raters.length, "מדרג אחד", "מדרגים")}</button>
        </div>
        {showRaters && (data.raters.length === 0 ? <p className="text-sm text-muted">עדיין אין דירוגים.</p> : (
          <div className="overflow-x-auto max-h-80">
            <table className="table">
              <thead><tr>{who === "manual" && <th><span className="sr-only">נספר</span></th>}<th>מדרג</th><th>דירוגים</th><th>ממוצע</th></tr></thead>
              <tbody>
                {data.raters.map((r) => {
                  const s = statsOf((byRater.get(r.id) ?? []).map((v) => v.score));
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

      <Filters>
        <SearchBox value={query} onChange={setQuery} placeholder="חיפוש שם, קוד או מותג" />
        <Choice label="משפחה" all="כל המשפחות" value={category} options={unique(data.items.map((i) => i.category))} onChange={setCategory} />
        <Choice label="מצב" all="כל הדגמים" value={state} onChange={setState} options={[...LEVELS.map((l) => ({ id: String(l.value), label: `ממוצע: ${l.short}` })), { id: "none", label: "עוד לא דורגו" }, { id: "hidden", label: "דגמים מוסתרים" }]} />
        <Choice label="מיון" value={sort} onChange={setSort} options={[{ id: "avg", label: "מהגבוה לנמוך" }, { id: "low", label: "מהנמוך לגבוה" }, { id: "split", label: "הכי שנויים במחלוקת" }, { id: "category", label: "לפי משפחה" }]} />
      </Filters>

      {shown.length === 0 ? <Empty title={data.items.length ? "אין דגמים מתאימים" : "הקטלוג ריק"} /> : (
        <div className="card divide-y divide-border">
          {shown.map(({ item: i, stats, level }) => (
            <article key={i.id} className="offscreen [--h:6rem] p-4 grid gap-x-5 gap-y-3 grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_10rem_auto] items-center">
              <div className="flex items-center gap-3 min-w-0 max-md:col-span-2">
                <Photo file={i.image} alt="" className="w-16 h-16 rounded-xl border border-border shrink-0" />
                <div className="min-w-0">
                  <h2 className="font-medium truncate">{i.name}</h2>
                  <p className="text-xs text-muted truncate"><bdi>{i.sku}</bdi>{[i.brand, i.category, i.gender].filter(Boolean).map((x) => ` · ${x}`)}</p>
                  {i.ordered > 0 && <p className="text-xs text-muted mt-0.5">הוזמנו {many(i.ordered, "קרטון אחד", "קרטונים")}</p>}
                </div>
              </div>
              <Votes stats={stats} level={level} />
              <button className="btn btn-sm justify-self-start" disabled={busy} onClick={() => void setActive(i, !i.active)}>
                {i.active ? <><EyeOff size={15} /> הסתרה</> : <><Eye size={15} /> החזרה לקטלוג</>}
              </button>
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

function Votes({ stats, level }: { stats: RatingStats; level: Level | null }) {
  if (!stats.count) return <p className="text-xs text-muted">עוד לא דורג</p>;
  const text = LEVELS.map((l) => `${l.short}: ${stats.votes[l.value - 1]}`).join(", ");
  return (
    <div className="space-y-1.5" title={text}>
      <div className="flex items-center gap-2"><strong>{stats.avg!.toFixed(1)}</strong><LevelBadge level={level} /></div>
      <div className="flex gap-0.5 h-1.5" role="img" aria-label={text}>
        {LEVELS.map((l) => stats.votes[l.value - 1] > 0 && <span key={l.value} className={`lvl-${l.value} rounded-full`} style={{ flex: stats.votes[l.value - 1], background: "var(--lvl)" }} />)}
      </div>
      <p className="text-xs text-muted">{stats.count === 1 ? "מדרג אחד" : `${many(stats.count, "מדרג אחד", "מדרגים")}`}</p>
    </div>
  );
}
