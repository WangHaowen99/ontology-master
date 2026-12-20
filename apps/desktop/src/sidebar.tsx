import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DraggableAttributes,
  type DraggableSyntheticListeners,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { AppView, WorkspaceRecord, WorktreeRecord } from "./desktop-state";
import { DataImportIcon, FolderIcon, OntologyModelerIcon, OwlExportIcon, PiLogoMark, SettingsIcon } from "./icons";
import type { PiDesktopApi } from "./ipc";
import type { WorkspaceMenuState } from "./hooks/use-workspace-menu";
import type { ThreadGroup } from "./thread-groups";
import type { Dispatch, SetStateAction } from "react";
import type { DesktopAppState } from "./desktop-state";
import { cn } from "@/lib/utils";

interface SidebarProps {
  readonly activeView: AppView;
  readonly selectedWorkspace: WorkspaceRecord | undefined;
  readonly visibleWorkspaces: readonly WorkspaceRecord[];
  readonly threadGroups: readonly ThreadGroup[];
  readonly linkedWorktreeByWorkspaceId: Map<string, WorktreeRecord>;
  readonly wsMenu: WorkspaceMenuState;
  readonly api: PiDesktopApi;
  readonly setSnapshot: Dispatch<SetStateAction<DesktopAppState | null>>;
  readonly updateSnapshot: (
    api: PiDesktopApi,
    setSnapshot: Dispatch<SetStateAction<DesktopAppState | null>>,
    action: () => Promise<DesktopAppState>,
  ) => Promise<DesktopAppState>;
  readonly onSetActiveView: (view: AppView) => void;
  readonly onOpenSettings: (workspaceId?: string) => void;
}

