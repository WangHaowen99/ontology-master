import { SidebarToggleIcon } from "./icons";

interface SidebarToggleButtonProps {
  readonly collapsed: boolean;
  readonly shortcutLabel: string;
  readonly onToggle: () => void;
}

export function SidebarToggleButton({ collapsed, shortcutLabel, onToggle }: SidebarToggleButtonProps) {
  return (
    <div className="relative">
      <button
        aria-label="Toggle sidebar"
        aria-pressed={!collapsed}
        className="icon-button"
        data-testid="sidebar-toggle"
        type="button"
        onClick={onToggle}
      >
        <SidebarToggleIcon />
      </button>
      <span className="pointer-events-none absolute left-full top-1/2 z-20 ml-2 flex -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--text)] shadow-sm opacity-0 transition-opacity group-hover:opacity-100" role="tooltip">
        <span>Toggle sidebar</span>
        <kbd className="rounded border border-[var(--line)] bg-[var(--surface-muted)] px-1 py-px font-mono text-[10px]">{shortcutLabel}</kbd>
      </span>
    </div>
  );
}
