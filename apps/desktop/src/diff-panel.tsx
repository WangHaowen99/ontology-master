import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PiDesktopApi } from "./ipc";
import { InlineDiff } from "./diff-inline";
import { RefreshIcon } from "./icons";
import { extensionToLanguage } from "./syntax-highlight";
import { loadReviewed, pruneReviewed, saveReviewed } from "./reviewed-files-store";
import { cn } from "@/lib/utils";

interface ChangedFile {
  readonly path: string;
  readonly status: "added" | "modified" | "deleted" | "untracked";
  readonly staged: boolean;
}

export interface DiffPanelFileRequest {
  readonly path: string;
  readonly nonce: number;
}

interface DiffPanelProps {
  readonly workspaceId: string;
  readonly sessionId: string;
  readonly api: PiDesktopApi;
  readonly sessionStatus: string | undefined;
  readonly fileRequest?: DiffPanelFileRequest | null;
}

const STATUS_DOT_COLORS: Record<ChangedFile["status"], string> = {
  modified: "bg-[#e8a838]",
  added: "bg-[#2ea043]",
  deleted: "bg-[#f85149]",
  untracked: "bg-[#8b949e]",
};

export function DiffPanel({
  workspaceId,
  sessionId,
  api,
  sessionStatus,
  fileRequest,
}: DiffPanelProps) {
  const [files, setFiles] = useState<readonly ChangedFile[]>([]);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [diffText, setDiffText] = useState("");
  const [loading, setLoading] = useState(false);
  const [reviewed, setReviewed] = useState<ReadonlySet<string>>(() =>
    loadReviewed(workspaceId, sessionId),
  );

  useEffect(() => {
    setReviewed(loadReviewed(workspaceId, sessionId));
  }, [workspaceId, sessionId]);

  const refresh = useCallback(() => {
    setLoading(true);
    void api.getChangedFiles(workspaceId).then((result) => {
      setFiles(result);
      setSelectedFile((current) =>
        current && !result.some((f) => f.path === current) ? null : current,
      );
      setReviewed((current) => {
        const pruned = pruneReviewed(current, result.map((f) => f.path));
        if (pruned !== current) {
          saveReviewed(workspaceId, sessionId, pruned);
        }
        return pruned;
      });
      setLoading(false);
    });
  }, [api, workspaceId, sessionId]);

  const prevStatusRef = useRef(sessionStatus);
  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = sessionStatus;
    if (prev === "running" && sessionStatus !== "running") {
      refresh();
    }
  }, [sessionStatus, refresh]);

  useEffect(() => {
    refresh();
  }, [workspaceId, sessionId]);

  useEffect(() => {
    if (!fileRequest) return;
    setSelectedFile(fileRequest.path);
  }, [fileRequest]);

  useEffect(() => {
    if (!selectedFile) {
      setDiffText("");
      return;
    }
    void api.getFileDiff(workspaceId, selectedFile).then(setDiffText);
  }, [api, workspaceId, selectedFile]);

  const fileListRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!selectedFile) return;
    const row = fileListRef.current?.querySelector<HTMLElement>(
      `[data-file-path="${CSS.escape(selectedFile)}"]`,
    );
    row?.scrollIntoView({ block: "nearest", behavior: "auto" });
  }, [selectedFile, files]);

  const handleStage = (filePath: string) => {
    void api.stageFile(workspaceId, filePath).then(refresh);
  };

  const toggleReviewed = useCallback(
    (filePath: string) => {
      setReviewed((current) => {
        const next = new Set(current);
        if (next.has(filePath)) {
          next.delete(filePath);
        } else {
          next.add(filePath);
        }
        saveReviewed(workspaceId, sessionId, next);
        return next;
      });
    },
    [workspaceId, sessionId],
  );

  const reviewedCount = useMemo(
    () => files.reduce((acc, f) => acc + (reviewed.has(f.path) ? 1 : 0), 0),
    [files, reviewed],
  );

  return (
    <aside className="col-[2] row-[2/-1] flex min-w-[320px] w-[400px] flex-col overflow-hidden border-l border-[var(--border)] bg-[var(--surface)]">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-[10px] pt-3">
        <h2 className="m-0 text-sm font-semibold text-[var(--ink-strong)]">变更</h2>
        {files.length > 0 ? (
          <span className="ml-auto mr-2 text-xs tabular-nums text-[var(--muted-strong)]" data-testid="diff-panel-counter">
            {`已审阅 ${reviewedCount} / ${files.length}`}
          </span>
        ) : null}
        <button
          className="icon-button"
          type="button"
          onClick={refresh}
          aria-label="刷新"
          disabled={loading}
        >
          <RefreshIcon />
        </button>
      </div>

      {files.length === 0 ? (
        <div className="py-10 px-4 text-center text-[13px] text-[var(--muted-soft)]">暂无变更</div>
      ) : (
        <>
          <div className="max-h-[200px] overflow-y-auto border-b border-[var(--border)]" ref={fileListRef}>
            {files.map((file) => {
              const isReviewed = reviewed.has(file.path);
              const isSelected = selectedFile === file.path;
              return (
                <div
                  className={cn(
                    "flex items-center gap-1.5 p-0",
                    isSelected && "bg-[var(--surface-muted)]",
                  )}
                  key={file.path}
                  data-file-path={file.path}
                >
                  <input
                    aria-label={`标记 ${file.path} 已审阅`}
                    className="ml-3 shrink-0 cursor-pointer"
                    data-testid={`diff-panel-reviewed-${file.path}`}
                    type="checkbox"
                    checked={isReviewed}
                    onChange={() => toggleReviewed(file.path)}
                  />
                  <button
                    className={cn(
                      "flex flex-1 items-center gap-1.5 border-none bg-none px-3 py-1.5 text-left font-mono text-[13px] text-[var(--ink)] cursor-pointer hover:bg-[var(--surface-muted)]",
                      isReviewed && "text-[var(--muted-soft)] line-through",
                    )}
                    type="button"
                    onClick={() => setSelectedFile(file.path === selectedFile ? null : file.path)}
                  >
                    <span className={cn("inline-block h-2 w-2 shrink-0 rounded-full", STATUS_DOT_COLORS[file.status])} />
                    <span>{file.path}</span>
                  </button>
                  <button
                    className="mr-2 cursor-pointer rounded border border-[var(--border)] bg-none px-2 py-0.5 text-[11px] text-[var(--muted-strong)] hover:bg-[var(--surface-muted)] disabled:cursor-default disabled:opacity-55 disabled:text-[var(--muted-soft)]"
                    type="button"
                    onClick={() => handleStage(file.path)}
                    disabled={file.staged}
                  >
                    {file.staged ? "已暂存" : "暂存"}
                  </button>
                </div>
              );
            })}
          </div>

          {selectedFile && diffText ? (
            <div className="flex-1 overflow-y-auto">
              <div className="border-b border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 font-mono text-xs font-semibold text-[var(--ink)]">{selectedFile}</div>
              <InlineDiff diff={diffText} language={extensionToLanguage(selectedFile)} />
            </div>
          ) : null}
        </>
      )}
    </aside>
  );
}
