"use client";

import { useDeferredValue, useRef, useState } from "react";
import { FileArchive, FolderOpen, ImagePlus, Images, Trash2 } from "lucide-react";
import { Filters, ModelPicker, ModelRow } from "@/components/admin";
import { Choice, Empty, Loading, Notice, PageTitle, Photo, Progress, SearchBox, Stat } from "@/components/ui";
import { api, errorText, many, matches, useLoad } from "@/lib/client";
import { isImageName, MAX_IMAGE_SIZE } from "@/lib/photo-rules";
import { shrinkPhoto } from "@/lib/shrink";
import { readZip } from "@/lib/zip";
import type { ModelImage } from "@/lib/types";

interface Row { id: string; name: string; sku: string | null; active: number; inFilter: number; images: string[] }
interface Result { assigned: number; unassigned: number; skipped: number }
const BATCH = 20;
const BATCH_BYTES = 16 * 1024 * 1024;

export default function PhotosPage() {
  const models = useLoad<{ models: Row[] }>("/api/models");
  const images = useLoad<{ images: ModelImage[] }>("/api/images");
  const [picking, setPicking] = useState<ModelImage | null>(null);
  const target = useRef<string | null>(null); // the model a photo was chosen for; null goes by file name
  const [show, setShow] = useState("");
  const [query, setQuery] = useState("");
  const [progress, setProgress] = useState<{ text: string; done: number; total: number } | null>(null);
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const typed = useDeferredValue(query);
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const zip = useRef<HTMLInputElement>(null);

  function choose(input: HTMLInputElement | null, modelId: string | null = null) {
    target.current = modelId;
    input?.click();
  }
  const refresh = () => Promise.all([models.reload(), images.reload()]);

  async function upload(list: FileList | null, modelId: string | null = null) {
    const all = Array.from(list ?? []);
    [files, folder, zip].forEach((r) => { if (r.current) r.current.value = ""; });
    const isZip = (f: File) => /\.zip$/i.test(f.name);
    if (!all.some((f) => isZip(f) || isImageName(f.name))) return void (all.length && setErrors(["לא נמצאו תמונות או קובץ ZIP"]));
    const sum: Result = { assigned: 0, unassigned: 0, skipped: 0 };
    const failed: string[] = [];
    setErrors([]);
    setMessage("");
    setProgress({ text: "קורא את הקבצים", done: 0, total: all.length });

    // Files are read only when their turn comes, so a huge ZIP never fills the memory.
    const queue: { name: string; read: () => Promise<File> }[] = [];
    for (const f of all) {
      if (!isZip(f)) queue.push({ name: f.name, read: async () => f });
      else try { queue.push(...(await readZip(f))); } catch (e) { failed.push(`${f.name}: ${errorText(e)}`); }
    }
    let batch: File[] = [];
    let bytes = 0;
    async function send() {
      if (!batch.length) return;
      const fd = new FormData();
      if (modelId) fd.append("modelId", modelId);
      batch.forEach((f) => fd.append("files", f, f.name));
      try {
        const r = await api<Result>("/api/images", "POST", fd);
        sum.assigned += r.assigned;
        sum.unassigned += r.unassigned;
        sum.skipped += r.skipped;
      } catch (e) {
        failed.push(`${batch[0].name}${batch.length > 1 ? ` ועוד ${batch.length - 1}` : ""}: ${errorText(e)}`);
      }
      batch = [];
      bytes = 0;
    }
    for (const [i, item] of queue.entries()) {
      setProgress({ text: `מעלה ${item.name}`, done: i, total: queue.length });
      if (!isImageName(item.name)) { sum.skipped++; continue; }
      try {
        const file = await shrinkPhoto(await item.read());
        if (file.size > MAX_IMAGE_SIZE) { sum.skipped++; continue; }
        if (batch.length >= BATCH || bytes + file.size > BATCH_BYTES) await send();
        batch.push(file);
        bytes += file.size;
      } catch (e) {
        failed.push(`${item.name}: ${errorText(e)}`);
      }
    }
    await send();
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
  const loose = images.data.images.filter((i) => !i.model_id);
  const missing = list.filter((m) => m.active && m.inFilter && !m.images.length);
  // What waits for a decision comes first.
  const shown = [...loose, ...images.data.images.filter((i) => i.model_id)].filter((i) => {
    const m = i.model_id ? byId.get(i.model_id) : null;
    return (!show || (show === "loose") === !i.model_id) && matches(typed, i.original_name, m?.name ?? null, m?.sku ?? null);
  });

  return (
    <>
      <PageTitle title="תמונות" sub="התמונות משויכות לדגמים לפי שם הקובץ." />
      <div className="grid grid-cols-3 gap-3">
        <Stat label="תמונות" value={images.data.images.length} />
        <Stat label="בלי תמונה" value={missing.length} />
        <Stat label="ממתינות לשיוך" value={loose.length} />
      </div>
      <section className="card p-5 space-y-4" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!progress) void upload(e.dataTransfer.files); }}>
        <div>
          <h2 className="font-semibold">העלאה</h2>
          <p className="text-sm text-muted mt-1">שם הקובץ הוא קוד הדגם-צבע, למשל <bdi>272338-35.jpg</bdi>. סימון B או S בין הדגם לצבע לא מפריע. לתמונה נוספת של אותו דגם: <bdi>272338-35_2.jpg</bdi>. אפשר גם לגרור לכאן קבצים או ZIP.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" disabled={!!progress} onClick={() => choose(files.current)}><Images size={17} /> תמונות</button>
          <button className="btn" disabled={!!progress} onClick={() => choose(folder.current)}><FolderOpen size={17} /> תיקייה</button>
          <button className="btn" disabled={!!progress} onClick={() => choose(zip.current)}><FileArchive size={17} /> קובץ ZIP</button>
        </div>
        <input ref={files} hidden type="file" multiple accept="image/*" onChange={(e) => void upload(e.target.files, target.current)} />
        <input ref={folder} hidden type="file" multiple {...{ webkitdirectory: "" }} onChange={(e) => void upload(e.target.files, target.current)} />
        <input ref={zip} hidden type="file" accept=".zip" onChange={(e) => void upload(e.target.files, target.current)} />
        {progress && <div className="space-y-2" role="status"><Progress value={progress.done} total={progress.total} /><p className="text-xs text-muted">{progress.text}. אין לסגור את החלון.</p></div>}
        {message && <Notice type={errors.length ? "info" : "success"}>{message}</Notice>}
        {errors.length > 0 && <Notice>{errors.map((e) => <p key={e}>{e}</p>)}</Notice>}
      </section>

      {missing.length > 0 && (
        <details className="card overflow-hidden text-sm" open={missing.length <= 5}>
          <summary className="cursor-pointer font-medium p-4">{many(missing.length, "דגם אחד", "דגמים")} בלי תמונה</summary>
          <div className="border-t border-border divide-y divide-border max-h-96 overflow-y-auto">
            {missing.map((m) => (
              <ModelRow key={m.id} item={m}><button className="btn btn-sm shrink-0" disabled={!!progress} onClick={() => choose(files.current, m.id)}><ImagePlus size={15} /> הוספת תמונה</button></ModelRow>
            ))}
          </div>
        </details>
      )}
      <Filters>
        <SearchBox value={query} onChange={setQuery} placeholder="חיפוש שם קובץ או דגם" />
        <Choice label="סינון" all="כל התמונות" value={show} onChange={setShow} options={[{ id: "loose", label: "ממתינות לשיוך" }, { id: "linked", label: "משויכות" }]} />
      </Filters>
      {shown.length === 0 ? <Empty title="אין תמונות להצגה" /> : (
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
          {shown.map((i) => {
            const m = i.model_id ? byId.get(i.model_id) : null;
            return (
              <article key={i.id} className={`offscreen card overflow-hidden ${m ? "" : "!border-accent"}`}>
                <Photo file={i.filename} alt={i.original_name ?? ""} className="aspect-square" />
                <div className="p-2.5 space-y-2">
                  <p className="text-sm font-medium truncate">{m ? m.name : "לא שויכה לדגם"}</p>
                  <p className="text-xs text-muted truncate"><bdi>{m?.sku || i.original_name}</bdi></p>
                  <div className="flex items-center justify-between gap-1">
                    <button className={`btn btn-sm ${m ? "" : "btn-primary"}`} onClick={() => setPicking(i)}>{m ? "החלפת דגם" : "בחירת דגם"}</button>
                    <button className="w-9 h-9 grid place-items-center text-muted hover:text-danger cursor-pointer" aria-label="מחיקת התמונה" onClick={() => { if (confirm("למחוק את התמונה?")) void change(() => api(`/api/images/${i.id}`, "DELETE")); }}><Trash2 size={16} /></button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {picking && (
        <ModelPicker title="לאיזה דגם התמונה?" models={list} onClose={() => setPicking(null)}
          onPick={(id) => { setPicking(null); void change(() => api(`/api/images/${picking.id}`, "PATCH", { modelId: id })); }}>
          <div className="flex items-center gap-3">
            <Photo file={picking.filename} alt="" className="w-20 h-20 rounded-xl border border-border shrink-0" />
            <p className="text-sm text-muted min-w-0 break-words"><bdi>{picking.original_name}</bdi></p>
            {picking.model_id && <button className="btn btn-sm mr-auto shrink-0" onClick={() => { setPicking(null); void change(() => api(`/api/images/${picking.id}`, "PATCH", { modelId: null })); }}>ביטול השיוך</button>}
          </div>
        </ModelPicker>
      )}
    </>
  );
}
