import { cn } from "@/lib/utils";

export function HalloranMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#bc2823" />
      <circle cx="16" cy="16" r="10" fill="#ffffff" />
      <rect x="11" y="10.5" width="2.2" height="11" rx="1" fill="#2a1d18" />
      <rect x="18.8" y="10.5" width="2.2" height="11" rx="1" fill="#2a1d18" />
      {/* wrench crossbar */}
      <rect x="12.5" y="15.1" width="7" height="1.8" fill="#2a1d18" />
      <circle cx="13.6" cy="16" r="1.9" fill="#2a1d18" />
      <circle cx="13.6" cy="16" r="0.8" fill="#ffffff" />
    </svg>
  );
}

export function HalloranLogo({ variant = "ink" }: { variant?: "ink" | "white" }) {
  const white = variant === "white";
  return (
    <span className="inline-flex items-center gap-3">
      <HalloranMark />
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            "font-display text-[20px] font-semibold tracking-[-0.02em]",
            white ? "text-white" : "text-ink",
          )}
        >
          Halloran
        </span>
        <span
          className={cn(
            "mt-1 text-[11px] font-medium uppercase tracking-[0.04em]",
            white ? "text-white/80" : "text-warm-gray",
          )}
        >
          Appliance Repair · Stockport
        </span>
      </span>
    </span>
  );
}
