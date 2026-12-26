"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { api, errorText, logout, useSession } from "@/lib/client";
import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";

export default function HomePage() {
  const { session, error: loadError } = useSession();
  const user = session?.user;
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const nameInput = useRef<HTMLInputElement>(null);
  const warning = useRef<HTMLDialogElement>(null);

  async function login(asName: string | null) {
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/login", "POST", { name: asName || "" });
      router.push("/rate");
    } catch (e) {
      warning.current?.close();
      setError(errorText(e));
      setBusy(false);
    }
  }

  if (!session && !loadError) return <main className="min-h-screen" />;

  if (user) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6 relative">
        <div className="absolute top-4 left-4">
          <ThemeToggle />
        </div>
        <div className="w-full max-w-sm text-center space-y-4">
          <p className="text-muted">מחובר בשם</p>
          <p className="text-2xl font-bold">{user.name}</p>
          <Link
            href="/rate"
            className="block w-full rounded-xl bg-accent py-3.5 font-semibold text-white active:scale-[0.98] transition"
          >
            המשך לדירוג
          </Link>
          <Link href="/shop" className="block w-full rounded-xl border border-border bg-surface py-3.5 font-semibold">
            להזמנה
          </Link>
          <button onClick={() => void logout()} className="w-full py-3 text-muted">
            התנתק
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-6 relative">
      <div className="absolute top-4 left-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-sm space-y-8">
        <div className="text-center space-y-2">
          <h1 className="rounded-2xl bg-[#262625] text-white px-8 py-9 mb-5">
            <Logo className="w-full h-auto" />
          </h1>
          <p className="text-muted">מדרגים את הדגמים ומקבלים טיוטת הזמנה</p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) login(name.trim());
          }}
          className="space-y-3"
        >
          <input
            ref={nameInput}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="השם שלך"
            aria-label="השם שלך"
            maxLength={80}
            className="w-full rounded-xl bg-surface border border-border px-4 py-3.5 text-lg outline-none focus:border-accent transition"
            autoFocus
          />
          {(error || loadError) && <p className="text-danger text-sm">{error || loadError}</p>}
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="w-full rounded-xl bg-accent py-3.5 font-semibold text-white disabled:opacity-40 active:scale-[0.98] transition"
          >
            התחברות
          </button>
        </form>

        <div className="flex items-center gap-3">
          <div className="h-px flex-1 bg-border" />
          <span className="text-muted text-sm">או</span>
          <div className="h-px flex-1 bg-border" />
        </div>

        <button
          onClick={() => warning.current?.showModal()}
          disabled={busy}
          className="w-full rounded-xl border border-border py-3.5 font-medium text-muted active:scale-[0.98] transition"
        >
          המשך כאנונימי
        </button>

        <p className="text-center text-sm text-muted">
          רוצים להזמין בלי לדרג?{" "}
          <Link href="/shop" className="text-foreground font-medium underline underline-offset-4">
            ישר להזמנה
          </Link>
        </p>
      </div>

      <dialog
        ref={warning}
        aria-labelledby="warning-title"
        aria-describedby="warning-text"
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-border bg-surface p-6 text-center text-foreground backdrop:bg-black/60"
      >
        <h2 id="warning-title" className="text-xl font-bold">
          שימו לב: הבחירות לא יישמרו לכם
        </h2>
        <p id="warning-text" className="mt-3 mb-6 text-muted">
          בלי שם אי אפשר לחזור לדירוגים שלכם. אם תתנתקו או תעברו למכשיר אחר, תתחילו מההתחלה.
        </p>
        <button
          onClick={() => {
            warning.current?.close();
            nameInput.current?.focus();
          }}
          disabled={busy}
          className="w-full rounded-xl bg-accent py-3.5 font-semibold text-white active:scale-[0.98] transition"
        >
          להיכנס עם שם ולשמור
        </button>
        <button
          onClick={() => login(null)}
          disabled={busy}
          className="mt-3 w-full rounded-xl border border-border py-3.5 font-medium text-muted disabled:opacity-40"
        >
          להמשיך בלי לשמור
        </button>
      </dialog>
    </main>
  );
}
