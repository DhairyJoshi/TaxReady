interface TaxReadyLogoProps {
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<TaxReadyLogoProps["size"]>, { icon: string; text: string }> = {
  sm: { icon: "h-7 w-7", text: "text-base" },
  md: { icon: "h-8 w-8", text: "text-lg" },
  lg: { icon: "h-9 w-9", text: "text-xl" },
};

export function TaxReadyLogo({ size = "sm", showWordmark = true }: TaxReadyLogoProps) {
  const dims = SIZE_CLASSES[size];

  return (
    <span data-testid="taxready-logo" className="inline-flex items-center gap-2.5 select-none">
      <svg
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className={`${dims.icon} shrink-0`}
      >
        <rect width="32" height="32" rx="6" fill="var(--accent)" />
        <path
          d="M10.5 6H18L23 11V24.5C23 25.3284 22.3284 26 21.5 26H10.5C9.67157 26 9 25.3284 9 24.5V7.5C9 6.67157 9.67157 6 10.5 6Z"
          fill="var(--bg-surface)"
        />
        <path
          d="M18 6L23 11H19.2C18.5373 11 18 10.4627 18 9.8V6Z"
          fill="var(--accent-border)"
        />
        <path
          d="M12.2 11.2H15.6"
          stroke="var(--accent)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M12.2 17.8L14.8 20.4L19.8 14.8"
          stroke="var(--accent)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {showWordmark && (
        <span className={`${dims.text} font-semibold tracking-tight text-ink`}>
          Tax<span className="text-accent">Ready</span>
        </span>
      )}
    </span>
  );
}
