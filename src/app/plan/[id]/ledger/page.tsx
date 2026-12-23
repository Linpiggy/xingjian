import type { Metadata } from "next";
import { LedgerPage } from "@/features/ledger/ledger-page";

export const metadata: Metadata = { title: "旅行账本 · 行间" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LedgerPage id={id} />;
}
