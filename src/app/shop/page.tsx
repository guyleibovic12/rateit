"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, LayoutGrid, Maximize, Sparkles } from "lucide-react";
import { Choice, Empty, LevelBadge, Loading, Notice, Photo, Progress, SearchBox, Segments, Stepper, TopBar } from "@/components/ui";
import { api, errorText, fmtDateTime, fmtDay, logout, matches, num, RequestError, unique, useLoad, useSession, groupBy } from "@/lib/client";
import type { Level } from "@/lib/levels";
import type { Season } from "@/lib/types";

interface Item {
  id: string;
  sku: string | null;
  name: string;
  brand: string | null;
  category: string | null;
  gender: string | null;
  sizes: string | null;
  notes: string | null;
  pairs: number;
  level: Level;
  recommended: number;
  images: string[];
}
type Choices = Record<string, number>;
interface ShopData { season: Season; items: Item[]; choices: Choices; submittedAt: number | null; hasDraft: boolean }

const groupOf = (i: Item) => [i.category, i.gender].filter(Boolean).join(" · ") || "שונות";

export default function ShopPage() {
  const { session, ready, error: sessionError } = useSession(["store"]);
  const { data, error, reload } = useLoad<ShopData>("/api/shop");
  if (!ready || !session || !data) return <Loading error={sessionError || (ready ? error : "")} />;
  const { season } = data;

  if (season.stage === "rating" || season.stage === "decision") {
    return (
      <>
        <TopBar season={season.name} name={session.name} />
        <main className="max-w-md mx-auto p-4"><Empty title="ההזמנות עוד לא נפתחו">הקולקציה של {season.name} עדיין נבחרת. ברגע שההזמנות ייפתחו, הדגמים המאושרים יופיעו כאן.</Empty></main>
      </>
    );
  }
  if (!season.orderingOpen) {
    return (
      <>
        <TopBar season={season.name} name={session.name} />
        <main className="max-w-3xl mx-auto p-4 pb-12 space-y-5">
          <h1 className="text-2xl font-bold">ההזמנה של {session.name}</h1>
          <Notice type="info">ההזמנות לעונה נסגרו. {data.submittedAt ? `ההזמנה נשלחה ב-${fmtDateTime(data.submittedAt)}.` : "לא נשלחה הזמנה מהחנות."}</Notice>
          {data.submittedAt && <><Lines items={data.items} choices={data.choices} /><Totals items={data.items} choices={data.choices} /></>}
        </main>
      </>
    );
  }
  return <Order key={session.id} data={data} storeName={session.name} reload={reload} />;
}

function totalsOf(items: Item[], choices: Choices) {
  const picked = items.filter((i) => choices[i.id] > 0);
  return {
    picked,
    cartons: picked.reduce((n, i) => n + choices[i.id], 0),
    pairs: picked.reduce((n, i) => n + choices[i.id] * i.pairs, 0),
  };
}

function Totals({ items, choices }: { items: Item[]; choices: Choices }) {
  const t = totalsOf(items, choices);
  return (
    <dl className="card grid grid-cols-3 divide-x divide-border text-center">
      {[["דגמים", t.picked.length], ["קרטונים", t.cartons], ["זוגות", t.pairs]].map(([label, value]) => (
        <div key={label} className="py-3"><dt className="text-xs text-muted">{label}</dt><dd className="text-xl font-bold">{num(value as number)}</dd></div>
      ))}
    </dl>
  );
}

