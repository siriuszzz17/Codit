export type WizardStep = 1 | 2 | 3 | 4;

interface OctopyMascotStageProps {
  step: WizardStep;
  isUpdate?: boolean;
}

const STAGE_CONTENT: Record<
  WizardStep,
  { sprite: string; alt: string; speech: string }
> = {
  1: {
    sprite: "/octopy/octopy-waving.svg",
    alt: "Octopy acenando sem fones",
    speech:
      "Olá! Eu sou o Octopy. Antes de começarmos, leia e aceite os termos de uso do Codit!",
  },
  2: {
    sprite: "/octopy/octopy-glasses.svg",
    alt: "Octopy com fones e óculos",
    speech:
      "Vamos preparar seu ambiente de estudos e rede dev! Escolha o que deseja instalar abaixo. Eu já detectei o que você tem!",
  },
  3: {
    sprite: "/octopy/octopy-installing.svg",
    alt: "Octopy codando no notebook",
    speech:
      "Estou instalando as ferramentas selecionadas em segundo plano. Acompanhe o log no terminal ao lado!",
  },
  4: {
    sprite: "/octopy/octopy-celebrating.png",
    alt: "Octopy comemorando conclusão",
    speech:
      "Tudo pronto! Seu ambiente Codit está configurado e pronto para você começar a programar!",
  },
};

export function OctopyMascotStage({
  step,
  isUpdate = false,
}: OctopyMascotStageProps) {
  const current = STAGE_CONTENT[step];
  const speech =
    isUpdate && step === 3
      ? "Nova versão do Codit encontrada! Estou atualizando seu aplicativo agora, acompanhe ao lado!"
      : isUpdate && step === 4
        ? "Codit atualizado com sucesso! Clique em Concluir para abrir a nova versão!"
        : current.speech;

  return (
    <aside className="flex flex-col items-center justify-between py-2">
      <div className="speech-bubble w-full rounded-[2px] px-3.5 py-3">
        <p className="font-pixel-mono text-[12px] leading-[1.45] text-[#F1EEFB]">
          {speech}
        </p>
      </div>

      <div className="mt-4 flex flex-1 items-center justify-center">
        <img
          src={current.sprite}
          alt={current.alt}
          className="pixelated h-40 w-40 object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.55)]"
        />
      </div>
    </aside>
  );
}
