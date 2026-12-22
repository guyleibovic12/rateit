import ItemsScreen from "./ItemsScreen";

export default async function ItemsPage({ searchParams }: PageProps<"/admin/items">) {
  const { show } = await searchParams;
  return <ItemsScreen initialShow={show === "pairs" ? "pairs" : ""} />;
}
