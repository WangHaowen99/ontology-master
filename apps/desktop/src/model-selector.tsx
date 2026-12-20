import { useEffect, useMemo, useRef, useState } from "react";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import {
  buildModelOptions,
  MODEL_OPTIONS_EMPTY_DESCRIPTION,
  MODEL_OPTIONS_EMPTY_TITLE,
  THINKING_OPTIONS,
  type ComposerModelOption,
} from "./composer-commands";
import { cn } from "@/lib/utils";

interface ModelSelectorProps {
  readonly runtime: RuntimeSnapshot | undefined;
  readonly provider: string | undefined;
  readonly modelId: string | undefined;
  readonly thinkingLevel: string | undefined;
  readonly disabled?: boolean;
  readonly dropdownPlacement?: "above" | "below";
  readonly showEmptyModelControl?: boolean;
  readonly unselectedModelLabel?: string;
  readonly emptyModelLabel?: string;
  readonly emptyModelTitle?: string;
  readonly emptyModelDescription?: string;
  readonly onSetModel: (provider: string, modelId: string) => void;
  readonly onSetThinking: (level: string) => void;
}

type OpenDropdown = "none" | "model" | "thinking";

export function ModelSelector({
  runtime,
  provider,
  modelId,
  thinkingLevel,
  disabled,
  dropdownPlacement = "above",
  showEmptyModelControl = false,
  unselectedModelLabel = "Choose model",
  emptyModelLabel = "Choose model",
  emptyModelTitle = MODEL_OPTIONS_EMPTY_TITLE,
  emptyModelDescription = MODEL_OPTIONS_EMPTY_DESCRIPTION,
  onSetModel,
  onSetThinking,
}: ModelSelectorProps) {
  const [open, setOpen] = useState<OpenDropdown>("none");
  const containerRef = useRef<HTMLDivElement | null>(null);

  const groupedModels = useMemo(() => groupByProvider(buildModelOptions(runtime)), [runtime]);
  const hasModelControl = Boolean(provider && modelId) || groupedModels.length > 0;
  const shouldRenderModelControl = hasModelControl || showEmptyModelControl;
  const modelBadgeLabel = provider && modelId ? `${provider}:${modelId}` : groupedModels.length > 0 ? unselectedModelLabel : emptyModelLabel;

  useEffect(() => {
    if (open === "none") return undefined;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen("none");
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen("none");
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  if (!shouldRenderModelControl && !thinkingLevel) {
    return null;
  }

  const dropdownClass = cn(
    "absolute left-0 z-10 min-w-[280px] max-h-[320px] overflow-y-auto rounded-xl border border-[#d7dce8] bg-white p-1 shadow-[0_16px_40px_rgba(20,27,45,0.18)] dark:border-[var(--line)] dark:bg-[var(--surface)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.4)]",
    dropdownPlacement === "below" ? "top-full mt-1" : "bottom-full mb-1",
  );

  return (
    <span className="relative inline" ref={containerRef}>
      {shouldRenderModelControl ? (
        <span className="relative inline">
          <button
            className="cursor-pointer rounded px-1 py-px text-[var(--muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--muted-strong)] disabled:cursor-default disabled:hover:bg-transparent"
            type="button"
            disabled={disabled}
            onClick={() => setOpen(open === "model" ? "none" : "model")}
          >
            {modelBadgeLabel}
          </button>
          {open === "model" ? (
            <div className={dropdownClass} onWheel={(event) => event.stopPropagation()}>
              {groupedModels.map((group) => (
                <div key={group.provider}>
                  <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">{group.provider}</div>
                  {group.items.map((option) => {
                    const isActive = option.providerId === provider && option.modelId === modelId;
                    return (
                      <button
                        className={cn(
                          "flex w-full items-center gap-2 rounded-md border-none bg-none px-2.5 py-1.5 text-left text-[13px] text-[var(--text)] transition-colors hover:bg-[var(--surface-muted)]",
                          isActive && "font-medium text-[var(--accent)]",
                        )}
                        key={`${option.providerId}:${option.modelId}`}
                        type="button"
                        onClick={() => {
                          if (!isActive) {
                            onSetModel(option.providerId, option.modelId);
                          }
                          setOpen("none");
                        }}
                      >
                        <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">{option.label}</span>
                        {isActive ? <span className="shrink-0 text-xs text-[var(--muted)]">active</span> : null}
                      </button>
                    );
                  })}
                </div>
              ))}
              {groupedModels.length === 0 ? (
                <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">{emptyModelTitle}</div>
              ) : null}
            </div>
          ) : null}
        </span>
      ) : null}
      {thinkingLevel ? (
        <span className="relative inline">
          <button
            className="cursor-pointer rounded px-1 py-px text-[var(--muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--muted-strong)] disabled:cursor-default disabled:hover:bg-transparent"
            type="button"
            disabled={disabled}
            onClick={() => setOpen(open === "thinking" ? "none" : "thinking")}
          >
            {thinkingLevel}
          </button>
          {open === "thinking" ? (
            <div className={dropdownClass} onWheel={(event) => event.stopPropagation()}>
              <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Thinking Level</div>
              {THINKING_OPTIONS.map((option) => {
                const isActive = option.value === thinkingLevel;
                return (
                  <button
                    className={cn(
                      "flex w-full items-center gap-2 rounded-md border-none bg-none px-2.5 py-1.5 text-left text-[13px] text-[var(--text)] transition-colors hover:bg-[var(--surface-muted)]",
                      isActive && "font-medium text-[var(--accent)]",
                    )}
                    key={option.value}
                    type="button"
                    onClick={() => {
                      if (!isActive) {
                        onSetThinking(option.value);
                      }
                      setOpen("none");
                    }}
                  >
                    <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">{option.label}</span>
                    <span className="shrink-0 text-xs text-[var(--muted)]">{option.description}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}

interface ModelGroup {
  readonly provider: string;
  readonly items: readonly ComposerModelOption[];
}

function groupByProvider(options: readonly ComposerModelOption[]): readonly ModelGroup[] {
  const groups = new Map<string, ComposerModelOption[]>();
  for (const option of options) {
    const existing = groups.get(option.providerId);
    if (existing) {
      existing.push(option);
    } else {
      groups.set(option.providerId, [option]);
    }
  }
  return Array.from(groups.entries()).map(([provider, items]) => ({ provider, items }));
}
