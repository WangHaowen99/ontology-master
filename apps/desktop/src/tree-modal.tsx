import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type {
  NavigateSessionTreeOptions,
  SessionTreeNodeKind,
  SessionTreeNodeSnapshot,
  SessionTreeSnapshot,
} from "@pi-gui/session-driver/types";
import { ChevronDownIcon, ChevronRightIcon } from "./icons";
import { cn } from "@/lib/utils";

interface TreeModalProps {
  readonly tree?: SessionTreeSnapshot;
  readonly loading: boolean;
  readonly submitting: boolean;
  readonly error?: string;
  readonly onClose: () => void;
  readonly onNavigate: (targetId: string, options?: NavigateSessionTreeOptions) => void;
}

interface GutterInfo {
  readonly position: number;
  readonly show: boolean;
}

interface TreeRow {
  readonly node: SessionTreeNodeSnapshot;
  readonly hasChildren: boolean;
  readonly expanded: boolean;
  readonly displayIndent: number;
  readonly showConnector: boolean;
  readonly isLast: boolean;
  readonly isVirtualRootChild: boolean;
  readonly gutters: readonly GutterInfo[];
  readonly isOnActivePath: boolean;
}

type TreeSummaryMode = "none" | "summary" | "custom";

const DEFAULT_HIDDEN_KINDS: ReadonlySet<SessionTreeNodeKind> = new Set([
  "label",
  "custom",
  "model_change",
  "thinking_level_change",
  "session_info",
]);

