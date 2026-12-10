"use client";

import Image from "next/image";
import { useState } from "react";
import { getInitials } from "@/components/social/social-labels";
import { resolveAvatarSource } from "@/components/social/user-avatar";

export interface GroupAvatarMember {
  id: string;
  name: string;
  username?: string | null;
  avatarUrl?: string | null;
  avatarPath?: string | null;
}

type GroupAvatarSize = "sm" | "md" | "lg";

const BOX: Record<GroupAvatarSize, { box: string; px: number; text: string }> = {
  sm: { box: "h-9 w-9 rounded-xl", px: 36, text: "text-[11px]" },
  md: { box: "h-12 w-12 rounded-2xl", px: 48, text: "text-xs" },
  lg: { box: "h-16 w-16 rounded-2xl", px: 64, text: "text-sm" },
};

const MAX_TILES = 4;

function MemberTile({
  member,
  px,
  className = "",
}: {
  member: GroupAvatarMember;
  px: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const source = resolveAvatarSource(member.avatarUrl, member.avatarPath);
  const showImage = source.isRenderable && source.src && !failed;

  return (
    <span
      className={`flex min-h-0 min-w-0 items-center justify-center overflow-hidden bg-[var(--accent-soft)] font-bold leading-none text-[var(--accent-primary-hover)] ${className}`}
    >
      {showImage && source.src ? (
        <Image
          src={source.src}
          alt=""
          width={px}
          height={px}
          unoptimized
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`h-full w-full ${
            source.isPixel
              ? "bg-[var(--bg-elevated)] object-contain p-px"
              : "object-cover"
          }`}
          style={source.isPixel ? { imageRendering: "pixelated" } : undefined}
        />
      ) : (
        getInitials(member.name, member.username).slice(0, 1)
      )}
    </span>
  );
}

/**
 * Avatar de grupo em mosaico: até quatro membros (sem o próprio usuário),
 * com "+N" no último quadro quando o grupo é maior.
 */
export function GroupAvatar({
  name,
  members,
  size = "md",
  className = "",
}: {
  name: string;
  members: GroupAvatarMember[];
  size?: GroupAvatarSize;
  className?: string;
}) {
  const spec = BOX[size];
  const overflow = members.length > MAX_TILES ? members.length - (MAX_TILES - 1) : 0;
  const shown = members.slice(0, overflow ? MAX_TILES - 1 : MAX_TILES);
  const count = shown.length + (overflow ? 1 : 0);
  const tilePx = count <= 1 ? spec.px : Math.ceil(spec.px / 2);

  const layout =
    count <= 1
      ? "grid-cols-1"
      : count === 2
        ? "grid-cols-2"
        : "grid-cols-2 grid-rows-2";

  return (
    <span
      role="img"
      aria-label={name}
      className={`grid shrink-0 gap-px overflow-hidden border border-[var(--border-subtle)] bg-[var(--border-subtle)] ${layout} ${spec.box} ${spec.text} ${className}`.trim()}
    >
      {count === 0 ? (
        <span className="flex items-center justify-center bg-[var(--accent-soft)] font-bold text-[var(--accent-primary-hover)]">
          {getInitials(name)}
        </span>
      ) : (
        shown.map((member, index) => (
          <MemberTile
            key={member.id}
            member={member}
            px={tilePx}
            className={count === 3 && index === 0 ? "row-span-2" : ""}
          />
        ))
      )}
      {overflow ? (
        <span className="codit-num flex items-center justify-center bg-[var(--bg-elevated)] font-semibold leading-none text-[var(--text-secondary)]">
          +{overflow}
        </span>
      ) : null}
    </span>
  );
}

/** Converte os membros de uma conversa em dados do mosaico, sem o próprio usuário. */
export function groupAvatarMembers(
  members: ReadonlyArray<{
    member: { user_id: string };
    profile: {
      id: string;
      full_name: string;
      username: string;
      avatar_url: string | null;
      avatar_path?: string | null;
    };
  }>,
  selfId: string | null | undefined,
): GroupAvatarMember[] {
  return members
    .filter((entry) => entry.member.user_id !== selfId)
    .map((entry) => ({
      id: entry.profile.id,
      name: entry.profile.full_name || entry.profile.username,
      username: entry.profile.username,
      avatarUrl: entry.profile.avatar_url,
      avatarPath: entry.profile.avatar_path ?? null,
    }));
}
