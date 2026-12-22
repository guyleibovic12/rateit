"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, Footprints, Info, LogOut, Minus, Plus, Search, X } from "lucide-react";
import ThemeToggle from "./ThemeToggle";
import { logout } from "@/lib/client";
import { LEVELS, type Level } from "@/lib/levels";

export function Brand({ sub }: { sub?: string }) {
  return (
    <div className="leading-none">
      <span className="text-xl font-extrabold tracking-tight" dir="ltr">
        RateIt<span className="text-accent">.</span>
      </span>
      {sub && <span className="block text-[11px] text-muted mt-1">{sub}</span>}
    </div>
  );
}

/** The one top bar, for every role. */
export function TopBar({ season, name, children, onLogout }: { season?: string; name: string; children?: ReactNode; onLogout?: (() => void) | null }) {
  return (
    <header className="sticky top-0 z-30 bg-background/95 backdrop-blur border-b border-border">
      <div className="max-w-7xl mx-auto px-4 h-16 flex items-center gap-3">
        <Brand sub={season} />
        <div className="flex-1 flex items-center justify-center gap-2 min-w-0">{children}</div>
        <span className="text-sm font-medium truncate max-w-32 hidden sm:block">{name}</span>
        <ThemeToggle />
        {onLogout !== null && (
          <button className="btn btn-icon" aria-label="יציאה" title="יציאה" onClick={onLogout ?? (() => void logout())}>
            <LogOut size={18} />
          </button>
        )}
      </div>
    </header>
  );
}

export function PageTitle({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        {sub && <p className="text-sm text-muted mt-1">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

const NOTICE = {
  error: { icon: AlertCircle, color: "var(--danger)" },
  success: { icon: CheckCircle2, color: "var(--success)" },
  info: { icon: Info, color: "var(--info)" },
};
export function Notice({ type = "error", children }: { type?: keyof typeof NOTICE; children: ReactNode }) {
  const { icon: Icon, color } = NOTICE[type];
  return (
    <div
      role={type === "error" ? "alert" : "status"}
      className="flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-sm"
      style={{ background: `color-mix(in srgb, ${color} 11%, var(--surface))` }}
    >
      <Icon size={18} className="shrink-0 mt-0.5" style={{ color }} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="py-14 px-4 text-center space-y-3">
      <p className="font-semibold">{title}</p>
      {children && <div className="text-sm text-muted space-y-3">{children}</div>}
    </div>
  );
}

export const Loading = ({ error }: { error?: string }) =>
  error ? (
    <div className="p-6 max-w-md mx-auto"><Notice>{error}</Notice></div>
  ) : (
    <p className="py-24 text-center text-muted">טוען...</p>
  );

export function Progress({ value, total, label }: { value: number; total: number; label?: string }) {
  const pct = total > 0 ? Math.min(100, (value / total) * 100) : 0;
  return (
    <div className="h-2 rounded-full bg-surface-2 overflow-hidden" role="progressbar" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="text-2xl font-bold mt-1">{value}</p>
      {sub && <p className="text-xs text-muted mt-1">{sub}</p>}
    </div>
  );
}

/** Product photo on white, with a placeholder when it is missing or fails to load. */
export function Photo({ file, alt, className = "" }: { file?: string | null; alt: string; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <div className={`bg-white overflow-hidden flex items-center justify-center ${className}`}>
      {file && failed !== file ? (
        // eslint-disable-next-line @next/next/no-img-element -- authenticated files served by our own API
        <img src={`/api/files/${file}`} alt={alt} loading="lazy" onError={() => setFailed(file)} className="w-full h-full object-contain p-[4%]" />
      ) : (
        <Footprints className="w-1/3 max-w-12 h-auto text-gray-300" aria-label="אין תמונה" />
      )}
    </div>
  );
}

export function LevelBadge({ level, children }: { level: Level | null; children?: ReactNode }) {
  if (level === null) {
    return <span className="inline-block rounded-full px-2.5 py-1 text-xs font-medium bg-surface-2 text-muted whitespace-nowrap">{children ?? "טרם הוחלט"}</span>;
  }
  return (
    <span className={`lvl-${level} lvl-soft inline-block rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap`}>
      {children ?? LEVELS[level - 1].short}
    </span>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative flex-1 min-w-48">
      <Search size={17} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
      <input type="search" className="input pr-10" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </div>
  );
}

export function Choice({ value, onChange, all, options, label }: { value: string; onChange: (v: string) => void; all?: string; options: (string | { id: string; label: string })[]; label: string }) {
  return (
    <select className="input !w-auto max-w-full" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {all && <option value="">{all}</option>}
      {options.map((o) => {
        const { id, label: text } = typeof o === "string" ? { id: o, label: o } : o;
        return <option key={id} value={id}>{text}</option>;
      })}
    </select>
  );
}

export function Segments<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { id: T; label: ReactNode; title?: string }[]; label: string }) {
  return (
    <div className="inline-flex rounded-xl bg-surface-2 p-1 gap-1" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" title={o.title} aria-label={o.title} aria-pressed={value === o.id} onClick={() => onChange(o.id)}
          className={`px-3 min-h-9 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${value === o.id ? "bg-surface text-foreground shadow-sm" : "text-muted"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({ value, onChange, max = 999, min = 0, label }: { value: number | undefined; onChange: (v: number) => void; max?: number; min?: number; label: string }) {
  const set = (n: number) => onChange(Math.max(min, Math.min(max, Math.trunc(n) || 0)));
  return (
    <div className="inline-flex items-center rounded-xl border border-border bg-surface" role="group" aria-label={label}>
      <button type="button" className="w-10 h-10 grid place-items-center cursor-pointer disabled:opacity-35" aria-label="פחות" disabled={(value ?? 0) <= min} onClick={() => set((value ?? 0) - 1)}><Minus size={16} /></button>
      <input inputMode="numeric" className="w-10 h-10 text-center font-bold bg-transparent outline-none" aria-label={label} value={value ?? ""} placeholder="–"
        onChange={(e) => { const digits = e.target.value.replace(/\D/g, ""); if (digits) set(Number(digits)); }} onFocus={(e) => e.target.select()} />
      <button type="button" className="w-10 h-10 grid place-items-center cursor-pointer disabled:opacity-35" aria-label="יותר" disabled={(value ?? 0) >= max} onClick={() => set((value ?? 0) + 1)}><Plus size={16} /></button>
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title} className="m-auto w-[min(34rem,calc(100vw-2rem))] max-h-[90vh] rounded-2xl border border-border bg-surface text-foreground backdrop:bg-black/50">
      <div className="flex items-center justify-between px-5 py-4 border-b border-border">
        <h2 className="font-bold">{title}</h2>
        <button type="button" className="btn btn-icon btn-sm !w-9" aria-label="סגירה" onClick={() => ref.current?.close()}><X size={16} /></button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}
