import { useEffect, useState } from "react";
import type { HostUiResponse } from "@pi-gui/session-driver";
import { ChevronDownIcon, ChevronRightIcon } from "./icons";
import type { SessionExtensionDialogRecord, SessionExtensionUiStateRecord } from "./desktop-state";
import { cn } from "@/lib/utils";

const ANSI_ESCAPE_PATTERN = /\u001B\[[0-?]*[ -/]*[@-~]/g;
const DOCK_SEGMENT_SEPARATOR = "--------------------";
const GENERIC_ACTIVE_LABEL = "Extension UI active";

interface ExtensionDockBlock {
  readonly key: string;
  readonly lines: readonly string[];
}

export interface ExtensionDockModel {
  readonly summaryText: string;
  readonly bodyText: string;
}

export function hasExtensionDockContent(uiState?: SessionExtensionUiStateRecord): boolean {
  if (!uiState) {
    return false;
  }

  return uiState.statuses.length > 0 || uiState.widgets.length > 0;
}

export function buildExtensionDockModel(uiState?: SessionExtensionUiStateRecord): ExtensionDockModel | undefined {
  if (!hasExtensionDockContent(uiState)) {
    return undefined;
  }

  const statuses = (uiState?.statuses ?? [])
    .map((status) => ({
      key: status.key,
      text: sanitizeDockText(status.text),
    }))
    .filter((status) => status.text.trim().length > 0);
  const primaryBlocks = buildWidgetBlocks(uiState?.widgets ?? [], "aboveComposer");
  const secondaryBlocks = buildWidgetBlocks(uiState?.widgets ?? [], "belowComposer");
  const summaryText = resolveDockSummaryText(statuses, primaryBlocks, secondaryBlocks);

  return {
    summaryText,
    bodyText: buildDockBodyText(statuses, primaryBlocks, secondaryBlocks),
  };
}

export function ExtensionDock({
  dock,
  expanded,
  onToggle,
}: {
  readonly dock: ExtensionDockModel;
  readonly expanded: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <div className={cn("mb-2.5", expanded && "pb-2.5 border-b border-[#edf0f6] dark:border-[var(--line)]")} data-testid="extension-dock">
      <button
        aria-controls="extension-dock-body"
        aria-expanded={expanded}
        className="flex w-full min-h-[34px] items-center gap-2.5 rounded-xl border border-[#e4e9f2] bg-[#f8fafc] px-2.5 py-[7px] text-left text-[var(--muted-strong)] transition-colors hover:bg-[#f4f7fb] dark:border-[var(--line)] dark:bg-[var(--surface)] dark:hover:bg-[var(--surface-muted)]"
        data-testid="extension-dock-toggle"
        title={dock.summaryText}
        type="button"
        onClick={onToggle}
      >
        <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-semibold tracking-[-0.01em]" data-testid="extension-dock-summary">
          {dock.summaryText}
        </span>
        <span className="h-4 w-4 shrink-0 text-[var(--muted-soft)] [&_svg]:h-4 [&_svg]:w-4" aria-hidden="true">
          {expanded ? <ChevronDownIcon /> : <ChevronRightIcon />}
        </span>
      </button>
      {expanded ? (
        <pre className="mt-2 overflow-auto px-3 pt-2.5 pb-0 font-mono text-xs leading-normal whitespace-pre-wrap break-words text-[var(--muted-strong)] max-h-[min(220px,28vh)]" data-testid="extension-dock-body" id="extension-dock-body">
          {dock.bodyText}
        </pre>
      ) : null}
    </div>
  );
}

export function ExtensionDialog({
  dialog,
  onRespond,
}: {
  readonly dialog: SessionExtensionDialogRecord;
  readonly onRespond: (response: HostUiResponse) => void;
}) {
  const [draft, setDraft] = useState("");

  useEffect(() => {
    if (dialog.kind === "input") {
      setDraft(dialog.initialValue ?? "");
      return;
    }
    if (dialog.kind === "editor") {
      setDraft(dialog.initialValue ?? "");
      return;
    }
    setDraft("");
  }, [dialog]);

  return (
    <div className="fixed inset-0 z-30 grid place-items-center bg-[rgba(24,31,44,0.26)] p-6 backdrop-blur-[6px]">
      <div className="grid w-full min-w-0 max-w-[560px] gap-3.5 rounded-[22px] border border-[#dfe4ee] bg-white p-[22px] shadow-[0_28px_80px_rgba(22,29,41,0.16)] dark:border-[var(--line)] dark:bg-[var(--surface)]" data-testid="extension-dialog">
        <div className="text-xl font-semibold text-[var(--text-strong)]">{dialog.title}</div>
        {dialog.kind === "confirm" ? <p className="m-0 text-sm leading-[1.65] text-[var(--muted-strong)]">{dialog.message}</p> : null}

        {dialog.kind === "select" ? (
          <div className="grid gap-2">
            {dialog.options.map((option) => (
              <button
                className="rounded-xl border border-[#e1e6ef] bg-[#f9fafc] px-3 py-[11px] text-left font-[inherit] text-[var(--text-strong)] transition-colors hover:border-[#cfd7ea] hover:bg-[#f2f5fb] dark:border-[var(--line)] dark:bg-[var(--surface-muted)]"
                key={option}
                type="button"
                onClick={() => onRespond({ requestId: dialog.requestId, value: option })}
              >
                {option}
              </button>
            ))}
          </div>
        ) : null}

        {dialog.kind === "input" ? (
          <input
            autoFocus
            className="min-h-[34px] w-full rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-[7px] text-[13px] text-[var(--text)] outline-none transition-colors focus:border-[var(--accent)]"
            placeholder={dialog.placeholder ?? "Enter a value"}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        ) : null}

        {dialog.kind === "editor" ? (
          <textarea
            autoFocus
            className="min-h-[180px] rounded-[14px] border border-[#d9e0ec] bg-white px-3.5 py-3 font-[inherit] text-[var(--text-strong)] resize-y dark:border-[var(--line)] dark:bg-[var(--surface)]"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        ) : null}

        <div className="flex justify-end gap-2">
          <button
            className="button button--secondary"
            type="button"
            onClick={() => onRespond({ requestId: dialog.requestId, cancelled: true })}
          >
            Cancel
          </button>
          {dialog.kind === "confirm" ? (
            <button
              className="button button--primary"
              type="button"
              onClick={() => onRespond({ requestId: dialog.requestId, confirmed: true })}
            >
              Confirm
            </button>
          ) : null}
          {dialog.kind === "input" || dialog.kind === "editor" ? (
            <button
              className="button button--primary"
              type="button"
              onClick={() => onRespond({ requestId: dialog.requestId, value: draft })}
            >
              Submit
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function buildWidgetBlocks(
  widgets: SessionExtensionUiStateRecord["widgets"],
  placement: "aboveComposer" | "belowComposer",
): ExtensionDockBlock[] {
  return widgets
    .filter((widget) => widget.placement === placement)
    .map((widget) => ({
      key: widget.key,
      lines: widget.lines.map((line) => sanitizeDockText(line)),
    }))
    .filter((widget) => widget.lines.some((line) => line.trim().length > 0));
}

function resolveDockSummaryText(
  statuses: readonly { readonly key: string; readonly text: string }[],
  primaryBlocks: readonly ExtensionDockBlock[],
  secondaryBlocks: readonly ExtensionDockBlock[],
): string {
  for (const status of statuses) {
    if (status.text.trim().length > 0) {
      return status.text;
    }
  }

  for (const block of [...primaryBlocks, ...secondaryBlocks]) {
    const summaryLine = block.lines.find((line) => line.trim().length > 0);
    if (summaryLine) {
      return summaryLine;
    }
  }

  return GENERIC_ACTIVE_LABEL;
}

function buildDockBodyText(
  statuses: readonly { readonly key: string; readonly text: string }[],
  primaryBlocks: readonly ExtensionDockBlock[],
  secondaryBlocks: readonly ExtensionDockBlock[],
): string {
  const totalBlocks = statuses.length + primaryBlocks.length + secondaryBlocks.length;
  const needsLabels = totalBlocks > 1;
  const primaryLines = [
    ...statuses.flatMap((status, index) => renderStatusBlock(status, needsLabels, index > 0)),
    ...primaryBlocks.flatMap((block, index) => renderWidgetBlock(block, needsLabels, statuses.length + index > 0)),
  ];
  const secondaryLines = secondaryBlocks.flatMap((block, index) =>
    renderWidgetBlock(block, needsLabels, index > 0),
  );

  if (secondaryLines.length === 0) {
    return primaryLines.join("\n");
  }

  if (primaryLines.length === 0) {
    return secondaryLines.join("\n");
  }

  return [...primaryLines, "", DOCK_SEGMENT_SEPARATOR, "", ...secondaryLines].join("\n");
}

function renderStatusBlock(
  status: { readonly key: string; readonly text: string },
  needsLabel: boolean,
  addLeadingGap: boolean,
): string[] {
  const lines = [`${needsLabel ? `${status.key}: ` : ""}${status.text}`];
  return addLeadingGap ? ["", ...lines] : lines;
}

function renderWidgetBlock(block: ExtensionDockBlock, needsLabel: boolean, addLeadingGap: boolean): string[] {
  const lines = needsLabel ? [`${block.key}:`, ...block.lines] : [...block.lines];
  return addLeadingGap ? ["", ...lines] : lines;
}

function sanitizeDockText(text: string): string {
  return text.replaceAll("\r\n", "\n").replaceAll("\r", "\n").replace(ANSI_ESCAPE_PATTERN, "");
}
