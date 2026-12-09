import type { Metadata } from "next";
import { Suspense } from "react";
import { LocalToolsView } from "@/components/workspace/local-tools-view";

export const metadata: Metadata = {
  title: "Ferramentas locais",
  robots: { index: false },
};

export default function LocalToolsPage() {
  return (
    <Suspense fallback={null}>
      <LocalToolsView />
    </Suspense>
  );
}
