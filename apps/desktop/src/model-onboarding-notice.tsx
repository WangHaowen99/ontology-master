import type { ModelOnboardingNotice } from "./model-onboarding";

interface ModelOnboardingNoticeBannerProps {
  readonly notice: ModelOnboardingNotice | undefined;
  readonly onOpenSettings: (section: ModelOnboardingNotice["actionSection"]) => void;
}

export function ModelOnboardingNoticeBanner({
  notice,
  onOpenSettings,
}: ModelOnboardingNoticeBannerProps) {
  if (!notice) {
    return null;
  }

  return (
    <div className="flex min-h-6 items-center justify-between gap-3 border-b border-[color-mix(in_srgb,var(--line)_82%,transparent_18%)] pb-0.5" data-testid="model-onboarding-notice">
      <div className="flex min-w-0 flex-wrap items-baseline gap-2">
        <span className="whitespace-nowrap text-xs font-semibold text-[var(--text-strong)]">{notice.title}</span>
        <span className="text-xs leading-[1.35] text-[var(--muted)]">{notice.description}</span>
      </div>
      <button
        className="shrink-0 cursor-pointer border-none bg-transparent p-0 font-[inherit] text-xs font-semibold text-[var(--accent)] hover:underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-[color-mix(in_srgb,var(--accent)_35%,white_65%)] focus-visible:outline-offset-[3px]"
        type="button"
        onClick={() => onOpenSettings(notice.actionSection)}
      >
        {notice.actionLabel}
      </button>
    </div>
  );
}
