"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Download, LayoutGrid, Maximize, RotateCcw, SlidersHorizontal, Store } from "lucide-react";
import DepthPhoto from "@/components/DepthPhoto";
import { Choice, Empty, Loading, Notice, Photo, Progress, SearchBox, Segments, Stepper, TopBar } from "@/components/ui";
import { api, errorText, fmtDateTime, fmtDay, groupBy, many, matches, num, RequestError, unique, useLoad, useSession } from "@/lib/client";
import { LEVELS, type Level } from "@/lib/levels";
import { familyOf } from "@/lib/proposal";
import { downloadSheets } from "@/lib/spreadsheet";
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
  images: string[];
}
interface Line { id: string; cartons: number; score: Level | null; suggested: number | null; reason: string | null }
type Choices = Record<string, number>;
interface ShopData { season: Season; items: Item[]; lines: Line[]; submittedAt: number | null; hasDraft: boolean; myRatings: number }

const cartonsText = (n: number) => many(n, "קרטון אחד", "קרטונים");

export default function ShopScreen({ fromRatings }: { fromRatings: boolean }) {
  const { session, season, error, reload } = useSession();
  if (!session) return <Loading error={error} />;
  if (!session.store) {
    return (
      <>
        <TopBar season={season?.name} name={session.user?.name ?? ""} onLogout={null}><RateLink signedIn={!!session.user} /></TopBar>
        <StoreForm needName={!session.user} fromRatings={fromRatings} onDone={reload} />
      </>
    );
  }
  return <StoreOrder key={session.store.id} storeName={session.store.name} rater={session.user?.name ?? null} fromRatings={fromRatings} />;
}

const RateLink = ({ signedIn }: { signedIn: boolean }) => (
  <Link href={signedIn ? "/rate" : "/"} className="px-2.5 py-2 text-sm font-medium text-muted hover:text-foreground">לדירוג</Link>
);

const ChangeStore = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="px-2.5 py-2 text-sm font-medium text-muted hover:text-foreground cursor-pointer whitespace-nowrap" onClick={onClick}>החלפת סניף</button>
);

/** Leaves the store but stays signed in as a rater, so ratings are not lost. */
async function changeStore() {
  await api("/api/auth/store", "DELETE");
  window.location.reload();
}

