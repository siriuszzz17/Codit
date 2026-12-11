import type { Metadata } from "next";
import { Suspense } from "react";
import { LiveQuizPage } from "@/components/live-quiz/live-quiz-page";

export const metadata: Metadata = {
  title: "Quiz ao vivo Codit",
  description: "Jogue ou apresente um quiz ao vivo com a turma, direto no Codit.",
};

export default function QuizPage() {
  return (
    <Suspense fallback={null}>
      <LiveQuizPage />
    </Suspense>
  );
}
