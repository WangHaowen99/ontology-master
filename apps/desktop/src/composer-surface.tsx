import { useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import type { ComposerAttachment } from "./desktop-state";
import type {
  ComposerSlashCommand,
  ComposerSlashCommandSection,
  ComposerSlashOption,
  ComposerSlashOptionEmptyState,
} from "./composer-commands";
import { hasFilesInDataTransfer } from "./composer-attachments";
import { ExtensionDock, type ExtensionDockModel } from "./extension-session-ui";
import { FileIcon, ModelIcon, ReasoningIcon, SettingsIcon, SkillIcon, SparkIcon, StatusIcon } from "./icons";
import { QueuedComposerMessages } from "./queued-composer-messages";
import { cn } from "@/lib/utils";

interface ComposerSurfaceProps {
  readonly lastError?: string;
  readonly activeSlashCommand?: ComposerSlashCommand;
  readonly activeSlashCommandMeta?: string;
  readonly topNotice?: ReactNode;
  readonly composerDraft: string;
  readonly setComposerDraft: (draft: string) => void;
  readonly composerRef: RefObject<HTMLTextAreaElement | null>;
  readonly attachments: readonly ComposerAttachment[];
  readonly queuedMessages: readonly import("./desktop-state").QueuedComposerMessage[];
  readonly editingQueuedMessageId?: string;
  readonly slashSections: readonly ComposerSlashCommandSection[];
  readonly slashOptions: readonly ComposerSlashOption[];
  readonly selectedSlashCommand?: ComposerSlashCommand;
  readonly selectedSlashOption?: ComposerSlashOption;
  readonly showSlashMenu: boolean;
  readonly showSlashOptionMenu: boolean;
  readonly slashOptionEmptyState?: ComposerSlashOptionEmptyState;
  readonly onClearSlashCommand: () => void;
  readonly onComposerKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  readonly onComposerPaste: (event: ClipboardEvent<HTMLDivElement>) => void;
  readonly onComposerDrop: (event: DragEvent<HTMLDivElement>) => void;
  readonly onRemoveAttachment: (attachmentId: string) => void;
  readonly onEditQueuedMessage: (messageId: string) => void;
  readonly onCancelQueuedEdit: () => void;
  readonly onRemoveQueuedMessage: (messageId: string) => void;
  readonly onSteerQueuedMessage: (messageId: string) => void;
  readonly onSelectSlashCommand: (command: ComposerSlashCommand) => void;
  readonly onSelectSlashOption: (option: ComposerSlashOption) => void;
  readonly showMentionMenu: boolean;
  readonly mentionOptions: readonly string[];
  readonly selectedMentionIndex: number;
  readonly onSelectMention: (filePath: string) => void;
  readonly textareaLabel: string;
  readonly textareaTestId: string;
  readonly textareaPlaceholder: string;
  readonly textareaClassName?: string;
  readonly extensionDock?: ExtensionDockModel;
  readonly extensionDockExpanded?: boolean;
  readonly onToggleExtensionDock?: () => void;
  readonly footer: ReactNode;
}

export function ComposerSurface({
  lastError,
  activeSlashCommand,
  activeSlashCommandMeta,
  topNotice,
  composerDraft,
  setComposerDraft,
  composerRef,
  attachments,
  queuedMessages,
  editingQueuedMessageId,
  slashSections,
  slashOptions,
  selectedSlashCommand,
  selectedSlashOption,
  showSlashMenu,
  showSlashOptionMenu,
  slashOptionEmptyState,
  onClearSlashCommand,
  onComposerKeyDown,
  onComposerPaste,
  onComposerDrop,
  onRemoveAttachment,
  onEditQueuedMessage,
  onCancelQueuedEdit,
  onRemoveQueuedMessage,
  onSteerQueuedMessage,
  onSelectSlashCommand,
  onSelectSlashOption,
  showMentionMenu,
  mentionOptions,
  selectedMentionIndex,
  onSelectMention,
  textareaLabel,
  textareaTestId,
  textareaPlaceholder,
  textareaClassName,
  extensionDock,
  extensionDockExpanded = false,
  onToggleExtensionDock,
  footer,
}: ComposerSurfaceProps) {
  const [isDragActive, setIsDragActive] = useState(false);
  const dragDepthRef = useRef(0);

  const clearDragState = () => {
    dragDepthRef.current = 0;
    setIsDragActive(false);
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFilesInDataTransfer(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    dragDepthRef.current += 1;
    setIsDragActive(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!isDragActive) {
      return;
    }
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragActive(false);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFilesInDataTransfer(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    if (!isDragActive) {
      setIsDragActive(true);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    clearDragState();
    onComposerDrop(event);
  };

  return (
    <div
      className={cn(
        "relative w-full overflow-visible rounded-2xl border bg-white px-3.5 py-2.5 shadow-[0_10px_24px_rgba(24,31,48,0.04)] transition-all duration-[160ms]",
        "dark:border-[var(--line)] dark:bg-[var(--surface)]",
        isDragActive
          ? "border-[#6b7dd8] bg-[#fbfcff] shadow-[0_0_0_3px_rgba(107,125,216,0.16),0_12px_28px_rgba(42,57,115,0.12)] dark:bg-[var(--surface)]"
          : "border-[#dfe4ee]",
      )}
      data-testid={`${textareaTestId}-surface`}
      onPaste={onComposerPaste}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
    >
      {isDragActive ? (
        <div className="absolute right-3.5 top-3 z-[2] rounded-full bg-[rgba(107,125,216,0.12)] px-2.5 py-1.5 text-xs font-medium text-[#4456b7]" data-testid="composer-drop-indicator">
          拖放图片或文件以添加附件
        </div>
      ) : null}
      {activeSlashCommand ? (
        <div className="mb-2.5 flex items-center gap-2.5 border-b border-[#edf0f6] pb-2.5 dark:border-[var(--line)]">
          <span className="grid h-5 w-5 place-items-center text-[var(--muted-strong)]" aria-hidden="true">
            <SlashCommandIcon command={activeSlashCommand} />
          </span>
          <span className="grid min-w-0 gap-px">
            <span className="text-[13px] font-semibold text-[var(--text-strong)]">{activeSlashCommand.title}</span>
            {activeSlashCommandMeta ? (
              <span className="text-xs text-[var(--muted-soft)]">{activeSlashCommandMeta}</span>
            ) : null}
          </span>
          <button
            aria-label={`清除 ${activeSlashCommand.title}`}
            className="ml-auto grid h-6 w-6 place-items-center rounded-full text-[var(--muted-soft)] hover:bg-[var(--surface-muted)]"
            type="button"
            onClick={onClearSlashCommand}
          >
            ×
          </button>
        </div>
      ) : null}
      <QueuedComposerMessages
        messages={queuedMessages}
        editingQueuedMessageId={editingQueuedMessageId}
        onEditMessage={onEditQueuedMessage}
        onCancelEdit={onCancelQueuedEdit}
        onRemoveMessage={onRemoveQueuedMessage}
        onSteerMessage={onSteerQueuedMessage}
      />
      {attachments.length > 0 ? (
        <div className="flex flex-wrap gap-2 pb-2.5">
          {attachments.map((attachment) => (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#dfe4ee] bg-[#f5f7fb] py-1 pl-1 pr-2 dark:border-[var(--line)] dark:bg-[var(--surface-muted)]" key={attachment.id}>
              {attachment.kind === "image" ? (
                <img
                  alt={attachment.name}
                  className="h-8 w-8 rounded object-cover"
                  src={`data:${attachment.mimeType};base64,${attachment.data}`}
                />
              ) : (
                <span className="grid h-5 w-5 place-items-center text-[var(--muted-icon)]" aria-hidden="true">
                  <FileIcon />
                </span>
              )}
              <span className="max-w-[140px] overflow-hidden text-ellipsis whitespace-nowrap text-xs font-medium text-[var(--text-strong)]">{attachment.name}</span>
              <button
                aria-label={`移除 ${attachment.name}`}
                className="grid h-4 w-4 place-items-center rounded-full text-xs text-[var(--muted-soft)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-strong)]"
                type="button"
                onClick={() => onRemoveAttachment(attachment.id)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      ) : null}
      {extensionDock && onToggleExtensionDock ? (
        <ExtensionDock dock={extensionDock} expanded={extensionDockExpanded} onToggle={onToggleExtensionDock} />
      ) : null}
      {lastError ? (
        <div className="mb-3 rounded-lg border border-[rgba(196,86,102,0.25)] bg-[rgba(196,86,102,0.06)] px-3 py-2 text-sm text-[var(--error-ink)]" data-testid="composer-error-banner">
          {lastError}
        </div>
      ) : null}
      <div className="relative grid gap-2.5">
        {topNotice}
        {showMentionMenu ? (
          <div className="relative">
            <div className="absolute left-0 right-0 bottom-full z-20 mb-1.5 max-h-[240px] overflow-y-auto rounded-xl border border-[#dfe4ee] bg-white p-1 shadow-[0_4px_16px_rgba(22,29,41,0.1)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.3)]" data-testid="mention-menu" onWheel={(event) => event.stopPropagation()}>
              {mentionOptions.map((filePath, index) => {
                const lastSlash = filePath.lastIndexOf("/");
                const dirPart = lastSlash >= 0 ? filePath.slice(0, lastSlash + 1) : "";
                const namePart = lastSlash >= 0 ? filePath.slice(lastSlash + 1) : filePath;
                return (
                  <button
                    className={cn("flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-[#f4f7fb] dark:hover:bg-white/[0.08]", index === selectedMentionIndex && "bg-[#f4f7fb] dark:bg-white/[0.08]")}
                    key={filePath}
                    type="button"
                    onClick={() => onSelectMention(filePath)}
                  >
                    {dirPart ? <span className="text-[var(--muted-soft)]">{dirPart}</span> : null}
                    <span className="font-medium text-[var(--text-strong)]">{namePart}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
        {showSlashMenu || (showSlashOptionMenu && selectedSlashCommand) ? (
          <div className="relative">
            {showSlashMenu ? (
              <div className="absolute left-0 right-0 bottom-full z-20 mb-1.5 max-h-[360px] overflow-y-auto rounded-2xl border border-[#dfe4ee] bg-white p-1.5 shadow-[0_20px_48px_rgba(22,29,41,0.14)] dark:border-[var(--line)] dark:bg-[rgba(43,45,49,0.98)] dark:shadow-[0_20px_48px_rgba(0,0,0,0.35)]" data-testid="slash-menu" onWheel={(event) => event.stopPropagation()}>
                {slashSections.map((section) => (
                  <div className="border-t border-[#edf0f6] pt-1.5 mt-1.5 dark:border-[var(--line)] first:border-t-0 first:pt-0 first:mt-0" key={section.id}>
                    {section.title ? (
                      <div className={cn("flex items-center gap-2 px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-soft)]", section.id === "runtime" && "text-[var(--accent)]")}>
                        <span className="grid h-4 w-4 place-items-center" aria-hidden="true">
                          {section.id === "runtime" ? <SparkIcon /> : <SettingsIcon />}
                        </span>
                        <span>{section.title}</span>
                      </div>
                    ) : null}
                    {section.items.map((command) => (
                      <button
                        className={cn("flex w-full gap-2.5 rounded-xl border-none bg-none px-2.5 py-2 text-left transition-colors hover:bg-[#f4f7fb] dark:hover:bg-white/[0.06]", command.section === "runtime" ? "items-start" : "items-center", selectedSlashCommand?.id === command.id && "bg-[#f4f7fb] dark:bg-white/[0.06]")}
                        key={command.id}
                        type="button"
                        onClick={() => onSelectSlashCommand(command)}
                      >
                        <span className="grid h-5 w-5 shrink-0 place-items-center text-[var(--muted-strong)]" aria-hidden="true">
                          <SlashCommandIcon command={command} />
                        </span>
                        {command.section === "runtime" ? (
                          <span className="min-w-0 flex-1 grid gap-0.5">
                            <span className="flex items-center gap-2">
                              <span className="text-[13px] font-semibold text-[var(--text-strong)]">{command.title}</span>
                              {command.sourceLabel ? <span className="rounded-full bg-[#f1f3f8] px-2 py-0.5 text-[11px] font-semibold text-[var(--muted-soft)] dark:bg-white/[0.06]">{command.sourceLabel}</span> : null}
                              {command.compatibility?.status === "terminal-only" ? (
                                <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold bg-[#fef3c7] text-[#92400e] dark:bg-[rgba(251,191,36,0.15)] dark:text-[#fbbf24]">仅终端</span>
                              ) : null}
                            </span>
                            <span className="text-xs text-[var(--muted-soft)] line-clamp-2">{command.description}</span>
                            <span className="flex items-center gap-2">
                              <span className="text-xs text-[var(--muted-soft)] rounded bg-[#f1f3f8] px-1 py-0.5 dark:bg-white/[0.06]">{command.command}</span>
                            </span>
                          </span>
                        ) : (
                          <span className="min-w-0 flex-1 grid gap-0.5">
                            <span className="flex items-center gap-2">
                              <span className="text-[13px] font-semibold text-[var(--text-strong)]">{command.title}</span>
                              <span className="text-xs text-[var(--muted-soft)]">{command.command}</span>
                            </span>
                            <span className="text-xs text-[var(--muted-soft)] line-clamp-2">{command.description}</span>
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            ) : null}
            {showSlashOptionMenu && selectedSlashCommand ? (
              <div className="absolute left-0 right-0 bottom-full z-20 mb-1.5 max-h-[360px] overflow-y-auto rounded-2xl border border-[#dfe4ee] bg-white p-1.5 shadow-[0_20px_48px_rgba(22,29,41,0.14)] dark:border-[var(--line)] dark:bg-[rgba(43,45,49,0.98)] dark:shadow-[0_20px_48px_rgba(0,0,0,0.35)]" data-testid="slash-options-menu" onWheel={(event) => event.stopPropagation()}>
                <div className="px-3 py-2 text-[13px] font-semibold text-[var(--text-strong)] border-b border-[#edf0f6] dark:border-[var(--line)]">{selectedSlashCommand.title}</div>
                {slashOptions.length > 0
                  ? slashOptions.map((option) => (
                      <button
                        className={cn("flex w-full flex-col gap-0.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-[#f4f7fb] dark:hover:bg-white/[0.06]", selectedSlashOption?.value === option.value && "bg-[#f4f7fb] dark:bg-white/[0.06]")}
                        key={option.value}
                        type="button"
                        onClick={() => onSelectSlashOption(option)}
                      >
                        <span className="text-[13px] font-semibold text-[var(--text-strong)]">{option.label}</span>
                        <span className="text-xs text-[var(--muted-soft)]">{option.description}</span>
                      </button>
                    ))
                  : slashOptionEmptyState ? (
                      <div className="px-3 py-4 text-center">
                        <div className="text-[13px] font-semibold text-[var(--text-strong)]">{slashOptionEmptyState.title}</div>
                        <div className="text-xs text-[var(--muted-soft)]">{slashOptionEmptyState.description}</div>
                      </div>
                    ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
        <textarea
          aria-label={textareaLabel}
          className={textareaClassName}
          data-testid={textareaTestId}
          ref={composerRef}
          value={composerDraft}
          onChange={(event) => {
            setComposerDraft(event.target.value);
          }}
          onKeyDown={onComposerKeyDown}
          placeholder={textareaPlaceholder}
        />
        <div className="mt-2 w-full">{footer}</div>
      </div>
    </div>
  );
}

function SlashCommandIcon({ command }: { readonly command: ComposerSlashCommand }) {
  switch (command.kind) {
    case "runtime":
      return command.runtimeCommand?.source === "skill" ? <SkillIcon /> : <SparkIcon />;
    case "model":
      return <ModelIcon />;
    case "thinking":
      return <ReasoningIcon />;
    case "status":
      return <StatusIcon />;
    default:
      return <SparkIcon />;
  }
}