function StoreForm({ needName, fromRatings, onDone }: { needName: boolean; fromRatings: boolean; onDone: () => Promise<void> }) {
  const { data, error: loadError } = useLoad<{ stores: { id: string; name: string }[] }>("/api/auth/store");
  const [storeId, setStoreId] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/auth/store", "POST", { storeId, code, name });
      await onDone();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }
  return (
    <main className="max-w-sm mx-auto p-4 py-12">
      <form className="space-y-4" onSubmit={submit}>
        <div className="text-center space-y-2">
          <Store className="mx-auto text-accent" size={36} />
          <h1 className="text-2xl font-bold">לאיזה סניף ההזמנה?</h1>
          <p className="text-sm text-muted">{fromRatings ? "כדי להזמין צריך את קוד הסניף. מיד אחרי זה הטיוטה שלך תהיה מוכנה." : needName ? "ממלאים שם, סניף ואת הקוד שקיבלתם." : "כדי להזמין צריך לבחור סניף ולהקליד את הקוד שלו."}</p>
        </div>
        {needName && (
          <label className="label"><span>השם שלך</span>
            <input className="input min-h-12" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <label className="label"><span>הסניף</span>
          <select className="input min-h-12" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
            <option value="">בחירת סניף</option>
            {data?.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="label"><span>קוד הסניף</span>
          <input className="input min-h-12" type="password" autoComplete="current-password" value={code} onChange={(e) => setCode(e.target.value)} />
        </label>
        {data?.stores.length === 0 && <Notice type="info">עדיין לא הוגדרו סניפים.</Notice>}
        {(error || loadError) && <Notice>{error || loadError}</Notice>}
        <button className="btn btn-primary w-full min-h-12" disabled={busy || !storeId || !code || (needName && !name.trim())}>המשך</button>
      </form>
    </main>
  );
}

function StoreOrder({ storeName, rater, fromRatings }: { storeName: string; rater: string | null; fromRatings: boolean }) {
  const router = useRouter();
  const { data, error, reload } = useLoad<ShopData>("/api/shop");
  const [version, setVersion] = useState(0);
  const [preparing, setPreparing] = useState(fromRatings && !!rater);
  const [draftError, setDraftError] = useState("");
  const [draftNote, setDraftNote] = useState("");
  const started = useRef(false);

  const makeDraft = useCallback(async () => {
    setPreparing(true);
    setDraftError("");
    try {
      const create = (replace: boolean) => api<{ unavailable: number }>("/api/shop/draft", "POST", { replace });
      const made = await create(false).catch((e) => {
        if (!(e instanceof RequestError && e.data.exists)) throw e;
        return confirm("לסניף הזה כבר יש הזמנה או טיוטה. להכין טיוטה חדשה במקומה?\n\nהזמנה שכבר נשלחה תישאר בתוקף עד שתשלחו את החדשה.") ? create(true) : null;
      });
      if (made?.unavailable) setDraftNote(`${many(made.unavailable, "דגם אחד שדירגת", "דגמים שדירגת")} עוד לא פתוחים להזמנה, ולכן לא נכנסו לטיוטה.`);
      await reload();
      setVersion((v) => v + 1);
    } catch (e) {
      setDraftError(errorText(e));
    }
    setPreparing(false);
    router.replace("/shop");
  }, [reload, router]);

  useEffect(() => {
    if (!fromRatings || !rater || started.current) return;
    started.current = true;
     
    void makeDraft();
  }, [fromRatings, rater, makeDraft]);

  if (!data || preparing) return <Loading error={error} />;
  const bar = <TopBar season={data.season.name} name={storeName} onLogout={null}><RateLink signedIn={!!rater} /><ChangeStore onClick={() => void changeStore()} /></TopBar>;
  const choices = Object.fromEntries(data.lines.map((l) => [l.id, l.cartons]));

  if (!data.season.orderingOpen) {
    return (
      <>
        {bar}
        <main className="max-w-3xl mx-auto p-4 pb-12 space-y-5">
          <h1 className="text-2xl font-bold">ההזמנה של {storeName}</h1>
          <Notice type="info">ההזמנות סגורות כרגע. {data.submittedAt ? `ההזמנה נשלחה ב-${fmtDateTime(data.submittedAt)}.` : "לא נשלחה הזמנה מהסניף."}</Notice>
          {data.submittedAt && <><Lines items={data.items} choices={choices} /><Totals items={data.items} choices={choices} /><ExcelButton items={data.items} lines={data.lines} choices={choices} storeName={storeName} /></>}
        </main>
      </>
    );
  }
  return (
    <Order key={version} data={data} storeName={storeName} reload={reload} signedIn={!!rater}
      notice={draftError ? <Notice>{draftError}</Notice> : draftNote ? <Notice type="info">{draftNote}</Notice> : null}
      onMakeDraft={rater && data.myRatings > 0 ? makeDraft : null} />
  );
}

function totalsOf(items: Item[], choices: Choices) {
  const picked = items.filter((i) => choices[i.id] > 0);
  return {
    picked,
    cartons: picked.reduce((n, i) => n + choices[i.id], 0),
    pairs: picked.reduce((n, i) => n + choices[i.id] * i.pairs, 0),
  };
}

/** One row per item: how it was rated, what was suggested, what was chosen. */
function ExcelButton({ items, lines, choices, storeName }: { items: Item[]; lines: Line[]; choices: Choices; storeName: string }) {
  const byId = new Map(lines.map((l) => [l.id, l]));
  const t = totalsOf(items, choices);
  const run = () => downloadSheets(`הזמנה - ${storeName}`, [{ name: "הזמנה", rows: [
    ["דגם-צבע", "דגם", "משפחה", "מין", "דירוג", "משמעות הדירוג", "קרטונים שהוצעו", "קרטונים שנבחרו", "זוגות בקרטון", 'סה"כ זוגות'],
    ...items.map((i) => {
      const l = byId.get(i.id);
      const q = choices[i.id];
      return [i.sku ?? "", i.name, i.category ?? "", i.gender ?? "", l?.score ?? "", l?.score ? LEVELS[l.score - 1].short : "", l?.suggested ?? "", q ?? "", i.pairs, q === undefined ? "" : q * i.pairs];
    }),
    ['סה"כ', "", "", "", "", "", "", t.cartons, "", t.pairs],
  ] }]);
  return <button className="btn w-full" onClick={() => void run()}><Download size={17} /> הורדה ל-Excel</button>;
}

function Totals({ items, choices }: { items: Item[]; choices: Choices }) {
  const t = totalsOf(items, choices);
  return (
    <dl className="card grid grid-cols-3 divide-x divide-border text-center">
      {([["דגמים", t.picked.length], ["קרטונים", t.cartons], ["זוגות", t.pairs]] as const).map(([label, value]) => (
        <div key={label} className="py-3"><dt className="text-xs text-muted">{label}</dt><dd className="text-xl font-bold">{num(value)}</dd></div>
      ))}
    </dl>
  );
}

function Lines({ items, choices }: { items: Item[]; choices: Choices }) {
  const { picked } = totalsOf(items, choices);
  if (!picked.length) return <Empty title="לא נבחרו דגמים להזמנה" />;
  return [...groupBy(picked, familyOf)].map(([group, list]) => (
    <section key={group}>
      <h2 className="font-semibold mb-2">{group}</h2>
      <div className="card divide-y divide-border overflow-hidden">
        {list.map((i) => (
          <div key={i.id} className="offscreen flex items-center gap-3 p-3 [--h:5rem]">
            <Photo file={i.images[0]} alt="" className="w-14 h-14 rounded-lg shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">{i.name}</p>
              <p className="text-xs text-muted"><bdi>{i.sku}</bdi> · {i.pairs} זוגות בקרטון</p>
            </div>
            <div className="text-left whitespace-nowrap"><p className="font-bold">{cartonsText(choices[i.id])}</p><p className="text-xs text-muted">{num(choices[i.id] * i.pairs)} זוגות</p></div>
          </div>
        ))}
      </div>
    </section>
  ));
}

interface OrderProps {
  data: ShopData;
  storeName: string;
  signedIn: boolean;
  reload: () => Promise<void>;
  notice: React.ReactNode;
  onMakeDraft: (() => Promise<void>) | null;
}

function Order({ data, storeName, signedIn, reload, notice, onMakeDraft }: OrderProps) {
  const { items, season } = data;
  const lines = useMemo(() => new Map(data.lines.map((l) => [l.id, l])), [data.lines]);
  const [choices, setChoices] = useState<Choices>(() => Object.fromEntries(data.lines.map((l) => [l.id, l.cartons])));
  const [submittedAt, setSubmittedAt] = useState(data.submittedAt);
  const [unsent, setUnsent] = useState(data.hasDraft);
  const [screen, setScreen] = useState<"catalog" | "review" | "sent">("catalog");
  const [view, setView] = useState<"grid" | "single">("grid");
  const [at, setAt] = useState(0);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [gender, setGender] = useState("");
  const [filters, setFilters] = useState(false);
  const [state, setState] = useState<"all" | "todo" | "picked">("all");
  const [saveState, setSaveState] = useState<"" | "saving" | "saved">("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Autosave: at most one request at a time, carrying what changed since the last one.
  const latest = useRef(choices);
  const pending = useRef<Choices>({}); // changed and not saved yet
  const isDirty = () => Object.keys(pending.current).length > 0;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    queue.current = queue.current.catch(() => {}).then(async () => {
      if (!isDirty()) return;
      const changed = pending.current;
      pending.current = {};
      setSaveState("saving");
      try {
        await api("/api/shop", "PUT", { choices: changed });
        setSaveState("saved");
        setError("");
      } catch (e) {
        pending.current = { ...changed, ...pending.current };
        setSaveState("");
        setError(`הטיוטה לא נשמרה: ${errorText(e)}`);
        throw e;
      }
    });
    return queue.current;
  }, []);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (isDirty()) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      // Moving to the rating screens must not lose the last tap.
      if (isDirty()) void flush().catch(() => {});
    };
  }, [flush]);

  const update = useCallback((patch: Choices) => {
    latest.current = { ...latest.current, ...patch };
    pending.current = { ...pending.current, ...patch };
    setChoices(latest.current);
    setUnsent(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush().catch(() => {}), 500);
  }, [flush]);
  const enlarge = useCallback((n: number) => { setAt(n); setView("single"); window.scrollTo({ top: 0 }); }, []);
  const undecided = items.filter((i) => choices[i.id] === undefined);

  async function submit() {
    setBusy(true);
    setError("");
    try {
      await flush().catch(() => {});
      const r = await api<{ submittedAt: number }>("/api/shop", "POST", { choices: latest.current });
      pending.current = {};
      setSubmittedAt(r.submittedAt);
      setUnsent(false);
      show("sent");
    } catch (e) {
      setError(errorText(e));
      // The catalog changed while ordering: bring in the new items.
      if (e instanceof RequestError && e.status === 409) await reload();
    } finally {
      setBusy(false);
    }
  }
  async function leave() {
    try { await flush(); } catch { return; }
    await changeStore();
  }
  async function draftFromRatings() {
    try { await flush(); } catch { return; }
    await onMakeDraft?.();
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
  const index = Math.min(at, shown.length - 1);
  const place = new Map(shown.map((i, n) => [i.id, n]));
  const current = shown[index];
  const resetAt = <T,>(set: (v: T) => void) => (v: T) => { set(v); setAt(0); };
  const isDraft = unsent && data.lines.some((l) => l.suggested !== null);
  const activeFilters = Number(!!category) + Number(!!gender);

  return (
    <>
      <TopBar season={season.name} name={storeName} onLogout={null}><RateLink signedIn={signedIn} /><ChangeStore onClick={() => void leave()} /></TopBar>
      {screen === "sent" ? (
        <main className="max-w-md mx-auto p-4 py-14 text-center space-y-5">
          <div className="lvl-4 lvl-solid w-16 h-16 rounded-full grid place-items-center mx-auto"><Check size={32} /></div>
          <div><h1 className="text-2xl font-bold">ההזמנה נשלחה</h1><p className="text-sm text-muted mt-1">{storeName} · {submittedAt && fmtDateTime(submittedAt)}</p></div>
          <Totals items={items} choices={choices} />
          <ExcelButton items={items} lines={data.lines} choices={choices} storeName={storeName} />
          <p className="text-sm text-muted">אפשר לשנות ולשלוח שוב{season.deadline ? ` עד ${fmtDay(season.deadline)}` : " כל עוד ההזמנות פתוחות"}.</p>
          <button className="btn w-full" onClick={() => show("catalog")}>חזרה להזמנה</button>
        </main>
      ) : screen === "review" ? (
        <main className="max-w-3xl mx-auto p-4 pb-12 space-y-5">
          <button className="btn btn-sm" onClick={() => show("catalog")}><ChevronRight size={16} /> חזרה לשינויים</button>
          <h1 className="text-2xl font-bold">בדיקה לפני שליחה</h1>
          {error && <Notice>{error}</Notice>}
          {undecided.length > 0 && (
            <Notice type="info">
              <p>{undecided.length === 1 ? "נותר דגם אחד בלי החלטה." : `נותרו ${undecided.length} דגמים בלי החלטה.`} צריך להחליט על כולם לפני השליחה.</p>
              <div className="flex flex-wrap gap-2 mt-2.5">
                <button className="btn btn-sm" onClick={() => { setState("todo"); setAt(0); show("catalog"); }}>להחליט עכשיו</button>
                <button className="btn btn-sm" onClick={() => update(Object.fromEntries(undecided.map((i) => [i.id, 0])))}>לא להזמין אותם</button>
              </div>
            </Notice>
          )}
          <Lines items={items} choices={choices} />
          <Totals items={items} choices={choices} />
          <button className="btn btn-primary w-full min-h-12" disabled={busy || undecided.length > 0 || !items.length || (!unsent && !!submittedAt)} onClick={() => void submit()}>
            {busy ? "שולח..." : !unsent && submittedAt ? "ההזמנה כבר נשלחה" : submittedAt ? "שליחת עדכון להזמנה" : "שליחת ההזמנה"}
          </button>
          <ExcelButton items={items} lines={data.lines} choices={choices} storeName={storeName} />
        </main>
      ) : (
        <main className="max-w-7xl mx-auto p-4 pb-32 space-y-4">
          <div>
            <h1 className="text-2xl font-bold">{isDraft ? "הטיוטה שלך מוכנה" : "ההזמנה של הסניף"}</h1>
            <p className="text-sm text-muted mt-1">{storeName}{season.deadline && ` · אפשר להזמין עד ${fmtDay(season.deadline)}`}</p>
          </div>
          {isDraft && (
            <div className="rounded-2xl border-2 border-accent p-4">
              <p className="font-bold text-lg">זו רק טיוטה. שנו את הכמויות לפי דעתכם.</p>
              <p className="text-sm text-muted mt-1">הכמויות הן הצעה לפי הדירוג שלך. שום דבר לא נשלח עד שלוחצים על שליחה.</p>
            </div>
          )}
          {notice}
          {error && <Notice>{error}</Notice>}
          {submittedAt && <Notice type={unsent ? "info" : "success"}>{unsent ? "ההזמנה הקודמת בתוקף עד שתשלחו את השינויים." : `ההזמנה נשלחה ב-${fmtDateTime(submittedAt)}. אפשר לשנות ולשלוח שוב.`}</Notice>}
          {onMakeDraft && !isDraft && !submittedAt && items.length > 0 && (
            <button className="btn btn-primary w-full sm:w-auto min-h-12" onClick={() => void draftFromRatings()}>הכנת טיוטה מהדירוגים שלי</button>
          )}
          <div className="flex flex-wrap gap-2 items-center">
            <Segments label="אילו דגמים" value={state} onChange={resetAt(setState)} options={[{ id: "all", label: "הכל" }, { id: "picked", label: `בהזמנה (${totals.picked.length})` }, { id: "todo", label: `להחלטה (${undecided.length})` }]} />
            <Segments label="תצוגה" value={view} onChange={setView} options={[{ id: "grid", title: "כמה דגמים יחד", label: <LayoutGrid size={17} /> }, { id: "single", title: "דגם אחד גדול", label: <Maximize size={17} /> }]} />
            <button className="btn btn-sm !min-h-11" aria-expanded={filters} onClick={() => setFilters(!filters)}><SlidersHorizontal size={16} /> חיפוש וסינון{activeFilters > 0 && ` (${activeFilters})`}</button>
          </div>
          {filters && (
            <div className="flex flex-wrap gap-2">
              <SearchBox value={query} onChange={resetAt(setQuery)} placeholder="חיפוש שם או קוד" />
              <Choice label="משפחה" all="כל המשפחות" value={category} options={unique(items.map((i) => i.category))} onChange={resetAt(setCategory)} />
              <Choice label="מין" all="כל המינים" value={gender} options={unique(items.map((i) => i.gender))} onChange={resetAt(setGender)} />
            </div>
          )}
          {!current ? <Empty title={!items.length ? "אין עדיין דגמים להזמנה" : state === "todo" && !undecided.length ? "הוחלט על כל הדגמים" : "אין דגמים מתאימים"} /> : view === "single" ? (
            <>
              <p className="text-center text-sm text-muted">{familyOf(current)}</p>
              <div className="flex items-center justify-center gap-4">
                <button className="btn" disabled={index <= 0} onClick={() => setAt(index - 1)}><ChevronRight size={18} /> הקודם</button>
                <span className="text-sm text-muted">{index + 1} מתוך {shown.length}</span>
                <button className="btn" disabled={index >= shown.length - 1} onClick={() => setAt(index + 1)}>הבא <ChevronLeft size={18} /></button>
              </div>
              <ItemCard key={current.id} item={current} q={choices[current.id]} line={lines.get(current.id)} large onChange={update} place={index} onEnlarge={enlarge} />
            </>
          ) : [...groupBy(shown, familyOf)].map(([group, list]) => (
            <section key={group}>
              <h2 className="font-semibold mb-2.5 mt-3">{group} <span className="text-sm font-normal text-muted">({list.length})</span></h2>
              <div className="grid grid-cols-1 min-[430px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">{list.map((i) => <ItemCard key={i.id} item={i} q={choices[i.id]} line={lines.get(i.id)} onChange={update} place={place.get(i.id)!} onEnlarge={enlarge} />)}</div>
            </section>
          ))}
        </main>
      )}
      {screen === "catalog" && items.length > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-20 bg-surface border-t border-border pb-[env(safe-area-inset-bottom)]">
          <div className="max-w-7xl mx-auto px-4 py-3 flex items-center gap-4">
            <div className="flex-1 min-w-0 space-y-1.5">
              <p className="text-sm font-semibold truncate">{cartonsText(totals.cartons)} · {num(totals.pairs)} זוגות</p>
              <Progress value={items.length - undecided.length} total={items.length} label="דגמים שהוחלטו" />
              <p className="text-xs text-muted truncate">{items.length - undecided.length} מתוך {items.length} הוחלטו{saveState && (saveState === "saving" ? " · שומר..." : " · נשמר")}</p>
            </div>
            <button className="btn btn-primary min-h-12" onClick={() => show("review")}>המשך לשליחה <ChevronLeft size={18} /></button>
          </div>
        </div>
      )}
    </>
  );
}

