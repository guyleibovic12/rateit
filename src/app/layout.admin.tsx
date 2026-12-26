import type { Metadata } from "next";
import AdminFrame from "@/components/AdminFrame";
import RootLayout, { metadata as app } from "./layout";

export { viewport } from "./layout";
export const metadata: Metadata = {
  ...app,
  title: "ponpano | ניהול",
  description: "ניהול העונה, הקטלוג וההזמנות",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <RootLayout><AdminFrame>{children}</AdminFrame></RootLayout>;
}
