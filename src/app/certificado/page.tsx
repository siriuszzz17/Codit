import type { Metadata } from "next";
import { Suspense } from "react";
import { CertificateVerifier } from "@/components/learning/certificate-verifier";
import { SkeletonList } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Certificado",
  description:
    "Verifique a autenticidade de um certificado de trilha emitido pelo Codit.",
};

export default function CertificadoPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
          <SkeletonList count={2} label="Carregando certificado..." />
        </main>
      }
    >
      <CertificateVerifier />
    </Suspense>
  );
}
