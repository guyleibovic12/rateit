"use client";

import { useEffect, useRef, useState } from "react";
import { uploadImages } from "@/lib/imageUpload";

interface ModelOption {
  id: string;
  name: string;
  sku: string | null;
}

interface ImageRow {
  id: string;
  model_id: string | null;
  original_name: string | null;
  filename: string;
}

export default function ImagesTab() {
  const [models, setModels] = useState<ModelOption[]>([]);
  const [unassigned, setUnassigned] = useState<ImageRow[] | null>(null);
  const [targetModel, setTargetModel] = useState<string>("");
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [msg, setMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const zipRef = useRef<HTMLInputElement>(null);

  async function load() {
    const [modelsRes, imagesRes] = await Promise.all([
      fetch("/api/models"),
      fetch("/api/images?unassigned=1"),
    ]);
    const modelsData = await modelsRes.json();
    const imagesData = await imagesRes.json();
    setModels(modelsData.models || []);
    setUnassigned(imagesData.images || []);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch on mount
    load();
  }, []);

  function isAcceptable(f: File) {
    return (
      f.type.startsWith("image/") ||
      f.name.toLowerCase().endsWith(".zip") ||
      f.type === "application/zip" ||
      f.type === "application/x-zip-compressed"
    );
  }

  async function upload(fileList: FileList) {
    const files = Array.from(fileList).filter(isAcceptable);
    if (files.length === 0) {
      setMsg("לא נמצאו קבצי תמונה או ZIP בבחירה");
      return;
    }

    const hasZip = files.some((f) => f.name.toLowerCase().endsWith(".zip"));
    setUploading(true);
    setMsg("");

    let result;
    try {
      const { models: latest } = await (await fetch("/api/models")).json();
      result = await uploadImages(files, latest || [], targetModel || null, (done, total) =>
        setProgress({ done, total })
      );
    } catch {
      setMsg("שגיאה בהעלאה");
      return;
    } finally {
      setUploading(false);
      setProgress(null);
    }
    const { assigned, unassigned: unassignedCount, skipped: skippedCount, failed, lastError } = result;

    if (fileRef.current) fileRef.current.value = "";
    if (folderRef.current) folderRef.current.value = "";
    if (zipRef.current) zipRef.current.value = "";

    const parts = [];
    if (assigned || unassignedCount) {
      parts.push(
        targetModel
          ? `הועלו ${assigned + unassignedCount} תמונות לדגם הנבחר`
          : `${assigned} הותאמו אוטומטית, ${unassignedCount} ממתינות למיפוי ידני`
      );
    }
    if (hasZip && skippedCount) parts.push(`${skippedCount} קבצים לא-תמונה בתוך ה-ZIP דולגו`);
    if (failed) parts.push(`${failed} נכשלו (${lastError})`);
    setMsg(parts.join(" · ") || "לא הועלה כלום");

    load();
  }

  async function assign(imageId: string, modelId: string) {
    await fetch(`/api/images/${imageId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: modelId || null }),
    });
    load();
  }

  async function remove(imageId: string) {
    await fetch(`/api/images/${imageId}`, { method: "DELETE" });
    load();
  }

  return (
    <div className="space-y-6 py-4">
      <section className="bg-surface border border-border rounded-2xl p-4 space-y-3">
        <h2 className="font-semibold">העלאת תמונות</h2>
        <p className="text-muted text-sm">
          ניתן לבחור דגם מסוים, או להעלות קבוצה שלמה — המערכת תנסה להתאים אוטומטית לפי שם הקובץ / מק&quot;ט,
          ותמונות שלא תואמו יחכו למיפוי ידני למטה. גם העלאה גדולה (מאות תמונות) מתבצעת ברצף אחד.
          אפשר גם להעלות קובץ <strong>ZIP</strong> אחד (אפילו עם כמה תיקיות בפנים) — הוא ייפתח אוטומטית בדפדפן,
          כך שאין מגבלת גודל ל-ZIP.
        </p>
        <select
          value={targetModel}
          onChange={(e) => setTargetModel(e.target.value)}
          className="w-full rounded-lg bg-surface-2 border border-border px-3 py-2 text-sm outline-none focus:border-accent"
        >
          <option value="">— התאמה אוטומטית / מיפוי ידני —</option>
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} {m.sku ? `(${m.sku})` : ""}
            </option>
          ))}
        </select>

        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted">בחירת קבצים</span>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept="image/*"
              disabled={uploading}
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) upload(e.target.files);
              }}
              className="w-full text-xs text-muted"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted">בחירת תיקייה שלמה</span>
            <input
              ref={folderRef}
              type="file"
              // @ts-expect-error -- non-standard attributes for folder selection, supported in Chrome/Edge/Safari
              webkitdirectory=""
              directory=""
              multiple
              disabled={uploading}
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) upload(e.target.files);
              }}
              className="w-full text-xs text-muted"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted">קובץ ZIP</span>
            <input
              ref={zipRef}
              type="file"
              accept=".zip,application/zip,application/x-zip-compressed"
              disabled={uploading}
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) upload(e.target.files);
              }}
              className="w-full text-xs text-muted"
            />
          </label>
        </div>

        {progress && (
          <div className="space-y-1">
            <div className="h-2 rounded-full bg-surface-2 overflow-hidden">
              <div
                className="h-full bg-accent transition-all"
                style={{ width: `${(progress.done / Math.max(progress.total, 1)) * 100}%` }}
              />
            </div>
            <p className="text-xs text-muted">
              מעלה {progress.done} / {progress.total}...
            </p>
          </div>
        )}
        {msg && <p className="text-sm text-accent-2">{msg}</p>}
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold px-1">
          תמונות ללא מיפוי ({unassigned?.length ?? 0})
        </h2>
        <div className="grid grid-cols-2 gap-3">
          {unassigned?.map((img) => (
            <div key={img.id} className="bg-surface border border-border rounded-xl overflow-hidden">
              <img
                loading="lazy"
                src={`/api/files/${img.filename}`}
                alt={img.original_name || ""}
                className="w-full aspect-square object-cover"
              />
              <div className="p-2 space-y-2">
                <p className="text-xs text-muted truncate">{img.original_name}</p>
                <select
                  defaultValue=""
                  onChange={(e) => assign(img.id, e.target.value)}
                  className="w-full rounded-md bg-surface-2 border border-border px-2 py-1.5 text-xs outline-none"
                >
                  <option value="" disabled>
                    שיוך לדגם...
                  </option>
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => remove(img.id)}
                  className="w-full text-danger text-xs py-1"
                >
                  מחק תמונה
                </button>
              </div>
            </div>
          ))}
        </div>
        {unassigned?.length === 0 && (
          <p className="text-muted text-sm text-center py-6">אין תמונות שמחכות למיפוי 🎉</p>
        )}
      </section>
    </div>
  );
}
