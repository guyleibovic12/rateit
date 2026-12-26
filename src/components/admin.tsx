"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { Empty, Modal, Photo, SearchBox } from "@/components/ui";
import { matches } from "@/lib/client";

/** Search first, then the lists. On a phone the search takes a full line and the lists share the next ones. */
export function Filters({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap [&>:first-child]:col-span-2 max-sm:[&>select]:!w-full">{children}</div>;
}

interface Shown { name: string; sku: string | null; brand?: string | null; category?: string | null; gender?: string | null }

/** One line in a list of models: photo, name and code, and whatever the screen adds beside them. */
export function ModelRow({ item, image, faded, note, onOpen, children }: { item: Shown; image?: string | null; faded?: boolean; note?: ReactNode; onOpen?: () => void; children?: ReactNode }) {
  const about = (
    <>
      <Photo file={image} alt="" className="w-12 h-12 rounded-lg border border-border shrink-0" />
      <span className="min-w-0">
        <span className="block font-medium truncate">{item.name}</span>
        <span className="block text-xs text-muted"><bdi>{item.sku}</bdi>{[item.brand, item.category, item.gender].filter(Boolean).map((x) => ` · ${x}`)}</span>
        {note && <span className="block text-xs mt-0.5">{note}</span>}
      </span>
    </>
  );
  return (
    <article className={`offscreen flex items-center gap-3 px-3 sm:px-4 py-3 text-sm [--h:4.75rem] ${faded ? "opacity-55" : ""}`}>
      {onOpen ? <button type="button" className="flex flex-1 min-w-0 items-center gap-3 text-right cursor-pointer" onClick={onOpen}>{about}</button>
        : <div className="flex flex-1 min-w-0 items-center gap-3">{about}</div>}
      {children}
    </article>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"" | "done" | "failed">("");
  async function copy() {
    // The clipboard is closed to pages that are not on https.
    try { await navigator.clipboard.writeText(text); setState("done"); } catch { setState("failed"); }
    setTimeout(() => setState(""), 2500);
  }
  return (
    <button type="button" className="btn btn-sm" onClick={() => void copy()}>
      {state === "done" ? <Check size={15} /> : <Copy size={15} />} {state === "done" ? "הועתק" : state === "failed" ? "לא הועתק, סמנו והעתיקו" : label}
    </button>
  );
}

const MOST = 40;
/** Finds one model by typing, instead of a list of the whole catalog. */
export function ModelPicker({ title, models, onPick, onClose, children }: { title: string; models: (Shown & { id: string; images: string[] })[]; onPick: (id: string) => void; onClose: () => void; children?: ReactNode }) {
  const [query, setQuery] = useState("");
  const found = models.filter((m) => matches(query, m.name, m.sku));
  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-3">
        {children}
        <SearchBox value={query} onChange={setQuery} placeholder="חיפוש שם או קוד" />
        {found.length === 0 ? <Empty title="אין דגם כזה" /> : (
          <div className="border border-border rounded-xl divide-y divide-border max-h-[45vh] overflow-y-auto">
            {found.slice(0, MOST).map((m) => <ModelRow key={m.id} item={m} image={m.images[0]} onOpen={() => onPick(m.id)} />)}
          </div>
        )}
        {found.length > MOST && <p className="text-xs text-muted">מוצגים {MOST} מתוך {found.length}. הקלידו כדי לצמצם.</p>}
      </div>
    </Modal>
  );
}
