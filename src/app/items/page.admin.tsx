"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import ItemsScreen from "./ItemsScreen";

const Items = () => <ItemsScreen initialShow={useSearchParams().get("show") === "pairs" ? "pairs" : ""} />;

export default function ItemsPage() {
  return <Suspense fallback={<Loading />}><Items /></Suspense>;
}
