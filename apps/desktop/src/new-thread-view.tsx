import { useEffect, useRef, type ClipboardEvent, type DragEvent, type KeyboardEvent, type RefObject } from "react";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type { ComposerAttachment, NewThreadEnvironment, WorkspaceRecord } from "./desktop-state";
import { ArrowUpIcon, PiLogoMark, PlusIcon } from "./icons";
import {
  MODEL_OPTIONS_EMPTY_TITLE,
  type ComposerSlashCommand,
  type ComposerSlashCommandSection,
  type ComposerSlashOption,
  type ComposerSlashOptionEmptyState,
} from "./composer-commands";
import { ComposerSurface } from "./composer-surface";
import { ModelOnboardingNoticeBanner } from "./model-onboarding-notice";
import type { ModelOnboardingState, ModelOnboardingSettingsSection } from "./model-onboarding";
import { ModelSelector } from "./model-selector";
import { cn } from "@/lib/utils";

interface NewThreadViewProps {
  readonly workspaces: readonly WorkspaceRecord[];
  readonly selectedWorkspaceId: string;
  readonly runtime?: RuntimeSnapshot;
  readonly environment: NewThreadEnvironment;
  readonly prompt: string;
  readonly attachments: readonly ComposerAttachment[];
  readonly lastError?: string;
  readonly provider: string | undefined;
  readonly modelId: string | undefined;
  readonly thinkingLevel: string | undefined;
  readonly modelOnboarding: ModelOnboardingState;
  readonly composerRef: RefObject<HTMLTextAreaElement | null>;
  readonly activeSlashCommand?: ComposerSlashCommand;
  readonly activeSlashCommandMeta?: string;
  readonly slashSections: readonly ComposerSlashCommandSection[];
  readonly slashOptions: readonly ComposerSlashOption[];
  readonly selectedSlashCommand?: ComposerSlashCommand;
  readonly selectedSlashOption?: ComposerSlashOption;
  readonly showSlashMenu: boolean;
  readonly showSlashOptionMenu: boolean;
  readonly slashOptionEmptyState?: ComposerSlashOptionEmptyState;
  readonly showMentionMenu: boolean;
  readonly mentionOptions: readonly string[];
  readonly selectedMentionIndex: number;
  readonly onChangePrompt: (prompt: string) => void;
  readonly onSelectEnvironment: (environment: NewThreadEnvironment) => void;
  readonly onSelectWorkspace: (workspaceId: string) => void;
  readonly onSetModel: (provider: string, modelId: string) => void;
  readonly onSetThinking: (level: string) => void;
  readonly onOpenModelSettings: (section: ModelOnboardingSettingsSection) => void;
  readonly onComposerKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  readonly onComposerPaste: (event: ClipboardEvent<HTMLDivElement>) => void;
  readonly onComposerDrop: (event: DragEvent<HTMLDivElement>) => void;
  readonly onClearSlashCommand: () => void;
  readonly onSelectSlashCommand: (command: ComposerSlashCommand) => void;
  readonly onSelectSlashOption: (option: ComposerSlashOption) => void;
  readonly onSelectMention: (filePath: string) => void;
  readonly onAddAttachments: (files: File[]) => void;
  readonly onRemoveAttachment: (attachmentId: string) => void;
  readonly onSubmit: () => void;
}