export function Sidebar(props: SidebarProps) {
  const {
    activeView,
    selectedWorkspace,
    visibleWorkspaces,
    threadGroups,
    linkedWorktreeByWorkspaceId,
    wsMenu,
    api,
    setSnapshot,
    updateSnapshot,
    onSetActiveView,
    onOpenSettings,
  } = props;

  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  // Collision detection based on project row headers only.
  const headerCollision: CollisionDetection = (args) => {
    const pointerY = args.pointerCoordinates?.y;
    if (pointerY == null) return [];

    let closest: { id: string; distance: number } | null = null;
    for (const container of args.droppableContainers) {
      const rect = container.rect.current;
      if (!rect) continue;
      const headerCenter = rect.top + 15; // center of the ~30px workspace row header
      const distance = Math.abs(pointerY - headerCenter);
      if (!closest || distance < closest.distance) {
        closest = { id: String(container.id), distance };
      }
    }
    return closest ? [{ id: closest.id, data: { droppableContainer: args.droppableContainers.find((c) => String(c.id) === closest!.id)! } }] : [];
  };

  const rootGroups = threadGroups.filter((g) => g.rootWorkspace.kind === "primary");
  const orphanGroups = threadGroups.filter((g) => g.rootWorkspace.kind !== "primary");
  const rootGroupIds = rootGroups.map((g) => g.rootWorkspace.id);
  const canDrag = rootGroups.length > 1;

  function handleDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveId(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = rootGroupIds.indexOf(String(active.id));
    const newIndex = rootGroupIds.indexOf(String(over.id));
    if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return;

    const newOrder = arrayMove(rootGroupIds, oldIndex, newIndex);
    // Optimistically update local state to avoid snap-back animation
    setSnapshot((prev) => prev ? { ...prev, workspaceOrder: newOrder } : prev);
    void api.reorderWorkspaces(newOrder);
  }

  const activeGroup = activeId ? rootGroups.find((g) => g.rootWorkspace.id === activeId) : undefined;

  const navItemBase = "flex w-full min-h-[34px] items-center gap-2 rounded-[10px] border px-2.5 py-1.5 text-sm font-medium transition-colors";
  const navItemInactive = "border-transparent text-[var(--muted-strong)]";
  const navItemActive = "border-[#e1e5ee] bg-[#eef1f6] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-white/[0.06]";

  return (
    <aside className="grid min-h-0 grid-rows-[auto_auto_1fr_auto] overflow-hidden border-r border-[#dde1ea] bg-[#f6f7fa] dark:border-[var(--line)] dark:bg-[var(--sidebar)]">
      <div
        className="flex h-[54px] items-center gap-2.5 px-4.5 pt-3 pb-2 text-[15px] font-bold whitespace-nowrap text-[var(--text-strong)]"
        style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
      >
        <PiLogoMark />
        <span>本体AI建模</span>
      </div>
      <div className="px-4 pt-0 pb-3.5">
        <div className="mt-3 grid gap-1">
          <button
            className={cn(navItemBase, activeView === "data-import" ? navItemActive : navItemInactive)}
            type="button"
            onClick={() => onSetActiveView("data-import")}
          >
            <DataImportIcon />
            <span>数据导入</span>
          </button>
          <button
            className={cn(navItemBase, activeView === "ontology-modeler" ? navItemActive : navItemInactive)}
            type="button"
            onClick={() => onSetActiveView("ontology-modeler")}
          >
            <OntologyModelerIcon />
            <span>本体建模</span>
          </button>
          <button
            className={cn(navItemBase, activeView === "owl-export" ? navItemActive : navItemInactive)}
            type="button"
            onClick={() => onSetActiveView("owl-export")}
          >
            <OwlExportIcon />
            <span>OWL 导出</span>
          </button>
          <button
            className={cn(navItemBase, activeView === "settings" ? navItemActive : navItemInactive)}
            type="button"
            onClick={() => onOpenSettings(selectedWorkspace?.rootWorkspaceId ?? selectedWorkspace?.id)}
          >
            <SettingsIcon />
            <span>设置</span>
          </button>
        </div>
      </div>

      <div className="overflow-auto px-4 py-3.5">
        <div className="mb-3 flex items-center justify-between text-xs font-medium uppercase tracking-wider text-[var(--muted-subtle)]">
          <span>项目</span>
          <div className="flex items-center gap-2">
            <button
              aria-label="打开文件夹"
              className={cn(
                "grid h-7 w-7 place-items-center rounded-[9px] border border-transparent text-[var(--muted-strong)] transition-colors",
                "hover:border-[rgba(210,215,226,0.85)] hover:bg-white/[0.62] dark:hover:border-white/[0.08] dark:hover:bg-white/[0.06]",
                "disabled:cursor-default disabled:opacity-[0.45]",
              )}
              type="button"
              onClick={() => {
                void updateSnapshot(api, setSnapshot, () => api.pickWorkspace());
              }}
            >
              <FolderIcon />
            </button>
          </div>
        </div>

        {visibleWorkspaces.length === 0 ? (
          <div className="grid gap-2" data-testid="empty-state">
            <h2 className="text-base font-semibold text-[var(--text-strong)]">还没有项目</h2>
            <p className="text-sm text-[var(--muted)]">打开项目文件夹后，可以在这里管理项目流程。</p>
            <button
              className="inline-flex min-h-[34px] items-center justify-center rounded-[9px] border border-[var(--text-strong)] bg-[var(--text-strong)] px-3 text-sm font-medium text-white transition-colors hover:bg-[#31384d] hover:border-[#31384d] disabled:border-[#b7becc] disabled:bg-[#b7becc] disabled:text-white"
              type="button"
              onClick={() => {
                void updateSnapshot(api, setSnapshot, () => api.pickWorkspace());
              }}
            >
              打开第一个项目
            </button>
          </div>
        ) : (
          <DndContext sensors={sensors} collisionDetection={headerCollision} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
            <SortableContext items={rootGroupIds} strategy={verticalListSortingStrategy}>
              <div className="grid gap-3.5" data-testid="workspace-list">
                {rootGroups.map((group) => (
                  <SortableWorkspaceGroup
                    key={group.rootWorkspace.id}
                    group={group}
                    canDrag={canDrag}
                    selectedWorkspace={selectedWorkspace}
                    linkedWorktreeByWorkspaceId={linkedWorktreeByWorkspaceId}
                    wsMenu={wsMenu}
                    api={api}
                  />
                ))}
                {orphanGroups.map((group) => (
                  <WorkspaceGroupContent
                    key={group.rootWorkspace.id}
                    group={group}
                    canDrag={false}
                    selectedWorkspace={selectedWorkspace}
                    linkedWorktreeByWorkspaceId={linkedWorktreeByWorkspaceId}
                    wsMenu={wsMenu}
                    api={api}
                  />
                ))}
              </div>
            </SortableContext>
            <DragOverlay>
              {activeGroup ? (
                <div className="pointer-events-none grid gap-0.5 opacity-60">
                  <WorkspaceGroupContent
                    group={activeGroup}
                    canDrag={false}
                    selectedWorkspace={selectedWorkspace}
                    linkedWorktreeByWorkspaceId={linkedWorktreeByWorkspaceId}
                    wsMenu={wsMenu}
                    api={api}
                  />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        )}
      </div>
    </aside>
  );
}

/* ── Sortable workspace group wrapper ──────────────────── */

interface WorkspaceGroupProps {
  readonly group: ThreadGroup;
  readonly canDrag: boolean;
  readonly selectedWorkspace: WorkspaceRecord | undefined;
  readonly linkedWorktreeByWorkspaceId: Map<string, WorktreeRecord>;
  readonly wsMenu: WorkspaceMenuState;
  readonly api: PiDesktopApi;
}

function SortableWorkspaceGroup(props: WorkspaceGroupProps) {
  const { group, wsMenu } = props;
  const isRenaming = wsMenu.workspaceRenameId === group.rootWorkspace.id;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: group.rootWorkspace.id,
    disabled: isRenaming,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.3 : undefined,
  };

  return (
    <section
      ref={setNodeRef}
      style={style}
      className="grid gap-0.5"
    >
      <WorkspaceGroupContent
        {...props}
        dragHandleProps={props.canDrag && !isRenaming ? { attributes, listeners } : undefined}
      />
    </section>
  );
}

/* ── Workspace group content (used both inline and in overlay) ──── */

interface DragHandleProps {
  readonly attributes: DraggableAttributes;
  readonly listeners: DraggableSyntheticListeners;
}

function WorkspaceGroupContent(
  props: WorkspaceGroupProps & { readonly dragHandleProps?: DragHandleProps },
) {
  const {
    group: { rootWorkspace },
    selectedWorkspace,
    linkedWorktreeByWorkspaceId,
    wsMenu,
    api,
    dragHandleProps,
  } = props;

  const workspaceActive =
    rootWorkspace.id === selectedWorkspace?.id ||
    rootWorkspace.id === selectedWorkspace?.rootWorkspaceId;
  const linkedWorktree = linkedWorktreeByWorkspaceId.get(rootWorkspace.id);

  return (
    <>
      <div
        className={cn(
          "relative grid w-full items-center gap-2.5 rounded-[9px] border border-transparent px-1 py-0.5 text-left text-[var(--text)] transition-colors",
          "grid-cols-[minmax(0,1fr)_auto]",
          "hover:border-[rgba(210,215,226,0.85)] hover:bg-white/[0.62] dark:hover:border-white/[0.08] dark:hover:bg-white/[0.06]",
          workspaceActive && "text-[var(--text-strong)]",
        )}
      >
        <button
          className={cn(
            "relative grid w-full min-w-0 items-center gap-0 text-left text-inherit",
            "grid-cols-[minmax(0,1fr)]",
            "pl-[23px]",
            dragHandleProps && "cursor-grab active:cursor-grabbing",
          )}
          onClick={() => wsMenu.selectWorkspace(rootWorkspace.id)}
          type="button"
          {...(dragHandleProps ? { ...dragHandleProps.attributes, ...dragHandleProps.listeners } : {})}
        >
          <span className="pointer-events-none absolute left-0 top-1/2 grid h-[18px] w-[18px] -translate-y-1/2 place-items-center text-[var(--muted-icon)]" aria-hidden="true">
            <FolderIcon />
          </span>
          <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[15px] font-normal text-[var(--muted-strong)]">
            {rootWorkspace.name}
          </span>
        </button>
        <span
          className="relative grid items-center justify-items-end"
          ref={wsMenu.workspaceMenuId === rootWorkspace.id ? wsMenu.workspaceMenuWrapRef : undefined}
        >
          <button
            aria-label={`${rootWorkspace.name} 的工作区操作`}
            aria-haspopup="menu"
            className={cn(
              "grid h-7 w-7 place-items-center rounded-[10px] border border-transparent text-lg leading-none text-[var(--muted-soft)] transition-colors",
              "hover:border-[rgba(210,215,226,0.85)] hover:bg-white/[0.62] dark:hover:border-white/[0.08] dark:hover:bg-white/[0.06]",
            )}
            aria-expanded={wsMenu.workspaceMenuId === rootWorkspace.id}
            type="button"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              wsMenu.openWorkspaceMenu(rootWorkspace.id);
            }}
          >
            …
          </button>
          {wsMenu.workspaceMenuId === rootWorkspace.id ? (
            <div className="absolute right-0 top-[calc(100%+8px)] z-10 grid min-w-[160px] gap-0.5 rounded-[14px] border border-[#d7dce8] bg-white/[0.96] p-1.5 shadow-[0_22px_56px_rgba(20,27,45,0.18)] dark:border-[var(--line)] dark:bg-[rgba(43,45,49,0.96)] dark:shadow-[0_22px_56px_rgba(0,0,0,0.4)]">
              <button
                className="rounded-[10px] bg-transparent px-2.5 py-2 text-left text-[13px] text-[var(--text-strong)] hover:bg-[rgba(243,245,250,0.95)] dark:hover:bg-white/[0.06]"
                type="button"
                onClick={(event) =>
                  wsMenu.runWorkspaceMenuAction(event, () => {
                    void api.openWorkspaceInFinder(rootWorkspace.id);
                  })
                }
              >
                打开文件夹
              </button>
              {linkedWorktree ? (
                <button
                  className="rounded-[10px] bg-transparent px-2.5 py-2 text-left text-[13px] text-[var(--error)] hover:bg-[rgba(243,245,250,0.95)] dark:hover:bg-white/[0.06]"
                  type="button"
                  onClick={(event) =>
                    wsMenu.runWorkspaceMenuAction(event, () =>
                      wsMenu.removeWorktree(linkedWorktree.rootWorkspaceId || rootWorkspace.id, linkedWorktree),
                    )
                  }
                >
                  移除 worktree
                </button>
              ) : (
                <button
                  className="rounded-[10px] bg-transparent px-2.5 py-2 text-left text-[13px] text-[var(--text-strong)] hover:bg-[rgba(243,245,250,0.95)] dark:hover:bg-white/[0.06]"
                  type="button"
                  onClick={(event) =>
                    wsMenu.runWorkspaceMenuAction(event, () => wsMenu.createWorktree(rootWorkspace.id))
                  }
                >
                  创建永久 worktree
                </button>
              )}
              <button
                className="rounded-[10px] bg-transparent px-2.5 py-2 text-left text-[13px] text-[var(--text-strong)] hover:bg-[rgba(243,245,250,0.95)] dark:hover:bg-white/[0.06]"
                type="button"
                onClick={(event) => wsMenu.runWorkspaceMenuAction(event, () => wsMenu.startRename(rootWorkspace))}
              >
                编辑名称
              </button>
              <button
                className="rounded-[10px] bg-transparent px-2.5 py-2 text-left text-[13px] text-[var(--error)] hover:bg-[rgba(243,245,250,0.95)] dark:hover:bg-white/[0.06]"
                type="button"
                onClick={(event) => wsMenu.runWorkspaceMenuAction(event, () => wsMenu.removeWorkspace(rootWorkspace))}
              >
                移除
              </button>
            </div>
          ) : null}
        </span>
      </div>
      {wsMenu.workspaceRenameId === rootWorkspace.id ? (
        <form
          className="mx-0 my-0.5 ml-[22px] grid gap-2 rounded-xl border border-[#d8deea] bg-white/[0.78] px-2.5 py-2.5 dark:border-[var(--line)] dark:bg-white/[0.04]"
          ref={wsMenu.workspaceRenamePanelRef}
          onSubmit={(event) => {
            event.preventDefault();
            wsMenu.submitRename(rootWorkspace);
          }}
        >
          <input
            aria-label={`重命名 ${rootWorkspace.name}`}
            className="w-full min-h-[34px] rounded-[10px] border border-[#d3d9e6] bg-white px-2.5 py-1.5 text-sm font-medium text-[var(--text-strong)] focus:border-[rgba(84,99,220,0.35)] focus:shadow-[0_0_0_3px_rgba(84,99,220,0.08)] dark:border-[var(--line)] dark:bg-[var(--surface)]"
            ref={wsMenu.workspaceRenameInputRef}
            value={wsMenu.workspaceRenameDraft}
            onChange={(event) => {
              wsMenu.setWorkspaceRenameDraft(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                wsMenu.cancelRename();
              }
            }}
          />
          <div className="flex items-center justify-end gap-2">
            <button
              className="min-h-[30px] rounded-[9px] border border-[#d3d9e6] bg-[#f8f9fd] px-2.5 text-xs font-medium text-[var(--muted-strong)] dark:border-[var(--line)] dark:bg-[var(--surface-muted)]"
              type="button"
              onClick={wsMenu.cancelRename}
            >
              取消
            </button>
            <button
              className="min-h-[30px] rounded-[9px] border border-[#4657cf] bg-[#4657cf] px-2.5 text-xs font-medium text-white dark:border-[var(--accent)] dark:bg-[var(--accent)]"
              type="submit"
            >
              保存
            </button>
          </div>
        </form>
      ) : null}
    </>
  );
}
