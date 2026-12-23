import { parseJsonResponse } from "./fetchJson";
import { IMAGE_MIME, MAX_IMAGE_SIZE, fileExtension } from "./imageFormats";

export interface UploadTotals {
  assigned: number;
  unassigned: number;
  skipped: number;
  failed: number;
  lastError: string;
}

interface MatchableModel {
  id: string;
  name: string;
  sku: string | null;
}

interface UploadItem {
  name: string;
  size: number;
  read: () => Promise<Blob>;
}

const CONCURRENCY = 4;
const ATTEMPTS = 3;

function normalize(s: string): string {
  return s.trim().toLowerCase().replace(/[\s_-]+/g, " ");
}

function createMatcher(models: MatchableModel[]) {
  const candidates = models.map((m) => ({
    id: m.id,
    keys: [m.sku, m.name].map((k) => normalize(k || "")).filter(Boolean),
  }));
  return (filename: string): string | null => {
    const base = normalize(filename.replace(/\.[^.]+$/, ""));
    const match =
      candidates.find((c) => c.keys.includes(base)) ??
      candidates.find((c) => c.keys.some((k) => base.includes(k)));
    return match?.id ?? null;
  };
}

function isZip(name: string): boolean {
  return fileExtension(name) === "zip";
}

function isJunk(name: string): boolean {
  return name.startsWith(".") || /^thumbs\.db$/i.test(name);
}

async function uploadImage(item: UploadItem, modelId: string | null) {
  const blob = await item.read();
  const id = crypto.randomUUID();
  const params = new URLSearchParams({ name: item.name });
  if (modelId) params.set("modelId", modelId);

  for (let attempt = 1; ; attempt++) {
    let error: string;
    let retryable = true;
    try {
      const res = await fetch(`/api/images/${id}?${params}`, { method: "PUT", body: blob });
      const { ok, data } = await parseJsonResponse(res);
      if (ok) return;
      error = (data as { error?: string }).error || "שגיאה בהעלאה";
      retryable = res.status >= 500 || res.status === 429;
    } catch {
      error = "שגיאת רשת בהעלאה";
    }
    if (!retryable || attempt === ATTEMPTS) throw new Error(error);
    await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
  }
}

/**
 * Uploads images one by one, opening ZIP files in the browser. Entries are read
 * from the ZIP on demand, so its size is limited by neither browser memory nor
 * Cloudflare's request and memory limits.
 */
export async function uploadImages(
  files: File[],
  models: MatchableModel[],
  targetModel: string | null,
  onProgress: (done: number, total: number) => void
): Promise<UploadTotals> {
  const totals: UploadTotals = { assigned: 0, unassigned: 0, skipped: 0, failed: 0, lastError: "" };
  const items: UploadItem[] = [];
  const closers: (() => Promise<unknown>)[] = [];

  function add(item: UploadItem) {
    if (isJunk(item.name)) return;
    if (!IMAGE_MIME[fileExtension(item.name)] || item.size > MAX_IMAGE_SIZE) totals.skipped++;
    else items.push(item);
  }

  for (const file of files) {
    if (!isZip(file.name)) {
      add({ name: file.name, size: file.size, read: async () => file });
      continue;
    }
    try {
      const { BlobReader, BlobWriter, ZipReader, configure } = await import("@zip.js/zip.js");
      configure({ useWebWorkers: false });
      const zip = new ZipReader(new BlobReader(file));
      closers.push(() => zip.close());
      for (const entry of await zip.getEntries()) {
        if (entry.directory) continue;
        add({
          name: entry.filename.split(/[\\/]/).pop()!,
          size: entry.uncompressedSize,
          read: () => entry.getData(new BlobWriter()),
        });
      }
    } catch {
      totals.failed++;
      totals.lastError = `לא ניתן לפתוח את ${file.name}`;
    }
  }

  const match = createMatcher(models);
  let next = 0;
  let done = 0;
  onProgress(0, items.length);

  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < items.length) {
        const item = items[next++];
        const modelId = targetModel ?? match(item.name);
        try {
          await uploadImage(item, modelId);
          if (modelId) totals.assigned++;
          else totals.unassigned++;
        } catch (err) {
          totals.failed++;
          totals.lastError = err instanceof Error ? err.message : "שגיאה בהעלאה";
        }
        onProgress(++done, items.length);
      }
    })
  );
  await Promise.all(closers.map((close) => close()));

  return totals;
}
