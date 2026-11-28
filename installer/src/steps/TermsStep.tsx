interface TermsStepProps {
  accepted: boolean;
  onAcceptedChange: (accepted: boolean) => void;
  onNext: () => void;
}

const CODIT_EULA = `TERMOS DE USO E LICENÇA DE SOFTWARE — CODIT (WINDOWS)

1. Escopo da Instalação
Este instalador prepara o ambiente de estudos do Codit no Windows, podendo instalar o aplicativo principal e, mediante sua escolha na etapa seguinte, ferramentas oficiais de desenvolvimento (Python 3.11, Git e Visual Studio Code) via Windows Package Manager (winget).

2. Privacidade e LGPD
O Codit respeita a Lei Geral de Proteção de Dados (Lei nº 13.709/2018). Este instalador não coleta telemetria pessoal nem envia arquivos locais para servidores externos durante o setup. As credenciais de conta e projetos só são sincronizados quando você faz login dentro do aplicativo Codit.

3. Execução Segura de Código
Os exercícios e projetos executados dentro do Codit rodam de forma isolada no sandbox da plataforma (HTML/CSS/JS em iframe restrito e Python via WebAssembly Pyodide). As ferramentas instaladas localmente no seu Windows pertencem aos respectivos mantenedores oficiais (Python Software Foundation, Git for Windows e Microsoft).

4. Atualizações
O aplicativo Codit para Windows verifica atualizações assinadas digitalmente via GitHub Releases oficiais do projeto, solicitando confirmação antes de aplicar novas versões.

Ao marcar a caixa abaixo e avançar, você declara que leu e concorda com estes termos.`;

export function TermsStep({
  accepted,
  onAcceptedChange,
  onNext,
}: TermsStepProps) {
  return (
    <section className="flex h-full flex-col justify-between gap-3">
      <div className="flex flex-1 flex-col rounded-lg border border-[#38305A] bg-[#13101D] p-4">
        <h2 className="font-pixel-mono mb-3 text-base font-bold tracking-[0.09em] text-[#C9BCEE]">
          TERMOS DE USO
        </h2>

        <div
          tabIndex={0}
          className="codit-scroll h-[225px] overflow-y-auto rounded border border-[#2B2444] bg-[#0D0A16] p-3 font-pixel-mono text-[11.5px] leading-relaxed whitespace-pre-line text-[#CFC8E6] select-text"
        >
          {CODIT_EULA}
        </div>

        <label className="mt-3.5 flex cursor-pointer items-center gap-2.5 text-sm text-[#F4F3FA]">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(event) => onAcceptedChange(event.target.checked)}
            className="sr-only"
          />
          <span
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
              accepted
                ? "border-[#4DEEEA] bg-[#4DEEEA] text-[#14121D]"
                : "border-[#4B4173] bg-[#1C172E] text-transparent"
            }`}
          >
            <svg viewBox="0 0 12 10" className="h-3 w-3 fill-none stroke-current stroke-[2.2]">
              <path d="M1 5.5 4.2 8.5 11 1.5" />
            </svg>
          </span>
          <span>Eu li e aceito os termos de uso</span>
        </label>
      </div>

      <div className="flex items-center justify-end gap-2.5">
        <button
          type="button"
          disabled={!accepted}
          onClick={onNext}
          className="cursor-pointer rounded-md bg-[#8A38F6] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9B52FF] disabled:cursor-not-allowed disabled:bg-[#352C52] disabled:text-[#867DA6]"
        >
          Avançar
        </button>
      </div>
    </section>
  );
}
