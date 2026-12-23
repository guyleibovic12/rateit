"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import ShopScreen from "./ShopScreen";

const Shop = () => <ShopScreen fromRatings={useSearchParams().get("draft") === "1"} />;

export default function ShopPage() {
  return <Suspense fallback={<Loading />}><Shop /></Suspense>;
}
