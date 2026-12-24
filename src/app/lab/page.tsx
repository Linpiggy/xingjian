import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { LabPage } from "@/features/lab/lab-page";

export const metadata: Metadata = { title: "Agent 观测台 · 行间" };

export default function Page() {
  return (
    <>
      <SiteHeader />
      <LabPage tripId={null} />
    </>
  );
}
