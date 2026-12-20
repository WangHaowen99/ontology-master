import type { MouseEvent as ReactMouseEvent, Dispatch, SetStateAction } from "react";
import type { AppView, DesktopAppState, SessionRecord, WorkspaceRecord, WorktreeRecord } from "./desktop-state";
import {
  CloseIcon,
  DiffIcon,
  FolderIcon,
  MaximizeIcon,
  MinimizeIcon,
  TerminalIcon,
} from "./icons";
import { getDesktopShortcutLabel, type PiDesktopApi } from "./ipc";
import type { WorkspaceMenuState } from "./hooks/use-workspace-menu";
import { cn } from "@/lib/utils";

interface TopbarProps {
  readonly activeView: AppView;
  readonly rootWorkspace: WorkspaceRecord | undefined;
  readonly selectedWorkspace: WorkspaceRecord | undefined;
  readonly selectedSession: SessionRecord | undefined;
  readonly selectedSessionTitle: string | undefined;
  readonly selectedWorktree: WorktreeRecord | undefined;
  readonly activeWorktrees: readonly WorktreeRecord[];
  readonly workspaces: readonly WorkspaceRecord[];
  readonly wsMenu: WorkspaceMenuState;
  readonly api: PiDesktopApi;
  readonly setSnapshot: Dispatch<SetStateAction<DesktopAppState | null>>;
  readonly updateSnapshot: (
    api: PiDesktopApi,
    setSnapshot: Dispatch<SetStateAction<DesktopAppState | null>>,
    action: () => Promise<DesktopAppState>,
  ) => Promise<DesktopAppState>;
  readonly terminalAvailable: boolean;
  readonly terminalVisible: boolean;
  readonly onToggleTerminal: () => void;
  readonly showDiffPanel: boolean;
  readonly onToggleDiffPanel: () => void;
  readonly className?: string;
}

