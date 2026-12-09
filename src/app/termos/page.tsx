import type { Metadata } from "next";
import Link from "next/link";
import { LegalContactLine, LegalSection } from "@/components/legal/legal-section";
import { LEGAL_DOCS_VERSION, readLegalContact } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Termos de Uso",
  description: "Regras de uso do Codit: conta, conduta, conteúdo publicado, código e responsabilidades.",
};

export default function TermsPage() {
  const contact = readLegalContact();
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-12">
      <header className="space-y-3 border-b border-[var(--border-subtle)] pb-6">
        <p className="text-xs text-[var(--text-secondary)]">Versão {LEGAL_DOCS_VERSION}</p>
        <h1 className="font-display text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-3xl">
          Termos de Uso
        </h1>
        <p className="max-w-[65ch] text-sm leading-relaxed text-[var(--text-secondary)]">
          Ao criar uma conta ou usar o Codit, você concorda com estas regras. O uso dos seus
          dados está explicado na{" "}
          <Link href="/privacidade" className="font-medium text-[var(--accent-primary)] underline underline-offset-4">
            Política de Privacidade
          </Link>
          .
        </p>
      </header>

      <LegalSection id="servico" number={1} title="O que é o Codit">
        <p>
          O Codit é uma plataforma gratuita para aprender programação com lições, projetos,
          turmas e comunidade. O serviço pode mudar, ganhar ou perder recursos com o tempo.
        </p>
      </LegalSection>

      <LegalSection id="conta" number={2} title="Sua conta">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Use informações verdadeiras e mantenha sua senha em segredo.</li>
          <li>
            Menores de 12 anos precisam do consentimento de mãe, pai ou responsável legal.
          </li>
          <li>Você responde pelo que é feito com a sua conta.</li>
          <li>Você pode excluir a conta quando quiser, em Minha Conta.</li>
        </ul>
      </LegalSection>

      <LegalSection id="conduta" number={3} title="Convivência">
        <p>Não é permitido no Codit:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>assédio, discurso de ódio, ameaças ou exposição de dados de outras pessoas;</li>
          <li>conteúdo sexual, violento ou ilegal;</li>
          <li>spam, golpes ou se passar por outra pessoa;</li>
          <li>
            usar a execução de código para atacar sistemas, minerar criptomoedas ou contornar
            limites do serviço.
          </li>
        </ul>
        <p>
          Podemos remover conteúdo e suspender contas que descumpram estas regras. Denúncias
          podem ser feitas em cada perfil, projeto ou mensagem.
        </p>
      </LegalSection>

      <LegalSection id="conteudo" number={4} title="Seu código e o que você publica">
        <p>
          O código e os projetos que você cria continuam seus. Ao publicar algo na Comunidade
          ou no perfil público, você permite que o Codit exiba esse conteúdo a outras pessoas
          enquanto ele estiver publicado. Publique apenas o que você tem direito de
          compartilhar.
        </p>
      </LegalSection>

      <LegalSection id="plataforma" number={5} title="Conteúdo do Codit">
        <p>
          Lições, exercícios, o mascote Octopy e a marca Codit pertencem aos responsáveis pelo
          projeto. Você pode usá-los para estudar, mas não pode copiá-los para outro serviço.
        </p>
      </LegalSection>

      <LegalSection id="ia" number={6} title="Tutor e assistente de IA">
        <p>
          As respostas da IA podem conter erros. Confira o que for importante antes de usar
          fora do Codit. O tutor foi feito para dar pistas, não para entregar respostas de
          provas ou avaliações.
        </p>
      </LegalSection>

      <LegalSection id="certificados" number={7} title="Certificados">
        <p>
          O certificado comprova que a conta concluiu os desafios de uma trilha no Codit. Ele
          não é diploma nem certificado reconhecido pelo MEC.
        </p>
      </LegalSection>

      <LegalSection id="responsabilidade" number={8} title="Disponibilidade e responsabilidade">
        <p>
          Fazemos o possível para manter o Codit no ar e seus dados seguros, mas o serviço é
          oferecido como está, sem garantia de funcionamento contínuo. Guarde cópia dos
          projetos importantes: você pode exportá-los em Minha Conta.
        </p>
      </LegalSection>

      <LegalSection id="contato" number={9} title="Contato e mudanças">
        <LegalContactLine {...contact} />
        <p>
          Quando estes termos mudarem de forma relevante, avisamos no aplicativo. Vale a lei
          brasileira.
        </p>
      </LegalSection>
    </main>
  );
}
