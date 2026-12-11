import type { Metadata } from "next";
import { AdventCalendar } from "@/components/today/advent-calendar";

export const metadata: Metadata = {
  title: "Advento do Codit",
  description: "Um desafio curto por dia, de 1 a 24 de dezembro, com lições do Codit.",
};

export default function AdventPage() {
  return <AdventCalendar />;
}