export function Topbar(props: TopbarProps) {
  const {
    activeView,
    rootWorkspace,
    selectedWorkspace,
    selectedSession,
    selectedSessionTitle,
    selectedWorktree,
    activeWorktrees,
    workspaces,
    wsMenu,
    api,
    setSnapshot,
    updateSnapshot,
    terminalAvailable,
    terminalVisible,
    onToggleTerminal,
    showDiffPanel,
    onToggleDiffPanel,
    className,
  } = props;
  const terminalShortcut = getDesktopShortcutLabel(api.platform, "J");
  const diffShortcut = getDesktopShortcutLabel(api.platform, "D");

  const handleDoubleClick = (event: ReactMouseEvent<HTMLElement>) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    if (target.closest("[data-topbar-actions], [data-window-controls]")) {
      return;
    }

    void api.toggleWindowMaximize();
  };

  return (
    <header
      className={cn("flex min-h-9 items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--surface-muted)] px-0 py-1 pl-3", className)}
      style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
      data-testid="topbar"
      onDoubleClick={handleDoubleClick}
    >
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
        <span className="text-[13px] font-medium tracking-tight text-[var(--muted-soft)]">
          {rootWorkspace ? rootWorkspace.name : "打开文件夹开始"}
        </span>
        {selectedWorkspace && activeView === "threads" ? (
          <>
            <span className="text-[var(--muted-soft)]">/</span>
            <div className="relative" style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties} ref={wsMenu.environmentMenuRef}>
              <button
                aria-expanded={wsMenu.environmentMenuOpen}
                aria-haspopup="menu"
                className="min-h-[26px] rounded border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--muted-strong)]"
                type="button"
                onClick={() => wsMenu.setEnvironmentMenuOpen((current) => !current)}
              >
                {selectedWorkspace.kind === "worktree" ? selectedWorktree?.name ?? selectedWorkspace.name : "本地"}
              </button>
              {wsMenu.environmentMenuOpen && rootWorkspace ? (
                <div className="absolute left-0 right-auto top-[calc(100%+8px)] z-10 min-w-[190px] rounded-xl border border-[#d7dce8] bg-white/[0.96] p-1.5 shadow-[0_22px_56px_rgba(20,27,45,0.18)] dark:border-[var(--line)] dark:bg-[rgba(43,45,49,0.96)] dark:shadow-[0_22px_56px_rgba(0,0,0,0.4)] grid gap-0.5">
                  <button
                    className="rounded-lg px-2.5 py-2 text-left text-[13px] text-[var(--text-strong)] hover:bg-[rgba(243,245,250,0.95)] dark:hover:bg-white/[0.06]"
                    type="button"
                    onClick={() => wsMenu.selectWorkspace(rootWorkspace.id)}
                  >
                    本地
                  </button>
                  {activeWorktrees.map((worktree) => {
                    const linkedWorkspace = workspaces.find(
                      (workspace) => workspace.id === worktree.linkedWorkspaceId,
                    );
                    const worktreeSelectable = Boolean(linkedWorkspace) && worktree.status === "ready";
                    return (
                      <button
                        className="rounded-lg px-2.5 py-2 text-left text-[13px] text-[var(--text-strong)] hover:bg-[rgba(243,245,250,0.95)] dark:hover:bg-white/[0.06]"
                        key={worktree.id}
                        type="button"
                        disabled={!worktreeSelectable}
                        onClick={() => {
                          if (worktreeSelectable && linkedWorkspace) {
                            wsMenu.selectWorkspace(linkedWorkspace.id);
                          }
                        }}
                      >
                        {worktree.name}
                        {!worktreeSelectable ? `（${worktree.status !== "ready" ? worktree.status : "不可用"}）` : ""}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </>
        ) : null}
        {selectedWorkspace && activeView === "threads" && selectedSession ? (
          <>
            <span className="text-[var(--muted-soft)]">/</span>
            <span className="overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-medium tracking-tight text-[var(--muted-strong)]">
              {selectedSessionTitle ?? selectedSession.title}
            </span>
          </>
        ) : null}
      </div>

      <div
        className="flex shrink-0 items-center gap-2"
        data-topbar-actions=""
        style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
      >
        <div className="group relative grid place-items-center">
          <button
            aria-label="切换终端"
            className={cn(
              "grid h-7 w-7 place-items-center rounded border border-transparent text-[var(--muted-soft)] transition-colors",
              "hover:border-[rgba(210,215,226,0.85)] hover:bg-white/[0.62] dark:hover:border-white/[0.08] dark:hover:bg-white/[0.06]",
              "disabled:cursor-default disabled:opacity-[0.45]",
              terminalVisible && "border-[rgba(210,215,226,0.85)] bg-white/[0.62] dark:border-white/[0.08] dark:bg-white/[0.06]",
            )}
            type="button"
            disabled={!terminalAvailable}
            onClick={onToggleTerminal}
          >
            <TerminalIcon />
          </button>
          <span className="pointer-events-none absolute left-1/2 top-[calc(100%+8px)] z-[60] flex -translate-x-1/2 translate-y-[-2px] items-center gap-2 whitespace-nowrap rounded-lg border border-[#dde3ef] bg-white/[0.98] px-2 py-1.5 text-xs font-medium text-[var(--muted-strong)] opacity-0 shadow-[0_10px_28px_rgba(20,27,45,0.12)] transition-all duration-[120ms] group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100">
            <span>切换终端</span>
            <kbd className="min-w-[28px] rounded border border-[#dce2ee] bg-[#f7f9fc] px-1 py-px text-center text-[11px] font-semibold leading-tight text-[#526078]">
              {terminalShortcut}
            </kbd>
          </span>
        </div>
        <div className="group relative grid place-items-center">
          <button
            aria-label="切换变更"
            className={cn(
              "grid h-7 w-7 place-items-center rounded border border-transparent text-[var(--muted-soft)] transition-colors",
              "hover:border-[rgba(210,215,226,0.85)] hover:bg-white/[0.62] dark:hover:border-white/[0.08] dark:hover:bg-white/[0.06]",
              showDiffPanel && "border-[rgba(210,215,226,0.85)] bg-white/[0.62] dark:border-white/[0.08] dark:bg-white/[0.06]",
            )}
            type="button"
            onClick={onToggleDiffPanel}
          >
            <DiffIcon />
          </button>
          <span className="pointer-events-none absolute left-1/2 top-[calc(100%+8px)] z-[60] flex -translate-x-1/2 translate-y-[-2px] items-center gap-2 whitespace-nowrap rounded-lg border border-[#dde3ef] bg-white/[0.98] px-2 py-1.5 text-xs font-medium text-[var(--muted-strong)] opacity-0 shadow-[0_10px_28px_rgba(20,27,45,0.12)] transition-all duration-[120ms] group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100">
            <span>切换变更</span>
            <kbd className="min-w-[28px] rounded border border-[#dce2ee] bg-[#f7f9fc] px-1 py-px text-center text-[11px] font-semibold leading-tight text-[#526078]">
              {diffShortcut}
            </kbd>
          </span>
        </div>
        <button
          aria-label="打开文件夹"
          className={cn(
            "grid h-7 w-7 place-items-center rounded border border-transparent text-[var(--muted-soft)] transition-colors",
            "hover:border-[rgba(210,215,226,0.85)] hover:bg-white/[0.62] dark:hover:border-white/[0.08] dark:hover:bg-white/[0.06]",
          )}
          type="button"
          onClick={() => {
            void updateSnapshot(api, setSnapshot, () => api.pickWorkspace());
          }}
        >
          <FolderIcon />
        </button>
      </div>
      {api.platform !== "darwin" ? (
        <div
          className="ml-0.5 flex shrink-0 self-stretch"
          data-window-controls=""
          aria-label="窗口控制"
          style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
        >
          <button
            aria-label="最小化"
            className="grid min-h-9 w-[46px] place-items-center border-0 bg-transparent text-[var(--muted-strong)] hover:bg-[rgba(17,24,39,0.08)] hover:text-[var(--text-strong)]"
            type="button"
            onClick={() => {
              void api.minimizeWindow();
            }}
          >
            <MinimizeIcon />
          </button>
          <button
            aria-label="最大化"
            className="grid min-h-9 w-[46px] place-items-center border-0 bg-transparent text-[var(--muted-strong)] hover:bg-[rgba(17,24,39,0.08)] hover:text-[var(--text-strong)]"
            type="button"
            onClick={() => {
              void api.toggleWindowMaximize();
            }}
          >
            <MaximizeIcon />
          </button>
          <button
            aria-label="关闭"
            className="grid min-h-9 w-[46px] place-items-center border-0 bg-transparent text-[var(--muted-strong)] hover:bg-[#c42b1c] hover:text-white"
            type="button"
            onClick={() => {
              void api.closeWindow();
            }}
          >
            <CloseIcon />
          </button>
        </div>
      ) : null}
    </header>
  );
}
