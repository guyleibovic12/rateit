"use client";

import { useRef, useState } from "react";
import { FileArchive, FolderOpen, Images, Trash2 } from "lucide-react";
import { Choice, Empty, Loading, Notice, PageTitle, Photo, Progress, SearchBox, Stat } from "@/components/ui";
import { api, errorText, many, matches, useLoad } from "@/lib/client";
import type { ModelImage } from "@/lib/types";

interface ModelRow { id: string; name: string; sku: string | null; active: number; images: string[] }
interface Result { assigned: number; unassigned: number; skipped: number }
const BATCH = 20;
const CHUNK = 8 * 1024 * 1024; // Cloudflare refuses requests over 100MB, so big files go in parts

export default function PhotosPage() {
  const models = useLoad<{ models: ModelRow[] }>("/api/models?all=1");
  const images = useLoad<{ images: ModelImage[] }>("/api/images");
  const [target, setTarget] = useState("");
  const [show, setShow] = useState("");
  const [query, setQuery] = useState("");
  const [progress, setProgress] = useState<{ text: string; done: number; total: number } | null>(null);
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const zip = useRef<HTMLInputElement>(null);

  const refresh = () => Promise.all([models.reload(), images.reload()]);

  async function sendBig(file: File, onPart: (fraction: number) => void): Promise<Result> {
    const uploadId = crypto.randomUUID();
    const total = Math.ceil(file.size / CHUNK);
    let result = {} as Result;
    for (let i = 0; i < total; i++) {
      const fd = new FormData();
      fd.append("uploadId", uploadId);
      fd.append("chunkIndex", String(i));
      fd.append("totalChunks", String(total));
      fd.append("originalName", file.name);
      if (target) fd.append("modelId", target);
      fd.append("chunk", file.slice(i * CHUNK, (i + 1) * CHUNK), file.name);
      result = await api<Result>("/api/images/chunk", "POST", fd);
      onPart((i + 1) / total);
    }
    return result;
  }

  async function upload(list: FileList | null) {
    const all = Array.from(list ?? []);
    [files, folder, zip].forEach((r) => { if (r.current) r.current.value = ""; });
    const good = all.filter((f) => /\.(jpe?g|png|webp|gif|avif|bmp|zip)$/i.test(f.name) && !f.name.startsWith("."));
    if (!good.length) return void (all.length && setErrors(["לא נמצאו תמונות או קובץ ZIP"]));
    const small = good.filter((f) => f.size <= CHUNK);
    const big = good.filter((f) => f.size > CHUNK);
    const sum: Result = { assigned: 0, unassigned: 0, skipped: all.length - good.length };
    const add = (r: Result) => { sum.assigned += r.assigned; sum.unassigned += r.unassigned; sum.skipped += r.skipped; };
    const failed: string[] = [];
    setErrors([]);
    setMessage("");
    for (let i = 0; i < small.length; i += BATCH) {
      setProgress({ text: "מעלה תמונות", done: i, total: good.length });
      const batch = small.slice(i, i + BATCH);
      const fd = new FormData();
      if (target) fd.append("modelId", target);
      batch.forEach((f) => fd.append("files", f));
      try { add(await api<Result>("/api/images", "POST", fd)); } catch (e) { failed.push(`${batch[0].name}${batch.length > 1 ? ` ועוד ${batch.length - 1}` : ""}: ${errorText(e)}`); }
    }
    for (const [i, f] of big.entries()) {
      const at = small.length + i;
      setProgress({ text: `מעלה ${f.name}`, done: at, total: good.length });
      try { add(await sendBig(f, (p) => setProgress({ text: p === 1 ? `מעבד ${f.name}` : `מעלה ${f.name}`, done: at + p, total: good.length }))); } catch (e) { failed.push(`${f.name}: ${errorText(e)}`); }
    }
    setProgress(null);
    setErrors(failed);
    setMessage(`שויכו לדגמים: ${sum.assigned}. ממתינות לשיוך: ${sum.unassigned}${sum.skipped ? `. דולגו (לא תמונה, או מעל 15MB): ${sum.skipped}` : ""}.`);
    await refresh();
  }

  async function change(run: () => Promise<unknown>) {
    try { await run(); setErrors([]); } catch (e) { setErrors([errorText(e)]); }
    await refresh();
  }

  if (!models.data || !images.data) return <Loading error={models.error || images.error} />;
  const list = models.data.models;
  const byId = new Map(list.map((m) => [m.id, m]));
  const options = list.map((m) => ({ id: m.id, label: m.sku ? `${m.sku} · ${m.name}` : m.name }));
  const loose = images.data.images.filter((i) => !i.model_id);
  const missing = list.filter((m) => m.active && !m.images.length);
  const shown = images.data.images.filter((i) => {
    const m = i.model_id ? byId.get(i.model_id) : null;
    return (!show || (show === "loose") === !i.model_id) && matches(query, i.original_name, m?.name ?? null, m?.sku ?? null);
  });

  return (
    <>
      <PageTitle title="תמונות" sub="התמונות משויכות לדגמים לפי שם הקובץ." />
      <div className="grid grid-cols-3 gap-3">
        <Stat label="תמונות" value={images.data.images.length} />
        <Stat label="דגמים בלי תמונה" value={missing.length} />
        <Stat label="ממתינות לשיוך" value={loose.length} />
      </div>
      <section className="card p-5 space-y-4" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!progress) void upload(e.dataTransfer.files); }}>
        <div>
          <h2 className="font-semibold">העלאה</h2>
          <p className="text-sm text-muted mt-1">שם הקובץ הוא קוד הדגם-צבע, למשל <bdi>272338-35.jpg</bdi>. סימון B או S בין הדגם לצבע לא מפריע. לתמונה נוספת של אותו דגם: <bdi>272338-35_2.jpg</bdi>. אפשר גם לגרור לכאן קבצים או ZIP.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" disabled={!!progress} onClick={() => files.current?.click()}><Images size={17} /> תמונות</button>
          <button className="btn" disabled={!!progress} onClick={() => folder.current?.click()}><FolderOpen size={17} /> תיקייה</button>
          <button className="btn" disabled={!!progress} onClick={() => zip.current?.click()}><FileArchive size={17} /> קובץ ZIP</button>
          <Choice label="לאיזה דגם" all="שיוך אוטומטי לפי שם הקובץ" value={target} options={options} onChange={setTarget} />
        </div>
        <input ref={files} hidden type="file" multiple accept="image/*" onChange={(e) => void upload(e.target.files)} />
        <input ref={folder} hidden type="file" multiple {...{ webkitdirectory: "" }} onChange={(e) => void upload(e.target.files)} />
        <input ref={zip} hidden type="file" accept=".zip" onChange={(e) => void upload(e.target.files)} />
        {progress && <div className="space-y-2" role="status"><Progress value={progress.done} total={progress.total} /><p className="text-xs text-muted">{progress.text}. אין לסגור את החלון.</p></div>}
        {message && <Notice type={errors.length ? "info" : "success"}>{message}</Notice>}
        {errors.length > 0 && <Notice>{errors.map((e) => <p key={e}>{e}</p>)}</Notice>}
      </section>

      {missing.length > 0 && (
        <details className="card p-4 text-sm">
          <summary className="cursor-pointer font-medium">{many(missing.length, "דגם אחד", "דגמים")} בלי תמונה</summary>
          <p className="mt-3 text-muted flex flex-wrap gap-x-4 gap-y-1">{missing.map((m) => <bdi key={m.id}>{m.sku || m.name}</bdi>)}</p>
        </details>
      )}
      <div className="flex flex-wrap gap-2">
        <SearchBox value={query} onChange={setQuery} placeholder="חיפוש שם קובץ או דגם" />
        <Choice label="סינון" all="כל התמונות" value={show} onChange={setShow} options={[{ id: "loose", label: "ממתינות לשיוך" }, { id: "linked", label: "משויכות" }]} />
      </div>
      {shown.length === 0 ? <Empty title="אין תמונות להצגה" /> : (
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
          {shown.map((i) => (
            <article key={i.id} className="card overflow-hidden">
              <Photo file={i.filename} alt={i.original_name ?? ""} className="aspect-square" />
              <div className="p-2.5 space-y-2">
                <div className="flex items-center gap-1">
                  <p className="text-xs text-muted truncate flex-1"><bdi>{i.original_name}</bdi></p>
                  <button className="p-2 -m-1 text-muted hover:text-danger cursor-pointer" aria-label="מחיקת התמונה" onClick={() => { if (confirm("למחוק את התמונה?")) void change(() => api(`/api/images/${i.id}`, "DELETE")); }}><Trash2 size={15} /></button>
                </div>
                <select className={`input !min-h-9 !px-2 !text-xs ${i.model_id ? "" : "!border-accent"}`} aria-label="שיוך לדגם" value={i.model_id ?? ""} onChange={(e) => void change(() => api(`/api/images/${i.id}`, "PATCH", { modelId: e.target.value || null }))}>
                  <option value="">לא משויכת</option>
                  {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