export function NewThreadView({
  workspaces,
  selectedWorkspaceId,
  runtime,
  environment,
  prompt,
  attachments,
  lastError,
  provider,
  modelId,
  thinkingLevel,
  modelOnboarding,
  composerRef,
  activeSlashCommand,
  activeSlashCommandMeta,
  slashSections,
  slashOptions,
  selectedSlashCommand,
  selectedSlashOption,
  showSlashMenu,
  showSlashOptionMenu,
  slashOptionEmptyState,
  showMentionMenu,
  mentionOptions,
  selectedMentionIndex,
  onChangePrompt,
  onSelectEnvironment,
  onSelectWorkspace,
  onSetModel,
  onSetThinking,
  onOpenModelSettings,
  onComposerKeyDown,
  onComposerPaste,
  onComposerDrop,
  onClearSlashCommand,
  onSelectSlashCommand,
  onSelectSlashOption,
  onSelectMention,
  onAddAttachments,
  onRemoveAttachment,
  onSubmit,
}: NewThreadViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const workspace = workspaces.find((entry) => entry.id === selectedWorkspaceId);

  useEffect(() => {
    composerRef.current?.focus();
  }, [composerRef]);

  useEffect(() => {
    const composer = composerRef.current;
    if (!composer) {
      return;
    }

    composer.style.height = "0px";
    composer.style.height = `${Math.min(composer.scrollHeight, 260)}px`;
  }, [composerRef, prompt]);

  if (!workspace) {
    return (
      <section className="flex flex-col items-center justify-center px-7 py-10 text-center">
        <div className="mx-auto grid w-full max-w-[520px] gap-2">
          <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted-soft)]">新建会话</div>
          <h1>打开文件夹开始</h1>
          <p>先从侧边栏选择仓库，再启动本地或 worktree 会话。</p>
        </div>
      </section>
    );
  }

  return (
    <section className="min-h-0 flex-1">
      <div className="grid min-h-[calc(100vh-164px)] content-center gap-7">
        <div className="grid justify-items-center gap-2.5 text-center">
          <div className="grid h-16 w-16 place-items-center [&_svg]:block [&_svg]:h-16 [&_svg]:w-16" data-testid="new-thread-logo">
            <PiLogoMark />
          </div>
          <div className="text-[13px] font-bold uppercase tracking-[0.12em] text-[var(--muted-soft)]">新建会话</div>
          <h1 className="m-0 text-[52px] font-semibold tracking-[-0.06em] text-[var(--text-strong)]">开始构建</h1>
          <label className="grid justify-items-center">
            <span className="sr-only">工作区</span>
            <select
              className="rounded-full border border-[#dfe4ee] bg-white px-3.5 py-2.5 font-[inherit] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface)]"
              value={workspace.id}
              onChange={(event) => onSelectWorkspace(event.target.value)}
            >
              {workspaces.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mx-auto w-full max-w-[820px] bg-transparent p-0">
          <div className="w-full">
            <ComposerSurface
              lastError={lastError}
              activeSlashCommand={activeSlashCommand}
              activeSlashCommandMeta={activeSlashCommandMeta}
              topNotice={(
                <ModelOnboardingNoticeBanner notice={modelOnboarding.notice} onOpenSettings={onOpenModelSettings} />
              )}
              queuedMessages={[]}
              composerDraft={prompt}
              setComposerDraft={onChangePrompt}
              composerRef={composerRef}
              attachments={attachments}
              slashSections={slashSections}
              slashOptions={slashOptions}
              selectedSlashCommand={selectedSlashCommand}
              selectedSlashOption={selectedSlashOption}
              showSlashMenu={showSlashMenu}
              showSlashOptionMenu={showSlashOptionMenu}
              slashOptionEmptyState={slashOptionEmptyState}
              onClearSlashCommand={onClearSlashCommand}
              onComposerKeyDown={onComposerKeyDown}
              onComposerPaste={onComposerPaste}
              onComposerDrop={onComposerDrop}
              onEditQueuedMessage={() => undefined}
              onCancelQueuedEdit={() => undefined}
              onRemoveQueuedMessage={() => undefined}
              onSteerQueuedMessage={() => undefined}
              onRemoveAttachment={onRemoveAttachment}
              onSelectSlashCommand={onSelectSlashCommand}
              onSelectSlashOption={onSelectSlashOption}
              showMentionMenu={showMentionMenu}
              mentionOptions={mentionOptions}
              selectedMentionIndex={selectedMentionIndex}
              onSelectMention={onSelectMention}
              textareaLabel="新建会话 prompt"
              textareaTestId="new-thread-composer"
              textareaClassName="min-h-[120px] resize-y border-none bg-transparent font-[inherit] text-lg leading-[1.6] text-[var(--text-strong)] focus:outline-none"
              textareaPlaceholder="向 pi 提问，输入 / 使用命令和技能"
              footer={(
                <NewThreadComposerFooter
                  runtime={runtime}
                  environment={environment}
                  provider={provider}
                  modelId={modelId}
                  thinkingLevel={thinkingLevel}
                  modelOnboarding={modelOnboarding}
                  hasContent={Boolean(prompt.trim() || attachments.length > 0)}
                  fileInputRef={fileInputRef}
                  onSelectEnvironment={onSelectEnvironment}
                  onSetModel={onSetModel}
                  onSetThinking={onSetThinking}
                  onAddAttachments={onAddAttachments}
                  onSubmit={onSubmit}
                />
              )}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

interface NewThreadComposerFooterProps {
  readonly runtime?: RuntimeSnapshot;
  readonly environment: NewThreadEnvironment;
  readonly provider: string | undefined;
  readonly modelId: string | undefined;
  readonly thinkingLevel: string | undefined;
  readonly modelOnboarding: ModelOnboardingState;
  readonly hasContent: boolean;
  readonly fileInputRef: RefObject<HTMLInputElement | null>;
  readonly onSelectEnvironment: (environment: NewThreadEnvironment) => void;
  readonly onSetModel: (provider: string, modelId: string) => void;
  readonly onSetThinking: (level: string) => void;
  readonly onAddAttachments: (files: File[]) => void;
  readonly onSubmit: () => void;
}

function NewThreadComposerFooter({
  runtime,
  environment,
  provider,
  modelId,
  thinkingLevel,
  modelOnboarding,
  hasContent,
  fileInputRef,
  onSelectEnvironment,
  onSetModel,
  onSetThinking,
  onAddAttachments,
  onSubmit,
}: NewThreadComposerFooterProps) {
  return (
    <>
      <div className="grid w-full gap-2.5">
        <div className="flex items-center justify-between gap-4">
          <div className="text-xs text-[var(--muted-soft)] flex flex-wrap items-center gap-2.5">
            <div className="inline-flex gap-2">
              <button
                className={cn(
                  "rounded-full border border-[#dfe4ee] bg-[#f8f9fc] px-3 py-2 text-[13px] font-semibold text-[var(--muted-strong)] dark:border-[var(--line)] dark:bg-[var(--surface-muted)]",
                  environment === "local" && "border-[#cfd7ea] bg-[#eef2ff] text-[var(--text-strong)] dark:border-[rgba(124,107,245,0.3)] dark:bg-[rgba(124,107,245,0.12)]",
                )}
                type="button"
                onClick={() => onSelectEnvironment("local")}
              >
                <span>本地</span>
              </button>
              <button
                className={cn(
                  "rounded-full border border-[#dfe4ee] bg-[#f8f9fc] px-3 py-2 text-[13px] font-semibold text-[var(--muted-strong)] dark:border-[var(--line)] dark:bg-[var(--surface-muted)]",
                  environment === "worktree" && "border-[#cfd7ea] bg-[#eef2ff] text-[var(--text-strong)] dark:border-[rgba(124,107,245,0.3)] dark:bg-[rgba(124,107,245,0.12)]",
                )}
                type="button"
                onClick={() => onSelectEnvironment("worktree")}
              >
                <span>Worktree</span>
              </button>
            </div>
            <span className="text-[var(--muted-soft)]">·</span>
            <ModelSelector
              runtime={runtime}
              provider={provider}
              modelId={modelId}
              thinkingLevel={thinkingLevel}
              dropdownPlacement="below"
              showEmptyModelControl
              unselectedModelLabel={modelOnboarding.unselectedModelLabel}
              emptyModelLabel={MODEL_OPTIONS_EMPTY_TITLE}
              emptyModelTitle={modelOnboarding.emptyModelTitle}
              emptyModelDescription={modelOnboarding.emptyModelDescription}
              onSetModel={onSetModel}
              onSetThinking={onSetThinking}
            />
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              hidden
              type="file"
              multiple
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                if (files.length > 0) {
                  onAddAttachments(files);
                }
                event.currentTarget.value = "";
              }}
            />
            <button
              aria-label="添加文件"
              className="flex h-8 w-8 items-center justify-center rounded-[10px] border border-[#dfe4ee] bg-[#f6f7fb] text-[var(--muted-soft)] transition-colors hover:bg-[#eef2ff] hover:text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface-muted)] dark:hover:bg-[var(--surface)]"
              type="button"
              onClick={() => fileInputRef.current?.click()}
            >
              <PlusIcon />
            </button>
            <button
              aria-label="开始会话"
              className="button button--primary button--cta-icon"
              type="button"
              disabled={!hasContent || modelOnboarding.requiresModelSelection}
              onClick={onSubmit}
            >
              <ArrowUpIcon />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
