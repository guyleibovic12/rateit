import ShopScreen from "./ShopScreen";

export default async function ShopPage({ searchParams }: PageProps<"/shop">) {
  return <ShopScreen fromRatings={(await searchParams).draft === "1"} />;
}
