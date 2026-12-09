import type { Metadata } from "next";
import { PasswordResetForm } from "@/components/auth/password-reset";

export const metadata: Metadata = {
  title: "Criar nova senha",
  description: "Defina uma nova senha para a sua conta do Codit.",
  robots: { index: false },
};

export default function PasswordResetPage() {
  return <PasswordResetForm />;
}