export function TreeModal({
  tree,
  loading,
  submitting,
  error,
  onClose,
  onNavigate,
}: TreeModalProps) {
  const [step, setStep] = useState<"select" | "summary">("select");
  const [search, setSearch] = useState("");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [selectedId, setSelectedId] = useState<string>("");
  const [summaryMode, setSummaryMode] = useState<TreeSummaryMode>("none");
  const [customInstructions, setCustomInstructions] = useState("");
  const [autoScrollRequest, setAutoScrollRequest] = useState(0);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const customInstructionsRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!tree) {
      return;
    }
    setStep("select");
    setSearch("");
    setExpandedIds(createInitialExpandedState(tree.roots));
    setSelectedId(tree.leafId ?? findFirstSelectableNodeId(tree.roots) ?? "");
    setSummaryMode("none");
    setCustomInstructions("");
    setAutoScrollRequest((value) => value + 1);
  }, [tree]);

  useEffect(() => {
    if (step === "select") {
      searchRef.current?.focus();
      return;
    }
    if (summaryMode === "custom") {
      customInstructionsRef.current?.focus();
      return;
    }
    dialogRef.current?.querySelector<HTMLButtonElement>("[data-tree-summary-confirm='true']")?.focus();
  }, [step, summaryMode]);

  const displayRows = useMemo(
    () => (tree ? buildVisibleRows(tree.roots, expandedIds, search, tree.leafId) : []),
    [expandedIds, search, tree],
  );
  const selectedRow = displayRows.find((row) => row.node.id === selectedId);
  const currentLeafId = tree?.leafId ?? null;
  const currentLeafSelected = selectedId !== "" && selectedId === currentLeafId;
  const searching = search.trim().length > 0;

  const cancelAutoScroll = () => {
    if (autoScrollRequest !== 0) {
      setAutoScrollRequest(0);
    }
  };

  useEffect(() => {
    if (displayRows.length === 0) {
      setSelectedId("");
      return;
    }
    if (!displayRows.some((row) => row.node.id === selectedId)) {
      setSelectedId(displayRows[0]?.node.id ?? "");
    }
  }, [displayRows, selectedId]);

  useLayoutEffect(() => {
    if (autoScrollRequest === 0 || step !== "select") {
      return;
    }
    const scrollToBottom = () => {
      const listElement = listRef.current;
      if (!listElement) {
        return;
      }
      const lastRow = listElement.lastElementChild;
      if (lastRow instanceof HTMLElement) {
        lastRow.scrollIntoView({ block: "end" });
      }
      listElement.scrollTop = Math.max(0, listElement.scrollHeight - listElement.clientHeight);
    };
    scrollToBottom();
    let attempts = 0;
    const frame = window.requestAnimationFrame(() => {
      scrollToBottom();
    });
    const interval = window.setInterval(() => {
      scrollToBottom();
      attempts += 1;
      if (attempts >= 8) {
        window.clearInterval(interval);
      }
    }, 30);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearInterval(interval);
    };
  }, [autoScrollRequest, displayRows, step]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab") {
      trapDialogFocus(event, dialogRef.current);
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      if (submitting) {
        return;
      }
      if (step === "summary") {
        setStep("select");
        return;
      }
      onClose();
      return;
    }

    if (step !== "select" || displayRows.length === 0) {
      return;
    }

    const currentIndex = Math.max(0, displayRows.findIndex((row) => row.node.id === selectedId));
    if (event.key === "ArrowDown") {
      event.preventDefault();
      cancelAutoScroll();
      setSelectedId(displayRows[Math.min(displayRows.length - 1, currentIndex + 1)]?.node.id ?? selectedId);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      cancelAutoScroll();
      setSelectedId(displayRows[Math.max(0, currentIndex - 1)]?.node.id ?? selectedId);
      return;
    }
    if (
      event.key === "ArrowLeft" &&
      !searching &&
      selectedRow?.hasChildren &&
      selectedRow.expanded
    ) {
      event.preventDefault();
      cancelAutoScroll();
      setExpandedIds((current) => ({ ...current, [selectedRow.node.id]: false }));
      return;
    }
    if (
      event.key === "ArrowRight" &&
      !searching &&
      selectedRow?.hasChildren &&
      !selectedRow.expanded
    ) {
      event.preventDefault();
      cancelAutoScroll();
      setExpandedIds((current) => ({ ...current, [selectedRow.node.id]: true }));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (!currentLeafSelected && selectedId) {
        setStep("summary");
      }
    }
  };

  const handleToggleExpanded = (nodeId: string) => {
    cancelAutoScroll();
    setExpandedIds((current) => ({ ...current, [nodeId]: !current[nodeId] }));
  };

  const handleSubmit = () => {
    if (!selectedId || submitting) {
      return;
    }
    if (summaryMode === "custom" && customInstructions.trim().length === 0) {
      return;
    }

    onNavigate(selectedId, {
      summarize: summaryMode !== "none",
      ...(summaryMode === "custom" ? { customInstructions: customInstructions.trim() } : {}),
    });
  };

  const setListElement = (node: HTMLDivElement | null) => {
    listRef.current = node;
    if (!node || autoScrollRequest === 0 || step !== "select") {
      return;
    }
    node.scrollTop = Math.max(0, node.scrollHeight - node.clientHeight);
  };

  return (
    <div
      className="fixed inset-0 z-[34] grid place-items-center bg-[rgba(24,31,44,0.3)] p-6 backdrop-blur-[10px]"
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget || step !== "select" || submitting) {
          return;
        }
        onClose();
      }}
    >
      <div
        aria-modal="true"
        className="grid w-full min-w-0 max-w-[860px] max-h-[min(760px,calc(100vh-48px))] gap-4 overflow-hidden rounded-3xl border border-[#dfe4ee] bg-white p-[22px] shadow-[0_28px_80px_rgba(22,29,41,0.18)] dark:border-[var(--line)] dark:bg-[var(--surface)] dark:shadow-[0_28px_80px_rgba(0,0,0,0.46)]"
        data-testid="tree-modal"
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--muted-soft)]">会话树</div>
            <h2 className="mt-1 text-[22px] font-semibold tracking-[-0.02em] text-[var(--text-strong)]">{step === "summary" ? "切换分支" : "浏览分支"}</h2>
          </div>
          <button
            aria-label="关闭会话树"
            className="grid h-9 w-9 place-items-center rounded-full border-none bg-[#f2f5fb] text-[22px] font-[inherit] text-[var(--muted-strong)] transition-colors hover:bg-[#e8edf6] hover:text-[var(--text-strong)] disabled:hover:bg-[#f2f5fb] dark:bg-[var(--surface-muted)] dark:text-[var(--muted-strong)] dark:hover:bg-white/[0.08]"
            disabled={submitting}
            type="button"
            onClick={() => {
              if (step === "summary") {
                setStep("select");
                return;
              }
              onClose();
            }}
          >
            ×
          </button>
        </div>

        {error ? (
          <div className="mb-[-2px] rounded-lg border border-[rgba(196,86,102,0.25)] bg-[rgba(196,86,102,0.06)] px-3 py-2 text-sm text-[var(--error-ink)]" data-testid="tree-modal-error">
            {error}
          </div>
        ) : null}

        {loading ? (
          <div className="py-7 px-4 text-center text-sm text-[var(--muted-strong)]" data-testid="tree-modal-loading">
            正在加载会话树…
          </div>
        ) : null}

        {!loading && tree && step === "select" ? (
          <>
            <div className="grid gap-2.5">
              <input
                autoFocus
                aria-label="搜索会话树"
                className="w-full rounded-[14px] border border-[#d9e0ec] bg-[#f8fafc] px-3.5 py-3 font-[inherit] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface-muted)]"
                data-testid="tree-modal-search"
                placeholder="搜索可见的会话树条目"
                ref={searchRef}
                value={search}
                onChange={(event) => {
                  cancelAutoScroll();
                  setSearch(event.target.value);
                }}
              />
              <div className="text-[13px] leading-[1.6] text-[var(--muted-strong)]">
                {searching
                  ? "搜索会展开匹配的分支。"
                  : currentLeafId
                    ? "会话树会打开到最近条目。"
                    : "选择一个节点作为分支起点。"}
              </div>
            </div>

            <div className="grid min-h-[320px] max-h-[min(420px,54vh)] gap-0.5 overflow-auto rounded-[18px] border border-[#e3e9f2] bg-[linear-gradient(180deg,#fbfcfe_0%,#f6f8fb_100%)] p-3 dark:border-[var(--line)] dark:bg-[linear-gradient(180deg,rgba(37,38,41,0.98)_0%,rgba(31,32,35,1)_100%)]" data-testid="tree-modal-list" ref={setListElement}>
              {displayRows.length === 0 ? (
                <div className="py-7 px-4 text-center text-sm text-[var(--muted-strong)]">没有匹配的节点。</div>
              ) : (
                displayRows.map((row) => {
                  const isSelected = row.node.id === selectedId;
                  const isCurrentLeaf = row.node.id === currentLeafId;
                  return (
                    <div
                      className="flex items-stretch gap-1"
                      key={row.node.id}
                    >
                      <button
                        aria-label={row.expanded ? "折叠分支" : "展开分支"}
                        className={cn(
                          "inline-flex h-auto min-h-[28px] w-[18px] shrink-0 items-center justify-center rounded-lg border-none bg-transparent text-[var(--muted-soft)] transition-colors hover:bg-[rgba(18,25,38,0.06)] hover:text-[var(--text-strong)] dark:hover:bg-white/[0.08]",
                          !row.hasChildren && "invisible",
                        )}
                        disabled={searching || !row.hasChildren}
                        tabIndex={-1}
                        type="button"
                        onClick={() => handleToggleExpanded(row.node.id)}
                      >
                        {row.hasChildren ? row.expanded ? <ChevronDownIcon /> : <ChevronRightIcon /> : null}
                      </button>
                      <button
                        className={cn(
                          "block min-w-0 flex-1 rounded-[10px] border border-transparent bg-transparent px-1.5 py-[3px] text-left font-[inherit] text-inherit transition-colors",
                          "hover:bg-[rgba(18,25,38,0.04)] hover:border-[rgba(162,177,201,0.4)] dark:hover:bg-white/[0.04] dark:hover:border-white/[0.12]",
                          "focus-visible:outline-none focus-visible:border-[rgba(20,95,255,0.4)] focus-visible:shadow-[0_0_0_3px_rgba(20,95,255,0.12)] dark:focus-visible:border-[rgba(124,157,250,0.4)] dark:focus-visible:shadow-[0_0_0_3px_rgba(124,157,250,0.16)]",
                          isSelected && "bg-[rgba(20,95,255,0.14)] border-[rgba(20,95,255,0.34)] shadow-[inset_3px_0_0_rgba(20,95,255,0.9)] dark:bg-[rgba(124,157,250,0.16)] dark:border-[rgba(124,157,250,0.32)] dark:shadow-[inset_3px_0_0_rgba(124,157,250,0.95)]",
                          isCurrentLeaf && !isSelected && "border-transparent",
                        )}
                        data-tree-selected={isSelected ? "true" : undefined}
                        data-testid={`tree-row-${row.node.id}`}
                        title={buildTreeRowLine(row, currentLeafId)}
                        type="button"
                        onClick={() => {
                          cancelAutoScroll();
                          setSelectedId(row.node.id);
                        }}
                        onDoubleClick={() => {
                          cancelAutoScroll();
                          setSelectedId(row.node.id);
                          if (row.node.id !== currentLeafId) {
                            setStep("summary");
                          }
                        }}
                      >
                        <span className={cn(
                          "block font-mono text-xs leading-[1.55] whitespace-pre-wrap break-words text-[var(--muted-strong)] dark:text-[var(--text-strong)]",
                          isSelected && "font-semibold text-[var(--text-strong)]",
                        )}>
                          {buildTreeRowLine(row, currentLeafId)}
                        </span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="text-[13px] leading-[1.6] text-[var(--muted-strong)]">
                选择用户提示会在输入框中重新打开；选择其他节点会直接跳转。
              </div>
              <div className="flex shrink-0 gap-2">
                <button className="button button--secondary" type="button" onClick={onClose}>
                  取消
                </button>
                <button
                  className="button button--primary"
                  disabled={!selectedId || currentLeafSelected}
                  type="button"
                  onClick={() => setStep("summary")}
                >
                  {currentLeafSelected ? "已在此处" : "继续"}
                </button>
              </div>
            </div>
          </>
        ) : null}

        {!loading && tree && step === "summary" ? (
          <div className="grid gap-4" data-testid="tree-summary-step">
            <div className="text-[13px] leading-[1.6] text-[var(--muted-strong)]">
              你将离开当前分支。请选择 pi 是否需要在切换前总结被放弃的路径。
            </div>
            <div className="grid gap-2.5">
              <button
                className={cn(
                  "grid gap-1 rounded-2xl border border-[#dfe5f0] bg-[#f8fafc] px-[15px] py-3.5 text-left font-[inherit] transition-colors hover:border-[#cbd5e4] hover:bg-[#f2f6fb] dark:border-[var(--line)] dark:bg-[var(--surface-muted)] dark:hover:border-white/[0.14] dark:hover:bg-white/[0.06]",
                  summaryMode === "none" && "border-[rgba(20,95,255,0.32)] bg-[rgba(20,95,255,0.08)] dark:border-[rgba(124,157,250,0.32)] dark:bg-[rgba(124,157,250,0.12)]",
                )}
                type="button"
                onClick={() => setSummaryMode("none")}
              >
                <span className="text-sm font-semibold text-[var(--text-strong)]">不总结</span>
                <span className="text-[13px] leading-[1.55] text-[var(--muted-strong)]">不生成分支总结，立即跳转。</span>
              </button>
              <button
                className={cn(
                  "grid gap-1 rounded-2xl border border-[#dfe5f0] bg-[#f8fafc] px-[15px] py-3.5 text-left font-[inherit] transition-colors hover:border-[#cbd5e4] hover:bg-[#f2f6fb] dark:border-[var(--line)] dark:bg-[var(--surface-muted)] dark:hover:border-white/[0.14] dark:hover:bg-white/[0.06]",
                  summaryMode === "summary" && "border-[rgba(20,95,255,0.32)] bg-[rgba(20,95,255,0.08)] dark:border-[rgba(124,157,250,0.32)] dark:bg-[rgba(124,157,250,0.12)]",
                )}
                type="button"
                onClick={() => setSummaryMode("summary")}
              >
                <span className="text-sm font-semibold text-[var(--text-strong)]">总结</span>
                <span className="text-[13px] leading-[1.55] text-[var(--muted-strong)]">切换前生成分支总结。</span>
              </button>
              <button
                className={cn(
                  "grid gap-1 rounded-2xl border border-[#dfe5f0] bg-[#f8fafc] px-[15px] py-3.5 text-left font-[inherit] transition-colors hover:border-[#cbd5e4] hover:bg-[#f2f6fb] dark:border-[var(--line)] dark:bg-[var(--surface-muted)] dark:hover:border-white/[0.14] dark:hover:bg-white/[0.06]",
                  summaryMode === "custom" && "border-[rgba(20,95,255,0.32)] bg-[rgba(20,95,255,0.08)] dark:border-[rgba(124,157,250,0.32)] dark:bg-[rgba(124,157,250,0.12)]",
                )}
                type="button"
                onClick={() => setSummaryMode("custom")}
              >
                <span className="text-sm font-semibold text-[var(--text-strong)]">用自定义提示总结</span>
                <span className="text-[13px] leading-[1.55] text-[var(--muted-strong)]">为总结提供额外说明。</span>
              </button>
            </div>

            {summaryMode === "custom" ? (
              <textarea
                autoFocus
                aria-label="自定义总结说明"
                className="min-h-[120px] rounded-2xl border border-[#d9e0ec] bg-white px-3.5 py-3 font-[inherit] text-[var(--text-strong)] resize-y dark:border-[var(--line)] dark:bg-[var(--surface-muted)]"
                placeholder="聚焦决策、变更文件和未解决风险。"
                ref={customInstructionsRef}
                value={customInstructions}
                onChange={(event) => setCustomInstructions(event.target.value)}
              />
            ) : null}

            <div className="flex items-center justify-between gap-3 max-[980px]:flex-col max-[980px]:items-stretch">
              <div className="text-[13px] leading-[1.6] text-[var(--muted-strong)]">
                {submitting
                  ? "正在切换分支…"
                  : summaryMode === "none"
                    ? "当前分支会保持原样。"
                    : "总结会附加到你切换过去的分支。"}
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  className="button button--secondary"
                  disabled={submitting}
                  type="button"
                  onClick={() => setStep("select")}
                >
                  返回
                </button>
                <button
                  className="button button--primary"
                  data-tree-summary-confirm="true"
                  disabled={submitting || !selectedId || (summaryMode === "custom" && customInstructions.trim().length === 0)}
                  type="button"
                  onClick={handleSubmit}
                >
                  {submitting ? "正在切换…" : "切换分支"}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function createInitialExpandedState(nodes: readonly SessionTreeNodeSnapshot[]): Record<string, boolean> {
  const expanded: Record<string, boolean> = {};
  const stack = [...nodes];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) {
      continue;
    }
    if (node.children.length > 0) {
      expanded[node.id] = true;
      stack.push(...node.children);
    }
  }
  return expanded;
}

function findFirstSelectableNodeId(nodes: readonly SessionTreeNodeSnapshot[]): string | undefined {
  const stack = [...nodes];
  while (stack.length > 0) {
    const node = stack.shift();
    if (!node) {
      continue;
    }
    return node.id;
  }
  return undefined;
}

function buildVisibleRows(
  nodes: readonly SessionTreeNodeSnapshot[],
  expandedIds: Readonly<Record<string, boolean>>,
  search: string,
  currentLeafId: string | null,
): readonly TreeRow[] {
  const tokens = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filteredTree = buildFilteredTree(nodes, currentLeafId, tokens);
  const activePathIds = collectActivePathIds(filteredTree, currentLeafId);
  return flattenTreeRows(filteredTree, currentLeafId, activePathIds, expandedIds, tokens.length > 0);
}

function buildFilteredTree(
  nodes: readonly SessionTreeNodeSnapshot[],
  currentLeafId: string | null,
  searchTokens: readonly string[],
): readonly SessionTreeNodeSnapshot[] {
  const filtered: SessionTreeNodeSnapshot[] = [];
  for (const node of nodes) {
    const nextChildren = buildFilteredTree(node.children, currentLeafId, searchTokens);
    const visible = shouldShowNodeInView(node, currentLeafId);
    const searchMatches = searchTokens.length === 0 || matchesTreeSearch(node, searchTokens);
    if (visible && (searchMatches || nextChildren.length > 0)) {
      filtered.push({
        ...node,
        children: nextChildren,
      });
      continue;
    }
    if (nextChildren.length > 0) {
      filtered.push(...nextChildren);
    }
  }
  return sortTreeForDisplay(filtered, currentLeafId);
}

function shouldShowNodeInView(
  node: SessionTreeNodeSnapshot,
  _currentLeafId: string | null,
): boolean {
  if (DEFAULT_HIDDEN_KINDS.has(node.kind)) {
    return false;
  }
  if (node.kind === "message" && node.role === "assistant" && !hasVisiblePreview(node.preview)) {
    return false;
  }
  return true;
}

function hasVisiblePreview(preview: string | undefined): boolean {
  return typeof preview === "string" && preview.trim().length > 0;
}

function matchesTreeSearch(node: SessionTreeNodeSnapshot, tokens: readonly string[]): boolean {
  const text = nodeSearchText(node);
  return tokens.every((token) => text.includes(token));
}

function sortTreeForDisplay(
  nodes: readonly SessionTreeNodeSnapshot[],
  currentLeafId: string | null,
): readonly SessionTreeNodeSnapshot[] {
  const prepared = nodes.map((node) => prepareSortedNode(node, currentLeafId));
  prepared.sort((left, right) => Number(right.containsActive) - Number(left.containsActive));
  return prepared.map((entry) => entry.node);
}

function prepareSortedNode(
  node: SessionTreeNodeSnapshot,
  currentLeafId: string | null,
): { readonly node: SessionTreeNodeSnapshot; readonly containsActive: boolean } {
  const preparedChildren = node.children.map((child) => prepareSortedNode(child, currentLeafId));
  preparedChildren.sort((left, right) => Number(right.containsActive) - Number(left.containsActive));
  const containsActive = node.id === currentLeafId || preparedChildren.some((child) => child.containsActive);
  return {
    node: {
      ...node,
      children: preparedChildren.map((child) => child.node),
    },
    containsActive,
  };
}

function collectActivePathIds(
  nodes: readonly SessionTreeNodeSnapshot[],
  currentLeafId: string | null,
): ReadonlySet<string> {
  const activePathIds = new Set<string>();
  const visit = (node: SessionTreeNodeSnapshot): boolean => {
    const selfActive = node.id === currentLeafId;
    const childActive = node.children.some((child) => visit(child));
    if (selfActive || childActive) {
      activePathIds.add(node.id);
      return true;
    }
    return false;
  };

  nodes.forEach((node) => {
    visit(node);
  });
  return activePathIds;
}

function flattenTreeRows(
  roots: readonly SessionTreeNodeSnapshot[],
  currentLeafId: string | null,
  activePathIds: ReadonlySet<string>,
  expandedIds: Readonly<Record<string, boolean>>,
  expandAll: boolean,
): TreeRow[] {
  const rows: TreeRow[] = [];
  const multipleRoots = roots.length > 1;
  type StackItem = readonly [
    node: SessionTreeNodeSnapshot,
    indent: number,
    justBranched: boolean,
    showConnector: boolean,
    isLast: boolean,
    gutters: readonly GutterInfo[],
    isVirtualRootChild: boolean,
  ];
  const stack: StackItem[] = [];

  for (let index = roots.length - 1; index >= 0; index -= 1) {
    const isLast = index === roots.length - 1;
    const root = roots[index];
    if (!root) {
      continue;
    }
    stack.push([
      root,
      multipleRoots ? 1 : 0,
      multipleRoots,
      multipleRoots,
      isLast,
      [],
      multipleRoots,
    ]);
  }

  while (stack.length > 0) {
    const [node, indent, justBranched, showConnector, isLast, gutters, isVirtualRootChild] = stack.pop()!;
    const children = node.children;
    const multipleChildren = children.length > 1;
    const expanded = expandAll || children.length === 0 || expandedIds[node.id] !== false;
    const displayIndent = multipleRoots ? Math.max(0, indent - 1) : indent;

    rows.push({
      node,
      hasChildren: children.length > 0,
      expanded,
      displayIndent,
      showConnector,
      isLast,
      isVirtualRootChild,
      gutters,
      isOnActivePath: activePathIds.has(node.id),
    });

    if (!expanded || children.length === 0) {
      continue;
    }

    let childIndent: number;
    if (multipleChildren) {
      childIndent = indent + 1;
    } else if (justBranched && indent > 0) {
      childIndent = indent + 1;
    } else {
      childIndent = indent;
    }

    const connectorDisplayed = showConnector && !isVirtualRootChild;
    const connectorPosition = Math.max(0, displayIndent - 1);
    const childGutters: readonly GutterInfo[] = connectorDisplayed
      ? [...gutters, { position: connectorPosition, show: !isLast }]
      : gutters;

    for (let index = children.length - 1; index >= 0; index -= 1) {
      const childIsLast = index === children.length - 1;
      const child = children[index];
      if (!child) {
        continue;
      }
      stack.push([
        child,
        childIndent,
        multipleChildren,
        multipleChildren,
        childIsLast,
        childGutters,
        false,
      ]);
    }
  }

  return rows;
}

function buildTreeRowLine(row: TreeRow, currentLeafId: string | null): string {
  const prefix = buildTreePrefix(row);
  const pathMarker = row.node.id === currentLeafId ? "• " : row.isOnActivePath ? "· " : "  ";
  const label = row.node.label ? `[${row.node.label}] ` : "";
  const current = row.node.id === currentLeafId ? "  ← current" : "";
  return `${prefix}${pathMarker}${label}${formatTreeNodeDisplayText(row.node)}${current}`;
}

function buildTreePrefix(row: TreeRow): string {
  const chars: string[] = [];
  const connector = row.showConnector && !row.isVirtualRootChild ? (row.isLast ? "└─ " : "├─ ") : "";
  const connectorPosition = connector ? row.displayIndent - 1 : -1;
  const totalChars = row.displayIndent * 3;

  for (let index = 0; index < totalChars; index += 1) {
    const level = Math.floor(index / 3);
    const positionInLevel = index % 3;
    const gutter = row.gutters.find((entry) => entry.position === level);
    if (gutter) {
      chars.push(positionInLevel === 0 ? (gutter.show ? "│" : " ") : " ");
      continue;
    }
    if (connector && level === connectorPosition) {
      if (positionInLevel === 0) {
        chars.push(row.isLast ? "└" : "├");
      } else if (positionInLevel === 1) {
        chars.push(row.expanded ? "─" : "⊞");
      } else {
        chars.push(" ");
      }
      continue;
    }
    chars.push(" ");
  }

  return chars.join("");
}

function formatTreeNodeDisplayText(node: SessionTreeNodeSnapshot): string {
  switch (node.kind) {
    case "message":
      switch (node.role) {
        case "user":
          return `用户：${node.preview ?? "（空）"}`;
        case "assistant":
          return `助手：${node.preview ?? "（无内容）"}`;
        case "toolResult":
          return node.preview ?? "[工具]";
        case "bashExecution":
          return `[bash]：${node.preview ?? "（无命令）"}`;
        case "branchSummary":
          return `[分支总结]：${node.preview ?? "（空）"}`;
        case "compactionSummary":
          return `[压缩]：${node.preview ?? "（空）"}`;
        default:
          return `[${node.role ?? "message"}]${node.preview ? ` ${node.preview}` : ""}`;
      }
    case "custom_message":
      return `[${node.customType ?? "custom"}]：${node.preview ?? "（空）"}`;
    case "compaction":
      return `[压缩：${node.preview ?? "总结"}]`;
    case "branch_summary":
      return `[分支总结]：${node.preview ?? "（空）"}`;
    default:
      return node.preview ? `${node.title}: ${node.preview}` : node.title;
  }
}

function nodeSearchText(node: SessionTreeNodeSnapshot): string {
  return [node.title, node.preview, node.label, node.role, node.customType, formatTreeNodeDisplayText(node)]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function trapDialogFocus(event: ReactKeyboardEvent<HTMLDivElement>, dialog: HTMLDivElement | null): void {
  if (!dialog) {
    return;
  }

  const focusable = [
    ...dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ].filter((element) => !element.hasAttribute("disabled") && !element.getAttribute("aria-hidden"));

  if (focusable.length === 0) {
    event.preventDefault();
    return;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && active === first) {
    event.preventDefault();
    last?.focus();
    return;
  }
  if (!event.shiftKey && active === last) {
    event.preventDefault();
    first?.focus();
  }
}