interface CardProps {
  item: Item;
  q: number | undefined;
  line: Line | undefined;
  large?: boolean;
  onChange: (patch: Choices) => void;
  place: number;
  onEnlarge: (place: number) => void;
}
/** Remembered, so that a tap redraws one card and not the whole catalog. */
const ItemCard = memo(function ItemCard({ item: i, q, line, large = false, onChange, place, onEnlarge }: CardProps) {
  const suggested = line?.suggested ?? null;
  return (
    <article className={`card overflow-hidden ${large ? "flex flex-col" : "offscreen grid grid-cols-[7.5rem_minmax(0,1fr)] min-[430px]:flex min-[430px]:flex-col"} ${q ? "!border-success" : ""} ${large ? "md:flex-row max-w-4xl mx-auto w-full" : ""}`}>
      <div className={large ? "aspect-square md:w-1/2" : "bg-white min-[430px]:aspect-square"}>
        {large ? <DepthPhoto key={i.id} file={i.images[0]} alt={i.name} /> : (
          <button type="button" className="block w-full h-full cursor-pointer" aria-label={`הגדלת ${i.name}`} onClick={() => onEnlarge(place)}>
            <DepthPhoto file={i.images[0]} alt={i.name} zoom={false} />
          </button>
        )}
      </div>
      <div className={`flex-1 flex flex-col gap-3 ${large ? "p-4 md:p-7 md:justify-center" : "p-3 min-[430px]:p-4"}`}>
        <div>
          <h3 className={`font-semibold ${large ? "text-2xl" : ""}`}>{i.name}</h3>
          <p className="text-xs text-muted mt-1"><bdi>{i.sku}</bdi></p>
          <p className="text-xs text-muted mt-0.5">{[i.sizes && `מידות ${i.sizes}`, `${i.pairs} זוגות בקרטון`].filter(Boolean).join(" · ")}</p>
          {large && i.notes && <p className="text-sm mt-2">{i.notes}</p>}
        </div>
        {line?.score && suggested !== null && (
          <div className={`lvl-${line.score} lvl-soft rounded-xl px-3 py-2.5 text-xs`}>
            <p className="font-bold">{suggested ? `הצענו ${cartonsText(suggested)}` : "הצענו לא להזמין"}</p>
            <p className="mt-0.5 text-foreground">{line.reason}</p>
            {q !== suggested && (
              <button type="button" className="mt-1.5 inline-flex items-center gap-1 font-semibold underline underline-offset-2 cursor-pointer" onClick={() => onChange({ [i.id]: suggested })}><RotateCcw size={12} /> חזרה להצעה</button>
            )}
          </div>
        )}
        <div className={`flex flex-wrap items-center justify-between gap-2 ${large ? "" : "mt-auto"}`}>
          <Stepper label={`קרטונים של ${i.name}`} value={q} onChange={(v) => onChange({ [i.id]: v })} />
          <button type="button" aria-pressed={q === 0} className={`btn btn-sm !min-h-10 ${q === 0 ? "!bg-foreground !text-background" : ""}`} onClick={() => onChange({ [i.id]: 0 })}>לא להזמין</button>
        </div>
        <p className="text-xs text-muted">{q === undefined ? "עוד לא הוחלט. כמה קרטונים להביא?" : q === 0 ? "לא יוזמן" : `${cartonsText(q)}, ${num(q * i.pairs)} זוגות`}</p>
      </div>
    </article>
  );
});
