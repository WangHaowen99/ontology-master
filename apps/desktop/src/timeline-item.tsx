import type { SessionTranscriptMessage } from "@pi-gui/pi-sdk-driver";
import type { TimelineActivity, TimelineToolCall, TimelineSummary, TranscriptMessage } from "./timeline-types";
import { MessageMarkdown } from "./message-markdown";
import { InlineDiff, extractDiffFromOutput } from "./diff-inline";
import { ChevronRightIcon, CopyIcon, DiffIcon, FileIcon } from "./icons";
import { extensionToLanguage } from "./syntax-highlight";
import { cn } from "@/lib/utils";

export function TimelineItem({
  item,
  expandedToolCallIds,
  onToggleToolCall,
  onViewFileInDiff,
}: {
  readonly item: TranscriptMessage;
  readonly expandedToolCallIds?: ReadonlySet<string>;
  readonly onToggleToolCall?: (callId: string) => void;
  readonly onViewFileInDiff?: (path: string) => void;
}) {
  switch (item.kind) {
    case "message":
      return <TimelineMessage item={item} />;
    case "activity":
      return <TimelineActivityItem item={item} />;
    case "tool":
      return (
        <TimelineToolCallItem
          item={item}
          expanded={expandedToolCallIds?.has(item.callId) ?? false}
          onToggle={onToggleToolCall}
          onViewFileInDiff={onViewFileInDiff}
        />
      );
    case "summary":
      return <TimelineSummaryItem item={item} />;
    default:
      return null;
  }
}

function TimelineMessage({ item }: { readonly item: SessionTranscriptMessage }) {
  if (item.role === "user") {
    return (
      <article className="flex justify-end">
        <div className="w-full max-w-[620px] rounded-2xl border border-[#dfe4ee] bg-[#f5f6fa] px-4 py-3 dark:border-[var(--line)] dark:bg-[var(--surface-muted)]">
          {item.attachments?.length ? (
            <div className="mb-2.5 flex flex-wrap gap-2.5">
              {item.attachments.map((attachment, index) =>
                attachment.kind === "image" ? (
                  <img
                    alt={attachment.name ?? `Attachment ${index + 1}`}
                    className="h-[88px] w-[88px] rounded-xl border border-[#dfe4ee] object-cover dark:border-[var(--line)]"
                    key={`${item.id}:${index}`}
                    src={`data:${attachment.mimeType};base64,${attachment.data}`}
                  />
                ) : (
                  <div
                    className="inline-flex max-w-full min-w-0 items-center gap-2.5 rounded-lg border border-[#dfe4ee] bg-[#edf1f7] px-2.5 py-1.5 dark:border-[var(--line)] dark:bg-[var(--surface-muted)]"
                    key={`${item.id}:${index}`}
                    title={attachment.fsPath}
                  >
                    <span className="grid h-4 w-4 shrink-0 place-items-center text-[var(--muted-icon)]" aria-hidden="true">
                      <FileIcon />
                    </span>
                    <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-medium text-[var(--text-strong)]">{attachment.name}</span>
                  </div>
                ),
              )}
            </div>
          ) : null}
          <MessageMarkdown text={item.text} />
        </div>
      </article>
    );
  }

  if (item.role === "branchSummary" || item.role === "compactionSummary") {
    return (
      <article className="max-w-[760px] rounded-2xl border border-[rgba(210,177,98,0.36)] bg-[linear-gradient(180deg,rgba(255,247,226,0.92)_0%,rgba(255,252,244,0.98)_100%)] px-4 py-3.5 dark:border-[rgba(210,177,98,0.36)] dark:bg-[linear-gradient(180deg,rgba(52,43,20,0.92)_0%,rgba(42,36,18,0.98)_100%)]">
        <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#8c5b0c] dark:text-[#d4a72c]">
          {item.role === "branchSummary" ? "Branch summary" : "Compaction summary"}
        </div>
        <MessageMarkdown text={item.text} />
      </article>
    );
  }

  return (
    <article className="max-w-[760px]">
      <MessageMarkdown text={item.text} />
    </article>
  );
}

