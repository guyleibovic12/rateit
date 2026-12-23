// Reads a ZIP in the browser, one file at a time, so an archive of any size can
// be uploaded without the server ever holding it in memory.

export interface ZipEntry {
  name: string;
  read: () => Promise<File>;
}

const BROKEN = "קובץ ה-ZIP פגום או לא נתמך";
const view = async (b: Blob) => new DataView(await b.arrayBuffer());

function decodeName(bytes: Uint8Array<ArrayBuffer>) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1255").decode(bytes);
  }
}

export async function readZip(file: File): Promise<ZipEntry[]> {
  // The directory is found from the end-of-archive record, which sits in the last 64KB.
  const tailAt = Math.max(0, file.size - 65_557);
  const tail = await view(file.slice(tailAt));
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error(BROKEN);
  let count = tail.getUint16(end + 10, true);
  let size = tail.getUint32(end + 12, true);
  let start = tail.getUint32(end + 16, true);
  if (count === 0xffff || size === 0xffffffff || start === 0xffffffff) {
    // ZIP64: over 4GB or 65,535 files
    const locator = tailAt + end - 20;
    if (locator < 0) throw new Error(BROKEN);
    const l = await view(file.slice(locator, locator + 20));
    if (l.byteLength < 20 || l.getUint32(0, true) !== 0x07064b50) throw new Error(BROKEN);
    const at = Number(l.getBigUint64(8, true));
    const r = await view(file.slice(at, at + 56));
    if (r.byteLength < 56 || r.getUint32(0, true) !== 0x06064b50) throw new Error(BROKEN);
    count = Number(r.getBigUint64(32, true));
    size = Number(r.getBigUint64(40, true));
    start = Number(r.getBigUint64(48, true));
  }

  const dir = await view(file.slice(start, start + size));
  const entries: ZipEntry[] = [];
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > dir.byteLength || dir.getUint32(p, true) !== 0x02014b50) throw new Error(BROKEN);
    const flags = dir.getUint16(p + 8, true);
    const method = dir.getUint16(p + 10, true);
    let packed = dir.getUint32(p + 20, true);
    const unpacked = dir.getUint32(p + 24, true);
    const nameLength = dir.getUint16(p + 28, true);
    const extraLength = dir.getUint16(p + 30, true);
    let at = dir.getUint32(p + 42, true);
    const path = decodeName(new Uint8Array(dir.buffer, p + 46, nameLength).slice());
    const extraEnd = p + 46 + nameLength + extraLength;
    for (let x = p + 46 + nameLength; x + 4 <= extraEnd; x += 4 + dir.getUint16(x + 2, true)) {
      if (dir.getUint16(x, true) !== 1) continue; // ZIP64 sizes, only for fields that overflowed
      let v = x + 4;
      if (unpacked === 0xffffffff) v += 8;
      if (packed === 0xffffffff) { packed = Number(dir.getBigUint64(v, true)); v += 8; }
      if (at === 0xffffffff) at = Number(dir.getBigUint64(v, true));
      break;
    }
    p = extraEnd + dir.getUint16(p + 32, true);

    const name = path.split(/[\\/]/).pop()!;
    if (!name || path.includes("__MACOSX") || name.startsWith(".") || /^thumbs\.db$/i.test(name)) continue;
    entries.push({
      name,
      read: async () => {
        if (flags & 1 || (method !== 0 && method !== 8)) throw new Error("קובץ ה-ZIP מוצפן או דחוס בשיטה לא נתמכת");
        const head = await view(file.slice(at, at + 30));
        if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw new Error(BROKEN);
        const from = at + 30 + head.getUint16(26, true) + head.getUint16(28, true);
        const data = file.slice(from, from + packed);
        if (method === 0) return new File([data], name);
        const stream = data.stream().pipeThrough(new DecompressionStream("deflate-raw"));
        return new File([await new Response(stream).blob()], name);
      },
    });
  }
  return entries;
}
