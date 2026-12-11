"use client";

import { ShareCardButton } from "@/components/share/share-card-button";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { buildDevCardModel, buildStreakModel, streakMilestone } from "@/modules/sharing/share-models";

export interface ProfileShareActionsProps {
  username: string;
  fullName?: string | null;
  xp: number;
  streak: number;
  skills?: ReadonlyArray<string>;
  /** Marco de sequência só é oferecido a quem é dono do perfil. */
  isOwnProfile?: boolean;
}

/** Cartão de dev e marcos de sequência (7/30/100 dias) do perfil. */
export function ProfileShareActions({ username, fullName, xp, streak, skills, isOwnProfile = false }: ProfileShareActionsProps) {
  const { t, formatNumber } = useI18n();
  const milestone = isOwnProfile ? streakMilestone(streak) : null;
  const url = typeof window === "undefined" ? undefined : window.location.href;

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <ShareCardButton
        label={t("share.devCard.button")}
        title={t("share.devCard.title")}
        fileBase={`codit-${username}`}
        text={t("share.devCard.text", { username })}
        url={url}
        buildModel={() => buildDevCardModel({ username, fullName, xp, streak, skills, formatNumber }, t)}
      />
      {milestone ? (
        <ShareCardButton
          variant="primary"
          label={t("share.streak.button", { days: milestone })}
          title={t("share.streak.dialog")}
          fileBase={`codit-sequencia-${milestone}`}
          text={t("share.streak.text", { days: streak })}
          buildModel={() => buildStreakModel({ username, streak, milestone }, t)}
        />
      ) : null}
    </div>
  );
}
