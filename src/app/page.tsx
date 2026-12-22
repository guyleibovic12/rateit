"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorText, logout, useSession } from "@/lib/client";
import ThemeToggle from "@/components/ThemeToggle";

export default function HomePage() {
  const { session, error: loadError } = useSession();
  const user = session?.user;
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  async function login(asName: string | null) {
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/login", "POST", { name: asName || "" });
      router.push("/rate");
    } catch (e) {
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
            להזמנה (עם קוד סניף)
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
          <div className="mx-auto w-16 h-16 rounded-2xl bg-accent flex items-center justify-center text-3xl mb-4">
            👟
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight">RateIt</h1>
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
          onClick={() => login(null)}
          disabled={busy}
          className="w-full rounded-xl border border-border py-3.5 font-medium text-muted active:scale-[0.98] transition"
        >
          המשך כאנונימי
        </button>

        <p className="text-center text-sm text-muted">
          רוצים להזמין בלי לדרג?{" "}
          <Link href="/shop" className="text-foreground font-medium underline underline-offset-4">
            ישר להזמנה, עם קוד סניף
          </Link>
        </p>
      </div>
    </main>
  );
}
