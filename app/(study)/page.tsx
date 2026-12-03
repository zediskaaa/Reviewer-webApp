import type { Metadata } from "next";
import { OverviewBento } from "@/components/dashboard/overview-bento";

export const metadata: Metadata = {
  title: "Overview",
};

export default function OverviewPage() {
  return <OverviewBento />;
}