function TimelineActivityItem({ item }: { readonly item: TimelineActivity }) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-baseline gap-1.5 text-[13px]",
        item.tone === "error" ? "text-[var(--error-ink)]" : "text-[var(--muted-soft)]",
      )}
    >
      <span className="text-inherit">{item.label}</span>
      {item.detail ? <span className="text-[var(--muted-soft)]">{item.detail}</span> : null}
      {item.metadata ? <span className="text-[var(--muted-soft)]">{item.metadata}</span> : null}
    </div>
  );
}

function TimelineToolCallItem({
  item,
  expanded,
  onToggle,
  onViewFileInDiff,
}: {
  readonly item: TimelineToolCall;
  readonly expanded: boolean;
  readonly onToggle?: (callId: string) => void;
  readonly onViewFileInDiff?: (path: string) => void;
}) {
  const hasContent = item.input !== undefined || item.output !== undefined;
  const diffText = isWriteTool(item.toolName) ? extractDiffFromOutput(item.output) : undefined;
  const diffStats = diffText ? countDiffStats(diffText) : undefined;
  const compactLabel = buildCompactLabel(item, diffStats);
  const filePath = isWriteTool(item.toolName) ? extractFilename(item.input) || undefined : undefined;
  const diffLanguage = diffText && filePath ? extensionToLanguage(filePath) : undefined;

  const handleCopy = () => {
    const text = diffText ?? formatToolContent(item.input, item.output);
    void navigator.clipboard.writeText(text);
  };

  return (
    <article
      className={cn(
        "grid max-w-[760px] gap-0.5 p-0",
        item.status === "running" && "[&_.tl-tool-label]:text-[var(--muted-strong)]",
        item.status === "error" && "[&_.tl-tool-label]:text-[var(--error-ink)]",
      )}
    >
      <div className="flex items-center gap-1">
        <button
          className="flex flex-1 cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-left hover:bg-[var(--surface-muted)] disabled:cursor-default disabled:hover:bg-transparent"
          type="button"
          aria-expanded={expanded}
          disabled={!hasContent}
          onClick={() => onToggle?.(item.callId)}
        >
          {hasContent ? (
            <span className={cn("inline-flex h-4 w-4 shrink-0 transition-transform duration-150", expanded && "rotate-90")}>
              <ChevronRightIcon />
            </span>
          ) : null}
          <span className="tl-tool-label text-[13px] leading-normal text-[var(--muted-strong)]">{compactLabel}</span>
          {diffStats ? (
            <span className="ml-1.5 font-mono text-xs">
              <span className="text-[#2ea043]">+{diffStats.added}</span>
              {" "}
              <span className="text-[#f85149]">-{diffStats.removed}</span>
            </span>
          ) : null}
          <span className="ml-1.5 whitespace-nowrap text-xs text-[var(--muted-soft)]">{`${item.toolName} \u00b7 ${statusLabel(item.status)}`}</span>
        </button>
        {filePath && onViewFileInDiff ? (
          <button
            aria-label={`View ${filePath} in changes`}
            className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded border border-transparent text-[var(--muted-soft)] transition-colors hover:border-[rgba(210,215,226,0.85)] hover:bg-white/[0.62] hover:text-[var(--ink)] dark:hover:border-white/[0.08] dark:hover:bg-white/[0.06]"
            data-testid="timeline-tool-view-in-diff"
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onViewFileInDiff(filePath);
            }}
          >
            <DiffIcon />
          </button>
        ) : null}
      </div>
      {expanded && hasContent ? (
        <div className="mt-1.5 max-h-[400px] overflow-auto rounded-md border border-[var(--border)]">
          {diffText ? (
            <>
              <div className="flex items-center justify-between bg-[var(--surface-muted)] px-3 py-1.5">
                <span className="font-mono text-xs text-[var(--text-strong)]">
                  {extractFilename(item.input)}
                  {diffStats ? (
                    <span className="ml-1.5 font-mono text-xs">
                      {" "}<span className="text-[#2ea043]">+{diffStats.added}</span>
                      {" "}<span className="text-[#f85149]">-{diffStats.removed}</span>
                    </span>
                  ) : null}
                </span>
                <button className="grid h-7 w-7 place-items-center rounded-[9px] border border-transparent text-[var(--muted-strong)] transition-colors hover:border-[rgba(210,215,226,0.85)] hover:bg-white/[0.62] dark:hover:border-white/[0.08] dark:hover:bg-white/[0.06]" type="button" onClick={handleCopy} aria-label="Copy">
                  <CopyIcon />
                </button>
              </div>
              <InlineDiff diff={diffText} language={diffLanguage} />
            </>
          ) : (
            <>
              <div className="flex items-center justify-end px-2 py-1">
                <button className="grid h-7 w-7 place-items-center rounded-[9px] border border-transparent text-[var(--muted-strong)] transition-colors hover:border-[rgba(210,215,226,0.85)] hover:bg-white/[0.62] dark:hover:border-white/[0.08] dark:hover:bg-white/[0.06]" type="button" onClick={handleCopy} aria-label="Copy">
                  <CopyIcon />
                </button>
              </div>
              <pre className="overflow-auto whitespace-pre-wrap break-words bg-[var(--surface-muted)] px-3 py-2 font-mono text-xs leading-relaxed text-[var(--text)]">{formatToolContent(item.input, item.output)}</pre>
            </>
          )}
        </div>
      ) : null}
    </article>
  );
}

