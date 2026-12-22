"use client";

import { useRef, useState, type PointerEvent } from "react";
import { Photo } from "./ui";

/**
 * Makes a flat photo feel solid: it leans toward the finger or mouse with moving
 * light, and a tap zooms in. It writes styles directly so that moving never re-renders.
 */
export default function DepthPhoto({ file, alt, zoom = true }: { file?: string | null; alt: string; zoom?: boolean }) {
  const stage = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [zoomed, setZoomed] = useState(false);

  function lean(e: PointerEvent<HTMLElement>) {
    const el = stage.current;
    if (!el || !file) return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) - 0.5;
    const y = Math.min(1, Math.max(0, (e.clientY - box.top) / box.height)) - 0.5;
    el.style.setProperty("--x", x.toFixed(3));
    el.style.setProperty("--y", y.toFixed(3));
    el.style.setProperty("--on", "1");
  }
  function rest() {
    for (const v of ["--x", "--y", "--on"]) stage.current?.style.setProperty(v, "0");
    start.current = null;
  }
  const events = {
    onPointerMove: lean,
    onPointerLeave: rest,
    onPointerCancel: rest,
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      start.current = { x: e.clientX, y: e.clientY };
      lean(e);
    },
  };
  const inside = (
    <div ref={stage} className={`depth-stage w-full h-full ${zoomed ? "depth-zoomed" : ""}`}>
      <Photo file={file} alt={alt} className="depth-photo w-full h-full" />
      <span className="depth-light" aria-hidden />
    </div>
  );
  if (!zoom) return <div className="depth w-full h-full" {...events}>{inside}</div>;
  return (
    <button
      type="button"
      className="depth block w-full h-full"
      aria-label={`${zoomed ? "הקטנת" : "הגדלת"} התמונה: ${alt}`}
      aria-pressed={zoomed}
      {...events}
      onClick={(e) => {
        // A drag only turns the photo; a tap zooms.
        const s = start.current;
        if (!file || (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 8 && e.detail)) return;
        setZoomed(!zoomed);
      }}
    >
      {inside}
    </button>
  );
}
