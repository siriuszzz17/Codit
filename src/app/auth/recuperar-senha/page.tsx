import type { Metadata } from "next";
import { Suspense } from "react";
import { PasswordResetRequest } from "@/components/auth/password-reset";

export const metadata: Metadata = {
  title: "Recuperar senha",
  description: "Receba por e-mail um link para criar uma nova senha no Codit.",
  robots: { index: false },
};

export default function PasswordResetRequestPage() {
  return (
    <Suspense fallback={null}>
      <PasswordResetRequest />
    </Suspense>
  );
}