function isWriteTool(toolName: string): boolean {
  return /write|edit|patch|apply/i.test(toolName);
}

function buildCompactLabel(item: TimelineToolCall, diffStats: { added: number; removed: number } | undefined): string {
  if (isWriteTool(item.toolName)) {
    const filename = extractFilename(item.input);
    if (filename) {
      return `Edited ${shortenPath(filename)}`;
    }
  }
  return item.label;
}

function extractFilename(input: unknown): string {
  if (typeof input === "object" && input !== null) {
    const record = input as Record<string, unknown>;
    const path = record.file_path ?? record.filePath ?? record.path ?? record.filename;
    if (typeof path === "string") {
      return path;
    }
  }
  return "";
}

function shortenPath(filePath: string): string {
  // Show last 2-3 path segments for readability
  const parts = filePath.split("/");
  if (parts.length <= 3) {
    return filePath;
  }
  return parts.slice(-3).join("/");
}

function countDiffStats(diff: string): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const line of diff.split("\n")) {
    if (line.startsWith("+") && !line.startsWith("+++")) {
      added += 1;
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      removed += 1;
    }
  }
  return { added, removed };
}

function TimelineSummaryItem({ item }: { readonly item: TimelineSummary }) {
  if (item.presentation === "divider") {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--line)] py-3 text-[13px]">
        <span className="font-medium text-[var(--text-strong)]">{item.label}</span>
        {item.metadata ? <span className="text-[var(--muted-soft)]">{item.metadata}</span> : null}
      </div>
    );
  }

  return (
    <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5 text-[13px] text-[var(--muted-soft)]">
      <span className="text-inherit">{item.label}</span>
      {item.metadata ? <span className="text-[var(--muted-soft)]">{item.metadata}</span> : null}
    </div>
  );
}

function statusLabel(status: "running" | "success" | "error"): string {
  if (status === "running") return "running";
  if (status === "success") return "done";
  return "failed";
}

function formatToolContent(input: unknown, output: unknown): string {
  const parts: string[] = [];
  if (input !== undefined) {
    parts.push(typeof input === "string" ? input : JSON.stringify(input, null, 2));
  }
  if (output !== undefined) {
    parts.push(typeof output === "string" ? output : JSON.stringify(output, null, 2));
  }
  return parts.join("\n\n");
}
