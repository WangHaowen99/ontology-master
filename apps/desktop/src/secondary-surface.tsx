import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SecondarySurfaceNavItem {
  readonly id: string;
  readonly label: string;
}

interface SecondarySurfaceProps {
  readonly title: string;
  readonly onBack: () => void;
  readonly navItems?: readonly SecondarySurfaceNavItem[];
  readonly activeNavId?: string;
  readonly onSelectNav?: (id: string) => void;
  readonly testId?: string;
  readonly children: ReactNode;
}

export function SecondarySurface({
  title,
  onBack,
  navItems = [],
  activeNavId,
  onSelectNav,
  testId,
  children,
}: SecondarySurfaceProps) {
  return (
    <div
      className="grid h-full grid-cols-[240px_1fr] bg-[var(--surface)]"
      data-testid={testId}
    >
      <aside className="flex flex-col gap-2 bg-[#1e1f22] px-4 py-5 text-[#d7d9df]">
        <button
          className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-[#d7d9df] transition-colors hover:bg-white/10"
          type="button"
          onClick={onBack}
        >
          <span aria-hidden="true">←</span>
          <span>返回应用</span>
        </button>
        <div className="px-2 pt-2 text-base font-semibold text-white">{title}</div>
        {navItems.length > 0 ? (
          <nav className="flex flex-col gap-0.5 px-2 pt-3" aria-label={`${title}分区`}>
            {navItems.map((item) => (
              <button
                key={item.id}
                className={cn(
                  "rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-white/10",
                  activeNavId === item.id
                    ? "bg-white/12 font-medium text-white"
                    : "text-[#d7d9df]",
                )}
                type="button"
                onClick={() => onSelectNav?.(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>
        ) : null}
      </aside>
      <main className="min-h-0 overflow-auto">{children}</main>
    </div>
  );
}
