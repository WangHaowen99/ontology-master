import type { ComposerAttachment, QueuedComposerMessage } from "./desktop-state";
import { FileIcon } from "./icons";
import { cn } from "@/lib/utils";

interface QueuedComposerMessagesProps {
  readonly messages: readonly QueuedComposerMessage[];
  readonly editingQueuedMessageId?: string;
  readonly onEditMessage: (messageId: string) => void;
  readonly onRemoveMessage: (messageId: string) => void;
  readonly onSteerMessage: (messageId: string) => void;
  readonly onCancelEdit: () => void;
}

export function QueuedComposerMessages({
  messages,
  editingQueuedMessageId,
  onEditMessage,
  onRemoveMessage,
  onSteerMessage,
  onCancelEdit,
}: QueuedComposerMessagesProps) {
  if (messages.length === 0 && !editingQueuedMessageId) {
    return null;
  }

  return (
    <div className="mb-2.5 grid gap-2.5" data-testid="queued-composer-messages">
      {editingQueuedMessageId ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#dfe4ee] bg-[#f7f8fc] px-3 py-2.5 dark:border-[var(--line)] dark:bg-[var(--surface-muted)]" data-testid="queued-composer-editing">
          <span className="text-sm text-[var(--text-strong)]">正在编辑队列消息</span>
          <button type="button" className="cursor-pointer border-none bg-transparent text-[var(--muted-soft)] hover:text-[var(--text-strong)]" onClick={onCancelEdit}>
            取消
          </button>
        </div>
      ) : null}
      {messages.map((message) => (
        <div
          className={cn(
            "grid gap-2.5 rounded-2xl border bg-[linear-gradient(180deg,#fbfbfd_0%,#f6f7fb_100%)] px-3.5 py-3 dark:border-[var(--line)] dark:bg-[linear-gradient(180deg,var(--surface)_0%,var(--surface-muted)_100%)]",
            message.id === editingQueuedMessageId && "border-[#8da0ef] shadow-[0_0_0_3px_rgba(107,125,216,0.12)]",
          )}
          data-testid="queued-composer-message"
          key={message.id}
        >
          <div className="flex items-center justify-between gap-3">
            {message.text ? <div className="min-w-0 flex-1 whitespace-pre-wrap text-sm leading-normal text-[var(--text-strong)]">{message.text}</div> : null}
            <div className="flex shrink-0 flex-nowrap items-center justify-end gap-2.5">
              {message.mode !== "steer" ? (
                <button type="button" className="cursor-pointer border-none bg-transparent text-[var(--muted-soft)] hover:text-[var(--text-strong)]" onClick={() => onSteerMessage(message.id)}>
                  引导
                </button>
              ) : null}
              <button type="button" className="cursor-pointer border-none bg-transparent text-[var(--muted-soft)] hover:text-[var(--text-strong)]" onClick={() => onEditMessage(message.id)}>
                编辑
              </button>
              <button aria-label={`删除队列消息 ${message.text || message.id}`} type="button" className="cursor-pointer border-none bg-transparent text-[var(--muted-soft)] hover:text-[var(--text-strong)]" onClick={() => onRemoveMessage(message.id)}>
                删除
              </button>
            </div>
          </div>
          {message.attachments.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {message.attachments.map((attachment, index) => (
                <QueuedAttachmentPreview attachment={attachment} key={`${message.id}:${attachment.name}:${index}`} />
              ))}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function QueuedAttachmentPreview({ attachment }: { readonly attachment: ComposerAttachment }) {
  return (
    <div className="inline-flex min-w-0 items-center gap-2 rounded-lg border border-[#dfe4ee] bg-[#edf1f7] py-1 pl-1 pr-2 dark:border-[var(--line)] dark:bg-[var(--surface-muted)]">
      {attachment.kind === "image" ? (
        <img
          alt={attachment.name}
          className="h-6 w-6 rounded object-cover"
          src={`data:${attachment.mimeType};base64,${attachment.data}`}
        />
      ) : (
        <span className="grid h-4 w-4 place-items-center text-[var(--muted-icon)]" aria-hidden="true">
          <FileIcon />
        </span>
      )}
      <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-xs font-medium text-[var(--text-strong)]">{attachment.name}</span>
    </div>
  );
}
