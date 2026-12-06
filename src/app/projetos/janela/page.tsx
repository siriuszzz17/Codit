import type { Metadata } from "next";
import { Suspense } from "react";
import { DetachedToolView } from "@/components/workspace/detached-tool-view";

export const metadata: Metadata = {
  title: "Janela do Estúdio",
  robots: { index: false },
};

export default function JanelaPage() {
  return (
    <Suspense fallback={null}>
      <DetachedToolView />
    </Suspense>
  );
}
