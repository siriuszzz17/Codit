import Image from "next/image";

export type OctopyVariant = "default" | "coding" | "headphones" | "happy";

const VARIANT_SRC: Record<OctopyVariant, string> = {
  default: "/icons/octopy-default.png",
  coding: "/icons/octopy-coding.png",
  headphones: "/icons/octopy-headphones.png",
  happy: "/icons/octopy-happy.png",
};

interface OctopyBadgeProps {
  size?: number;
  className?: string;
  decorative?: boolean;
  variant?: OctopyVariant;
}

export function OctopyBadge({
  size = 40,
  className = "",
  decorative = true,
  variant = "default",
}: OctopyBadgeProps) {
  return (
    <span
      className={`codit-octopy-badge relative inline-flex items-center justify-center overflow-hidden rounded-md codit-code-surface bg-[var(--bg-code)] p-1 ${className}`.trim()}
      data-octopy-variant={variant}
      style={{ width: size, height: size }}
    >
      <Image
        src={VARIANT_SRC[variant]}
        alt={decorative ? "" : "Mascote Octopy do Codit"}
        width={size}
        height={size}
        unoptimized
        loading="eager"
        aria-hidden={decorative ? true : undefined}
        className="h-full w-full object-contain"
        style={{ imageRendering: "pixelated" }}
      />
    </span>
  );
}
