import { RateProvider } from "./RateContext";

export default function RateLayout({ children }: { children: React.ReactNode }) {
  return <RateProvider>{children}</RateProvider>;
}