function Lines({ items, choices }: { items: Item[]; choices: Choices }) {
  const { picked } = totalsOf(items, choices);
  if (!picked.length) return <Empty title="לא נבחרו דגמים להזמנה" />;
  return (
    <>
      {[...groupBy(picked, groupOf)].map(([group, list]) => (
        <section key={group}>
          <h2 className="font-semibold mb-2">{group}</h2>
          <div className="card divide-y divide-border overflow-hidden">
            {list.map((i) => (
              <div key={i.id} className="flex items-center gap-3 p-3">
                <Photo file={i.images[0]} alt="" className="w-14 h-14 rounded-lg shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{i.name}</p>
                  <p className="text-xs text-muted"><bdi>{i.sku}</bdi> · {i.pairs} זוגות בקרטון</p>
                </div>
                <div className="text-left whitespace-nowrap"><p className="font-bold">{choices[i.id]} קרט׳</p><p className="text-xs text-muted">{num(choices[i.id] * i.pairs)} זוגות</p></div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function Order({ data, storeName, reload }: { data: ShopData; storeName: string; reload: () => Promise<void> }) {
  const { items, season } = data;
  const [choices, setChoices] = useState<Choices>(data.choices);
  const [submittedAt, setSubmittedAt] = useState(data.submittedAt);
  const [unsent, setUnsent] = useState(data.hasDraft);
  const [screen, setScreen] = useState<"catalog" | "review" | "sent">("catalog");
  const [view, setView] = useState<"grid" | "single">("grid");
  const [at, setAt] = useState(0);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [gender, setGender] = useState("");
  const [state, setState] = useState<"all" | "todo" | "picked">("all");
  const [saveState, setSaveState] = useState<"" | "saving" | "saved">("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Autosave: at most one request at a time, always carrying the newest choices.
  const latest = useRef(choices);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    queue.current = queue.current.catch(() => {}).then(async () => {
      if (!dirty.current) return;
      dirty.current = false;
      setSaveState("saving");
      try {
        await api("/api/shop", "PUT", { choices: latest.current });
        setSaveState("saved");
        setError("");
      } catch (e) {
        dirty.current = true;
        setSaveState("");
        setError(`הטיוטה לא נשמרה: ${errorText(e)}`);
        throw e;
      }
    });
    return queue.current;
  }, []);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  function update(patch: Choices) {
    latest.current = { ...latest.current, ...patch };
    dirty.current = true;
    setChoices(latest.current);
    setUnsent(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush().catch(() => {}), 500);
  }
  const undecided = items.filter((i) => choices[i.id] === undefined);
  const fill = (value: (i: Item) => number) => update(Object.fromEntries(undecided.map((i) => [i.id, value(i)])));

  async function submit() {
    setBusy(true);
    setError("");
    try {
      await flush().catch(() => {});
      const r = await api<{ submittedAt: number }>("/api/shop", "POST", { choices: latest.current });
      dirty.current = false;
      setSubmittedAt(r.submittedAt);
      setUnsent(false);
      show("sent");
    } catch (e) {
      setError(errorText(e));
      // The collection changed while ordering: bring in the new items.
      if (e instanceof RequestError && e.status === 409) await reload();
    } finally {
      setBusy(false);
    }
  }
  async function leave() {
    try { await flush(); } catch { return; }
    await logout();
  }
  function show(next: typeof screen) {
    setScreen(next);
    window.scrollTo({ top: 0 });
  }

  const shown = items.filter((i) =>
    (!category || i.category === category) && (!gender || i.gender === gender) &&
    (state === "all" || (state === "todo" ? choices[i.id] === undefined : choices[i.id] > 0)) &&
    matches(query, i.name, i.sku, i.brand));
  const totals = totalsOf(items, choices);
  const current = shown[Math.min(at, shown.length - 1)];
  const resetAt = <T,>(set: (v: T) => void) => (v: T) => { set(v); setAt(0); };

  const card = (i: Item, large = false) => {
    const q = choices[i.id];
    return (
      <article key={i.id} className={`card overflow-hidden flex flex-col ${q ? "!border-success" : ""} ${large ? "md:flex-row max-w-4xl mx-auto w-full" : ""}`}>
        <Photo file={i.images[0]} alt={i.name} className={large ? "aspect-square md:w-1/2" : "aspect-[4/3]"} />
        <div className={`p-4 flex-1 flex flex-col gap-3 ${large ? "md:p-7 md:justify-center" : ""}`}>
          <div>
            <h3 className={`font-semibold ${large ? "text-2xl" : ""}`}>{i.name}</h3>
            <p className="text-xs text-muted mt-1"><bdi>{i.sku}</bdi></p>
            <p className="text-xs text-muted mt-0.5">{[i.sizes && `מידות ${i.sizes}`, `${i.pairs} זוגות בקרטון`].filter(Boolean).join(" · ")}</p>
            {large && i.notes && <p className="text-sm mt-2">{i.notes}</p>}
          </div>
          <button type="button" onClick={() => update({ [i.id]: i.recommended })} aria-label={`הזמנה לפי ההמלצה, ${i.recommended} קרטונים`} className={`lvl-${i.level} lvl-soft rounded-xl px-3 min-h-10 text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer`}>
            <span>מומלץ: {i.recommended === 1 ? "קרטון אחד" : `${i.recommended} קרטונים`}</span>
            {q === i.recommended ? <Check size={16} /> : <LevelBadge level={i.level} />}
          </button>
          <div className={`flex items-center justify-between gap-2 ${large ? "" : "mt-auto"}`}>
            <Stepper label={`קרטונים של ${i.name}`} value={q} onChange={(v) => update({ [i.id]: v })} />
            <button type="button" aria-pressed={q === 0} className={`btn btn-sm !min-h-10 ${q === 0 ? "!bg-foreground !text-background" : ""}`} onClick={() => update({ [i.id]: 0 })}>לא להזמין</button>
          </div>
          <p className="text-xs text-muted">{q === undefined ? "עוד לא הוחלט" : q === 0 ? "לא יוזמן" : `${num(q * i.pairs)} זוגות`}</p>
        </div>
      </article>
    );
  };

  return (
    <>
      <TopBar season={season.name} name={storeName} onLogout={() => void leave()} />
      {screen === "sent" ? (
        <main className="max-w-md mx-auto p-4 py-14 text-center space-y-5">
          <div className="lvl-4 lvl-solid w-16 h-16 rounded-full grid place-items-center mx-auto"><Check size={32} /></div>
          <div><h1 className="text-2xl font-bold">ההזמנה נשלחה</h1><p className="text-sm text-muted mt-1">{storeName} · {submittedAt && fmtDateTime(submittedAt)}</p></div>
          <Totals items={items} choices={choices} />
          <p className="text-sm text-muted">אפשר לעדכן ולשלוח שוב{season.deadline ? ` עד ${fmtDay(season.deadline)}` : " כל עוד ההזמנות פתוחות"}.</p>
          <div className="grid grid-cols-2 gap-2"><button className="btn" onClick={() => show("catalog")}>חזרה לקטלוג</button><button className="btn" onClick={() => show("review")}>הצגת ההזמנה</button></div>
        </main>
      ) : screen === "review" ? (
        <main className="max-w-3xl mx-auto p-4 pb-12 space-y-5">
          <button className="btn btn-sm" onClick={() => show("catalog")}><ChevronRight size={16} /> חזרה לקטלוג</button>
          <h1 className="text-2xl font-bold">בדיקה לפני שליחה</h1>
          {error && <Notice>{error}</Notice>}
          {undecided.length > 0 && (
            <Notice type="info">
              <p>נותרו {undecided.length} דגמים בלי החלטה. צריך להחליט על כולם לפני השליחה.</p>
              <div className="flex flex-wrap gap-2 mt-2.5">
                <button className="btn btn-sm" onClick={() => { setState("todo"); setAt(0); show("catalog"); }}>הצגת הדגמים שנותרו</button>
                <button className="btn btn-sm" onClick={() => fill(() => 0)}>לא להזמין אותם</button>
              </div>
            </Notice>
          )}
          <Lines items={items} choices={choices} />
          <Totals items={items} choices={choices} />
          <button className="btn btn-primary w-full min-h-12" disabled={busy || undecided.length > 0 || !items.length || (!unsent && !!submittedAt)} onClick={() => void submit()}>
            {busy ? "שולח..." : !unsent && submittedAt ? "ההזמנה כבר נשלחה" : submittedAt ? "שליחת עדכון להזמנה" : "שליחת ההזמנה"}
          </button>
        </main>
      ) : (
        <main className="max-w-7xl mx-auto p-4 pb-32 space-y-4">
          <div>
            <h1 className="text-2xl font-bold">הקולקציה להזמנה</h1>
            <p className="text-sm text-muted mt-1">הכמות המומלצת נקבעה לפי דירוג הצוות והחלטת הרכש.{season.deadline && ` אפשר להזמין עד ${fmtDay(season.deadline)}.`}</p>
          </div>
          {error && <Notice>{error}</Notice>}
          {submittedAt && <Notice type={unsent ? "info" : "success"}>{unsent ? "יש שינויים שעוד לא נשלחו. ההזמנה הקודמת בתוקף עד שתשלחו עדכון." : `ההזמנה נשלחה ב-${fmtDateTime(submittedAt)}. אפשר לשנות ולשלוח שוב.`}</Notice>}
          <div className="flex flex-wrap gap-2">
            <SearchBox value={query} onChange={resetAt(setQuery)} placeholder="חיפוש שם או קוד" />
            <Choice label="משפחה" all="כל המשפחות" value={category} options={unique(items.map((i) => i.category))} onChange={resetAt(setCategory)} />
            <Choice label="מין" all="כל המינים" value={gender} options={unique(items.map((i) => i.gender))} onChange={resetAt(setGender)} />
            <Segments label="מצב" value={state} onChange={resetAt(setState)} options={[{ id: "all", label: "הכל" }, { id: "todo", label: `להחלטה (${undecided.length})` }, { id: "picked", label: "בהזמנה" }]} />
            <Segments label="תצוגה" value={view} onChange={setView} options={[{ id: "grid", title: "רשת", label: <LayoutGrid size={17} /> }, { id: "single", title: "דגם גדול", label: <Maximize size={17} /> }]} />
          </div>
          {undecided.length > 0 && (
            <button className="btn btn-sm" onClick={() => { if (confirm(`למלא ${undecided.length} דגמים שעוד לא הוחלט עליהם לפי הכמות המומלצת?`)) fill((i) => i.recommended); }}>
              <Sparkles size={15} /> מילוי {undecided.length} הנותרים לפי ההמלצה
            </button>
          )}
          {!current ? <Empty title={items.length ? "אין דגמים שמתאימים לסינון" : "אין עדיין דגמים להזמנה"} /> : view === "single" ? (
            <>
              <div className="flex items-center justify-center gap-4">
                <button className="btn" disabled={at <= 0} onClick={() => setAt(Math.min(at, shown.length - 1) - 1)}><ChevronRight size={18} /> הקודם</button>
                <span className="text-sm text-muted">{Math.min(at, shown.length - 1) + 1} מתוך {shown.length}</span>
                <button className="btn" disabled={at >= shown.length - 1} onClick={() => setAt(at + 1)}>הבא <ChevronLeft size={18} /></button>
              </div>
              {card(current, true)}
            </>
          ) : [...groupBy(shown, groupOf)].map(([group, list]) => (
            <section key={group}>
              <h2 className="font-semibold mb-2.5 mt-3">{group} <span className="text-sm font-normal text-muted">({list.length})</span></h2>
              <div className="grid grid-cols-1 min-[430px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">{list.map((i) => card(i))}</div>
            </section>
          ))}
        </main>
      )}
      {screen === "catalog" && items.length > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-20 bg-surface border-t border-border pb-[env(safe-area-inset-bottom)]">
          <div className="max-w-7xl mx-auto px-4 py-3 flex items-center gap-4">
            <div className="flex-1 min-w-0 space-y-1.5">
              <p className="text-sm font-semibold truncate">{num(totals.cartons)} קרטונים · {num(totals.pairs)} זוגות</p>
              <Progress value={items.length - undecided.length} total={items.length} label="דגמים שהוחלטו" />
              <p className="text-xs text-muted truncate">{items.length - undecided.length} מתוך {items.length} הוחלטו{saveState && (saveState === "saving" ? " · שומר..." : " · הטיוטה נשמרה")}</p>
            </div>
            <button className="btn btn-primary min-h-12" onClick={() => show("review")}>לסיכום ההזמנה <ChevronLeft size={18} /></button>
          </div>
        </div>
      )}
    </>
  );
}
