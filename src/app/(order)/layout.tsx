import type { Metadata } from "next";
import "./order.css";

// Franchise ordering lives under /order with its own root layout so its
// stylesheet never leaks into the rating screens.
export const metadata: Metadata = {
  title: "Papaya | הזמנות זכיינים",
  description: "מערכת הזמנות זכיינים לעונה הבאה",
  icons: { icon: "/order-favicon.svg" },
};

export default function OrderLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="he" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
