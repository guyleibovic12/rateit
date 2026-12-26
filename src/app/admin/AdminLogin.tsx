"use client";

import { useState } from "react";
import Logo from "@/components/Logo";
import { Notice } from "@/components/ui";
import { api, errorText } from "@/lib/client";

/** Managers come here by address. Nothing on the other screens links to it. */
export default function AdminLogin({ onDone }: { onDone: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/auth/admin", "POST", { name, code });
      await onDone();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }
  return (
    <main className="min-h-screen grid place-items-center p-5">
      <form className="w-full max-w-sm space-y-4" onSubmit={submit}>
        <Logo className="h-9 w-auto" />
        <h1 className="text-2xl font-bold">כניסת מנהל</h1>
        <label className="label"><span>שם</span><input className="input min-h-12" autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="label"><span>קוד</span><input className="input min-h-12" type="password" autoComplete="current-password" value={code} onChange={(e) => setCode(e.target.value)} /></label>
        {error && <Notice>{error}</Notice>}
        <button className="btn btn-primary w-full min-h-12" disabled={busy || !name.trim()}>כניסה</button>
      </form>
    </main>
  );
}
