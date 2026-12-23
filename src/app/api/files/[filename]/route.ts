import { ApiError, route } from "@/lib/api-utils";
import { getSession } from "@/lib/auth";
import { readFile } from "@/lib/files";

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  bmp: "image/bmp",
};

export const GET = route(async (_req: Request, { params }: { params: Promise<{ filename: string }> }) => {
  // Raters, admins and stores all see the same photos.
  if (!(await getSession())) throw new ApiError(401, "יש להתחבר מחדש");
  const { filename } = await params;
  const data = await readFile(filename);
  if (!data) throw new ApiError(404, "קובץ לא נמצא");
  return new Response(data, {
    headers: {
      "Content-Type": MIME[filename.split(".").pop()!.toLowerCase()] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
});
