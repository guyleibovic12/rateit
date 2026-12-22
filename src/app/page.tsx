"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Store, Users } from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";
import { Brand, Loading, Notice } from "@/components/ui";
import { api, errorText, homeFor, RequestError, useLoad, useSession } from "@/lib/client";
import type { Role } from "@/lib/types";

/** The single way in: staff by name (admins add a code), stores by store and code. */
export default function LoginPage() {
  const router = useRouter();
  const { session, season, ready } = useSession();
  const stores = useLoad<{ stores: { id: string; name: string }[] }>("/api/auth/store");
  const [as, setAs] = useState<"team" | "store">("team");
  const [name, setName] = useState("");
  const [storeId, setStoreId] = useState("");
  const [code, setCode] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (session) router.replace(homeFor(session.role));
  }, [session, router]);

  async function signIn(path: string, body: unknown) {
    setBusy(true);
    setError("");
    try {
      const { role } = await api<{ role: Role }>(path, "POST", body);
      router.push(homeFor(role));
    } catch (e) {
      // The first refusal only reveals the code field, so it is not shown as an error.
      const asksForCode = e instanceof RequestError && !!e.data.needsCode;
      if (asksForCode) setNeedsCode(true);
      if (!asksForCode || code) setError(errorText(e));
      setBusy(false);
    }
  }

  function choose(next: typeof as) {
    setAs(next);
    setCode("");
    setError("");
    setNeedsCode(false);
  }

  if (!ready || session) return <Loading />;
  const tab = (id: typeof as, label: string, sub: string, Icon: typeof Store) => (
    <button type="button" aria-pressed={as === id} onClick={() => choose(id)}
      className={`card p-4 text-right cursor-pointer transition ${as === id ? "!border-accent ring-1 ring-accent" : "hover:border-muted"}`}>
      <Icon size={22} className={as === id ? "text-accent" : "text-muted"} />
      <span className="block font-semibold mt-3">{label}</span>
      <span className="block text-xs text-muted mt-0.5">{sub}</span>
    </button>
  );

  return (
    <main className="min-h-screen flex flex-col p-5">
      <div className="flex justify-between items-center"><Brand /><ThemeToggle /></div>
      <div className="flex-1 grid place-items-center py-8">
        <div className="w-full max-w-md space-y-6">
          <div>
            <h1 className="text-3xl font-extrabold">{season?.name}</h1>
            <p className="text-muted mt-1.5">דירוג הקולקציה והזמנות הזכיינים</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {tab("team", "צוות", "דירוג וניהול", Users)}
            {tab("store", "חנות זכיין", "הזמנת קולקציה", Store)}
          </div>

          {as === "team" ? (
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void signIn("/api/auth/login", { name, code }); }}>
              <label className="label"><span>השם שלך</span>
                <input className="input" value={name} autoComplete="username" maxLength={80} onChange={(e) => { setName(e.target.value); setNeedsCode(false); setCode(""); }} />
              </label>
              {needsCode && (
                <label className="label"><span>קוד מנהל</span>
                  <input className="input" type="password" value={code} autoFocus autoComplete="current-password" onChange={(e) => setCode(e.target.value)} />
                </label>
              )}
              {error && <Notice>{error}</Notice>}
              <button className="btn btn-primary w-full min-h-12" disabled={busy || !name.trim() || (needsCode && !code)}>כניסה</button>
              <button type="button" className="btn w-full" disabled={busy} onClick={() => void signIn("/api/auth/login", { name: "" })}>דירוג אנונימי</button>
            </form>
          ) : (
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void signIn("/api/auth/store", { storeId, code }); }}>
              <label className="label"><span>החנות</span>
                <select className="input" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
                  <option value="">בחרו חנות</option>
                  {stores.data?.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label className="label"><span>קוד כניסה</span>
                <input className="input" type="password" value={code} autoComplete="current-password" onChange={(e) => setCode(e.target.value)} />
              </label>
              {stores.data?.stores.length === 0 && <Notice type="info">עדיין לא הוגדרו חנויות. פנו למנהל.</Notice>}
              {(error || stores.error) && <Notice>{error || stores.error}</Notice>}
              <button className="btn btn-primary w-full min-h-12" disabled={busy || !storeId || !code}>כניסה להזמנה</button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
