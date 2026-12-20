import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import type { ImportedSource } from "./data-import-view";
import type {
  OntologyDataPrecheckResult,
  OntologyInterviewQuestion,
  OntologyInterviewState,
  OntologyMessageDocument,
  OntologyModelingStatus,
  OntologyPhaseId,
  OntologyPhaseRun,
  OntologyPhaseStatus,
} from "./ontology-workbench-state";

export interface OntologyClassNode {
  readonly iri: string;
  readonly name: string;
  readonly description?: string;
  readonly superClassIris: readonly string[];
  readonly childIris: readonly string[];
  readonly propertyCount: number;
  readonly individualCount: number;
}

export interface OntologyProperty {
  readonly iri: string;
  readonly name: string;
  readonly kind: "object" | "data";
  readonly domainName: string;
  readonly rangeName: string;
  readonly description?: string;
}

export interface OntologyStats {
  readonly classCount: number;
  readonly objectPropertyCount: number;
  readonly dataPropertyCount: number;
  readonly individualCount: number;
  readonly axiomCount: number;
  readonly title: string;
  readonly iri: string;
}

export interface ModelerMessage {
  readonly id: string;
  readonly role: "user" | "assistant" | "system";
  readonly content: string;
  readonly timestamp: string;
  readonly documents?: readonly OntologyMessageDocument[];
  readonly toolCalls?: readonly { name: string; args: string; result?: string }[];
}

interface OntologyModelerViewProps {
  readonly classes: readonly OntologyClassNode[];
  readonly properties: readonly OntologyProperty[];
  readonly stats: OntologyStats;
  readonly messages: readonly ModelerMessage[];
  readonly sources: readonly ImportedSource[];
  readonly selectedSourceIds: readonly string[];
  readonly precheckResult: OntologyDataPrecheckResult | null;
  readonly selectedModelingDirectionIds: readonly string[];
  readonly interview: OntologyInterviewState;
  readonly phaseRuns: readonly OntologyPhaseRun[];
  readonly modelingStatus: OntologyModelingStatus;
  readonly activePhase: OntologyPhaseId | null;
  readonly lastError: string | null;
  readonly isAgentRunning: boolean;
  readonly onSendMessage: (text: string) => void;
  readonly onRunPipeline: (requirement?: string) => void;
  readonly onRunPrecheck: () => void;
  readonly onSelectModelingDirections: (ids: readonly string[]) => void;
  readonly onStartInterview: () => void;
  readonly onSubmitInterviewAnswer: (questionId: string, selectedOptionIds: readonly string[], note?: string) => void;
  readonly onOpenDocument: (documentId: string) => void;
  readonly onSelectClass: (iri: string) => void;
  readonly onCreateClass: (name: string, superClassName?: string) => void;
  readonly onDeleteClass: (iri: string) => void;
  readonly onGoToImport: () => void;
  readonly onGoToExport: () => void;
  readonly onOpenModelSettings: () => void;
}

type ModelerTab = "tree" | "properties" | "individuals";

function formatDocumentSize(bytes: number): string {
  if (bytes <= 0) {
    return "0 B";
  }
  const units = ["B", "KB", "MB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

const PHASE_STATUS_LABELS: Record<OntologyPhaseStatus, string> = {
  pending: "待处理",
  running: "进行中",
  completed: "完成",
  failed: "失败",
};

const MODELING_STATUS_LABELS: Record<OntologyModelingStatus, string> = {
  idle: "待开始",
  ready: "可建模",
  running: "AI建模师建模中",
  waitingReview: "等待审查",
  completed: "已完成",
  failed: "失败",
};

export function OntologyModelerView(props: OntologyModelerViewProps) {
  const {
    classes,
    properties,
    stats,
    messages,
    sources,
    selectedSourceIds,
    precheckResult,
    selectedModelingDirectionIds,
    interview,
    phaseRuns,
    modelingStatus,
    activePhase,
    lastError,
    isAgentRunning,
    onSendMessage,
    onRunPipeline,
    onRunPrecheck,
    onSelectModelingDirections,
    onStartInterview,
    onSubmitInterviewAnswer,
    onOpenDocument,
    onSelectClass,
    onCreateClass,
    onDeleteClass,
    onGoToImport,
    onGoToExport,
    onOpenModelSettings,
  } = props;

  const [selectedClassIri, setSelectedClassIri] = useState<string | null>(null);
  const [composerDraft, setComposerDraft] = useState("");
  const [leftTab, setLeftTab] = useState<ModelerTab>("tree");
  const [classFilter, setClassFilter] = useState("");
  const [showCreateClassDialog, setShowCreateClassDialog] = useState(false);
  const [newClassName, setNewClassName] = useState("");
  const [newClassSuper, setNewClassSuper] = useState("");
  const [interviewSelections, setInterviewSelections] = useState<Record<string, readonly string[]>>({});
  const [interviewNotes, setInterviewNotes] = useState<Record<string, string>>({});

  const rootClasses = useMemo(
    () => classes.filter((c) => c.superClassIris.length === 0 || c.superClassIris.every((s) => !classes.some((x) => x.iri === s))),
    [classes],
  );

  const filteredClasses = useMemo(() => {
    if (!classFilter.trim()) return classes;
    const normalized = classFilter.toLowerCase();
    return classes.filter(
      (c) => c.name.toLowerCase().includes(normalized) || (c.description ?? "").toLowerCase().includes(normalized),
    );
  }, [classes, classFilter]);

  const selectedSourceSet = useMemo(() => new Set(selectedSourceIds), [selectedSourceIds]);
  const selectedSources = useMemo(
    () => sources.filter((source) => selectedSourceSet.has(source.id)),
    [selectedSourceSet, sources],
  );
  const readySelectedSources = selectedSources.filter((source) => source.status === "ready");
  const hasReadySources = readySelectedSources.length > 0;
  const selectedDirectionSet = useMemo(
    () => new Set(selectedModelingDirectionIds),
    [selectedModelingDirectionIds],
  );
  const hasSelectedModelingDirection = selectedModelingDirectionIds.length > 0;
  const canStartInterview = hasReadySources && Boolean(precheckResult) && hasSelectedModelingDirection;
  const isPrecheckRunning = isAgentRunning && !precheckResult && activePhase === "precheck";
  const isModelingRunActive = isAgentRunning && (!precheckResult || activePhase !== "precheck");
  const shouldShowPrecheckPanel = hasReadySources && (!precheckResult || activePhase === "precheck");
  const currentInterviewQuestion = interview.questions.find((question) => question.id === interview.currentQuestionId) ?? null;
  const currentInterviewIndex = currentInterviewQuestion
    ? interview.questions.findIndex((question) => question.id === currentInterviewQuestion.id)
    : -1;
  const currentInterviewSelections = currentInterviewQuestion
    ? interviewSelections[currentInterviewQuestion.id]
      ?? interview.answers.find((answer) => answer.questionId === currentInterviewQuestion.id)?.selectedOptionIds
      ?? []
    : [];
  const currentInterviewNote = currentInterviewQuestion
    ? interviewNotes[currentInterviewQuestion.id]
      ?? interview.answers.find((answer) => answer.questionId === currentInterviewQuestion.id)?.note
      ?? ""
    : "";
  const canSubmitInterviewAnswer = currentInterviewQuestion
    ? !currentInterviewQuestion.required || currentInterviewSelections.length > 0 || currentInterviewNote.trim().length > 0
    : false;
  const shouldShowInterviewPanel = hasReadySources && activePhase === "interview" && Boolean(currentInterviewQuestion) && !interview.completed;

  const selectedClass = classes.find((c) => c.iri === selectedClassIri);
  const selectedClassProperties = selectedClass
    ? properties.filter((p) => p.domainName === selectedClass.name)
    : [];

  const classMap = useMemo(() => new Map(classes.map((c) => [c.iri, c])), [classes]);

  function buildTree(nodes: readonly OntologyClassNode[], depth: number = 0): React.ReactNode {
    return nodes.map((node) => {
      const children = node.childIris.map((iri) => classMap.get(iri)).filter(Boolean) as OntologyClassNode[];
      const isSelected = node.iri === selectedClassIri;
      return (
        <div key={node.iri} style={{ paddingLeft: depth * 16 }}>
          <button
            className={cn(
              "ontology-tree__item flex w-full items-center gap-1.5 rounded-[5px] border-none bg-transparent px-2 py-[5px] text-left text-[13px] text-[var(--text)] transition-colors cursor-pointer hover:bg-[var(--surface-muted)]",
              isSelected && "bg-[color-mix(in_srgb,var(--accent)_10%,var(--surface-muted))] text-[var(--text-strong)]",
            )}
            type="button"
            onClick={() => {
              setSelectedClassIri(node.iri);
              onSelectClass(node.iri);
            }}
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[var(--surface-muted)] text-[11px] font-bold text-[var(--muted-strong)]">类</span>
            <span className="flex-1 truncate">{node.name}</span>
            <span className="flex gap-1 text-[11px] text-[var(--muted-soft)]">
              {node.propertyCount > 0 ? <span className="rounded-[3px] bg-[var(--surface-muted)] px-[5px] py-px">{node.propertyCount} 属性</span> : null}
              {node.individualCount > 0 ? <span className="rounded-[3px] bg-[var(--surface-muted)] px-[5px] py-px">{node.individualCount} 个体</span> : null}
            </span>
          </button>
          {children.length > 0 ? buildTree(children, depth + 1) : null}
        </div>
      );
    });
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!composerDraft.trim() || isModelingRunActive || !hasReadySources) return;
    onSendMessage(composerDraft.trim());
    setComposerDraft("");
  }

  function handleCreateClass(event: React.FormEvent) {
    event.preventDefault();
    if (!newClassName.trim()) return;
    onCreateClass(newClassName.trim(), newClassSuper.trim() || undefined);
    setNewClassName("");
    setNewClassSuper("");
    setShowCreateClassDialog(false);
  }

  function handleRunPipeline() {
    if (!canStartInterview || isModelingRunActive) {
      return;
    }
    onStartInterview();
  }

  function toggleModelingDirection(id: string) {
    if (!precheckResult || isModelingRunActive) {
      return;
    }
    const next = new Set(selectedDirectionSet);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    onSelectModelingDirections(precheckResult.modelingDirections.filter((direction) => next.has(direction.id)).map((direction) => direction.id));
  }

  function toggleInterviewOption(question: OntologyInterviewQuestion, id: string) {
    const selected = new Set(currentInterviewSelections);
    if (question.multiSelect) {
      if (selected.has(id)) {
        selected.delete(id);
      } else {
        selected.add(id);
      }
    } else {
      selected.clear();
      selected.add(id);
    }
    setInterviewSelections((previous) => ({
      ...previous,
      [question.id]: [...selected],
    }));
  }

  function handleSubmitInterviewAnswer() {
    if (!currentInterviewQuestion || !canSubmitInterviewAnswer || isModelingRunActive) {
      return;
    }
    onSubmitInterviewAnswer(currentInterviewQuestion.id, currentInterviewSelections, currentInterviewNote);
  }

  return (
    <section className="grid grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
      <nav className="flex items-center gap-1 min-h-[38px] px-2.5 py-[5px] border-b border-[var(--line)] bg-[var(--surface-muted)]" aria-label="本体工作台流程">
        <button className={cn("min-h-7 rounded-[5px] px-2.5 text-[13px] font-semibold text-[var(--muted-strong)] hover:bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] hover:text-[var(--text-strong)]")} type="button" onClick={onGoToImport}>
          数据导入
        </button>
        <button className={cn("min-h-7 rounded-[5px] px-2.5 text-[13px] font-semibold bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] text-[var(--text-strong)]")} type="button">
          本体建模
        </button>
        <button className={cn("min-h-7 rounded-[5px] px-2.5 text-[13px] font-semibold text-[var(--muted-strong)] hover:bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] hover:text-[var(--text-strong)]")} type="button" onClick={onGoToExport}>
          OWL 导出
        </button>
        <button className={cn("min-h-7 rounded-[5px] px-2.5 text-[13px] font-semibold text-[var(--muted-strong)] ml-auto hover:bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] hover:text-[var(--text-strong)]")} type="button" onClick={onOpenModelSettings}>
          模型配置
        </button>
      </nav>
      <div className="grid h-full min-h-0 grid-cols-[260px_1fr_280px] overflow-hidden">
        <aside className="flex flex-col overflow-hidden border-r border-[var(--line)] bg-[var(--sidebar)]">
          <div className="px-3 pt-2.5">
            <div className="flex gap-0.5 rounded-md bg-[var(--surface-muted)] p-0.5">
              <button
                className={cn(
                  "flex-1 rounded border-none bg-transparent px-2 py-[5px] text-xs font-medium transition-colors cursor-pointer",
                  leftTab === "tree"
                    ? "bg-[var(--surface)] text-[var(--text-strong)] shadow-sm"
                    : "text-[var(--muted)] hover:text-[var(--text)]",
                )}
                type="button"
                onClick={() => setLeftTab("tree")}
              >
                类
              </button>
              <button
                className={cn(
                  "flex-1 rounded border-none bg-transparent px-2 py-[5px] text-xs font-medium transition-colors cursor-pointer",
                  leftTab === "properties"
                    ? "bg-[var(--surface)] text-[var(--text-strong)] shadow-sm"
                    : "text-[var(--muted)] hover:text-[var(--text)]",
                )}
                type="button"
                onClick={() => setLeftTab("properties")}
              >
                属性
              </button>
              <button
                className={cn(
                  "flex-1 rounded border-none bg-transparent px-2 py-[5px] text-xs font-medium transition-colors cursor-pointer",
                  leftTab === "individuals"
                    ? "bg-[var(--surface)] text-[var(--text-strong)] shadow-sm"
                    : "text-[var(--muted)] hover:text-[var(--text)]",
                )}
                type="button"
                onClick={() => setLeftTab("individuals")}
              >
                个体
              </button>
            </div>
          </div>

          {leftTab === "tree" ? (
            <>
              <div className="flex gap-1 px-3 py-2">
                <input
                  className="flex-1 rounded-[5px] border border-[var(--line)] bg-[var(--surface)] px-2 py-[5px] text-xs text-[var(--text)] outline-none focus:border-[var(--accent)]"
                  placeholder="筛选类..."
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                />
                <button
                  className="icon-button flex h-7 w-7 items-center justify-center rounded-[5px] border border-[var(--line)] bg-[var(--surface)] text-base font-medium text-[var(--muted-strong)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-strong)]"
                  type="button"
                  title="新建类"
                  onClick={() => setShowCreateClassDialog(true)}
                >
                  +
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-2 pb-2">
                {classes.length === 0 ? (
                  <div className="px-4 py-6 text-center text-[13px] text-[var(--muted)]">
                    <p className="mb-1">暂无类。</p>
                    <p className="m-0">请通过 AI建模师建模，或手动新建类。</p>
                  </div>
                ) : classFilter ? (
                  filteredClasses.map((node) => (
                    <button
                      key={node.iri}
                      className={cn(
                        "ontology-tree__item flex w-full items-center gap-1.5 rounded-[5px] border-none bg-transparent px-2 py-[5px] text-left text-[13px] text-[var(--text)] transition-colors cursor-pointer hover:bg-[var(--surface-muted)]",
                        node.iri === selectedClassIri && "bg-[color-mix(in_srgb,var(--accent)_10%,var(--surface-muted))] text-[var(--text-strong)]",
                      )}
                      type="button"
                      onClick={() => {
                        setSelectedClassIri(node.iri);
                        onSelectClass(node.iri);
                      }}
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[var(--surface-muted)] text-[11px] font-bold text-[var(--muted-strong)]">类</span>
                      <span className="flex-1 truncate">{node.name}</span>
                    </button>
                  ))
                ) : (
                  buildTree(rootClasses)
                )}
              </div>
            </>
          ) : leftTab === "properties" ? (
            <div className="flex flex-1 flex-col gap-1 overflow-y-auto p-2">
              {properties.length === 0 ? (
                <div className="px-4 py-6 text-center text-[13px] text-[var(--muted)]">
                  <p className="m-0">暂无属性。</p>
                </div>
              ) : (
                properties.map((prop) => (
                  <div key={prop.iri} className="rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          "rounded-[3px] px-[5px] py-px text-[10px] font-bold uppercase tracking-[0.02em]",
                          prop.kind === "object"
                            ? "bg-[color-mix(in_srgb,#3b82f6_12%,var(--surface-muted))] text-[#3b82f6]"
                            : "bg-[color-mix(in_srgb,#10b981_12%,var(--surface-muted))] text-[#10b981]",
                        )}
                      >
                        {prop.kind === "object" ? "对象" : "数据"}
                      </span>
                      <span className="text-[13px] font-medium text-[var(--text-strong)]">{prop.name}</span>
                    </div>
                    <div className="mt-0.5 pl-[30px] text-xs text-[var(--muted)]">
                      {prop.domainName} → {prop.rangeName}
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="px-4 py-6 text-center text-[13px] text-[var(--muted)]">
              <p className="m-0">个体视图将在后续接入。</p>
            </div>
          )}

          {showCreateClassDialog ? (
            <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/35" onClick={() => setShowCreateClassDialog(false)}>
              <form className="flex min-w-[340px] max-w-[440px] flex-col gap-3 rounded-xl bg-[var(--surface)] p-5 shadow-[0_12px_36px_rgba(0,0,0,0.2)]" onSubmit={handleCreateClass} onClick={(e) => e.stopPropagation()}>
                <h3 className="m-0 text-base font-semibold text-[var(--text-strong)]">新建类</h3>
                <label className="grid gap-1">
                  <span className="text-xs font-medium text-[var(--muted-strong)]">类名（PascalCase）</span>
                  <input
                    className="min-h-[34px] rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-[7px] text-[13px] text-[var(--text)] outline-none transition-colors focus:border-[var(--accent)]"
                    type="text"
                    placeholder="例如 Customer, Order"
                    value={newClassName}
                    autoFocus
                    onChange={(e) => setNewClassName(e.target.value)}
                  />
                </label>
                <label className="grid gap-1">
                  <span className="text-xs font-medium text-[var(--muted-strong)]">父类（可选）</span>
                  <select
                    className="min-h-[34px] rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-[7px] text-[13px] text-[var(--text)] outline-none transition-colors focus:border-[var(--accent)]"
                    value={newClassSuper}
                    onChange={(e) => setNewClassSuper(e.target.value)}
                  >
                    <option value="">无（根类）</option>
                    {classes.map((c) => (
                      <option key={c.iri} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </label>
                <div className="flex justify-end gap-2 mt-1">
                  <button className="button button--secondary" type="button" onClick={() => setShowCreateClassDialog(false)}>取消</button>
                  <button className="button button--primary" type="submit">创建</button>
                </div>
              </form>
            </div>
          ) : null}
        </aside>

        <main className="flex flex-col overflow-hidden bg-[var(--main)]">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--surface)] px-4 py-2.5">
            <div className="flex flex-wrap gap-3.5 text-xs text-[var(--muted)] [&_strong]:text-[var(--text-strong)] [&_strong]:tabular-nums">
              <span><strong>{stats.classCount}</strong> 类</span>
              <span><strong>{stats.objectPropertyCount}</strong> 对象属性</span>
              <span><strong>{stats.dataPropertyCount}</strong> 数据属性</span>
              <span><strong>{stats.individualCount}</strong> 个体</span>
            </div>
            <div className="flex shrink-0 gap-2">
              {classes.length > 0 ? (
                <button className="button button--secondary" type="button" onClick={onGoToExport}>
                  进入导出
                </button>
              ) : null}
              <button
                className="ontology-start-modeling-button button button--primary"
                type="button"
                disabled={isModelingRunActive || !canStartInterview}
                onClick={handleRunPipeline}
              >
                {isAgentRunning ? "建模中..." : "开始访谈"}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--surface)_72%,var(--main))] px-4 py-[9px]">
            <div className="flex min-w-0 items-center gap-2 text-xs">
              <span className="shrink-0 text-[var(--muted)]">已选数据源</span>
              {readySelectedSources.length > 0 ? (
                <span className="truncate text-[var(--text-strong)]">
                  {readySelectedSources.map((source) => source.name).join("、")}
                </span>
              ) : (
                <button className="border-none bg-transparent p-0 text-xs text-[var(--accent)] cursor-pointer" type="button" onClick={onGoToImport}>
                  去导入数据
                </button>
              )}
            </div>
            <div
              className={cn(
                "inline-flex shrink-0 min-h-[22px] items-center rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--muted-strong)]",
                modelingStatus === "running" && "bg-[color-mix(in_srgb,var(--accent)_11%,var(--surface-muted))] text-[var(--accent)]",
                modelingStatus === "completed" && "bg-[color-mix(in_srgb,#10b981_12%,var(--surface-muted))] text-[#0f9f6e]",
                modelingStatus === "failed" && "bg-[color-mix(in_srgb,var(--error)_10%,var(--surface-muted))] text-[var(--error)]",
              )}
            >
              {MODELING_STATUS_LABELS[modelingStatus]}
            </div>
          </div>

          <div className="grid grid-cols-6 gap-1.5 border-b border-[var(--line)] bg-[var(--surface)] px-4 py-2.5" aria-label="本体建模阶段">
            {phaseRuns.map((phase, index) => (
              <div
                key={phase.id}
                className={cn(
                  "flex min-w-0 items-center gap-[7px] rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] px-2 py-[7px]",
                  (phase.status === "running" || phase.status === "completed" || phase.status === "failed") &&
                    `border-[color-mix(in_srgb,var(--accent)_28%,var(--line))]`,
                  phase.status === "completed" && "border-[color-mix(in_srgb,#10b981_28%,var(--line))]",
                  phase.status === "failed" && "border-[color-mix(in_srgb,var(--error)_28%,var(--line))]",
                  activePhase === phase.id && "border-[color-mix(in_srgb,var(--accent)_28%,var(--line))] bg-[color-mix(in_srgb,var(--accent)_6%,var(--surface))]",
                )}
              >
                <span
                  className={cn(
                    "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-[11px] font-bold tabular-nums text-[var(--muted)]",
                    phase.status === "completed" && "bg-[color-mix(in_srgb,#10b981_14%,var(--surface))] text-[#0f9f6e]",
                  )}
                >
                  {index + 1}
                </span>
                <span className="flex min-w-0 flex-col gap-px">
                  <span className="truncate text-xs font-semibold text-[var(--text-strong)]">{phase.label}</span>
                  <span className="truncate text-[11px] text-[var(--muted)]">{PHASE_STATUS_LABELS[phase.status]}</span>
                </span>
              </div>
            ))}
          </div>

          {lastError ? (
            <div className="ontology-modeler-alert--error mx-4 mt-2.5 rounded-lg border border-[color-mix(in_srgb,var(--error)_24%,var(--line))] bg-[color-mix(in_srgb,var(--error)_7%,var(--surface))] px-2.5 py-2 text-xs text-[var(--error)]">
              {lastError}
            </div>
          ) : null}

          {modelingStatus === "completed" && classes.length > 0 ? (
            <div className="ontology-modeler-alert--success mx-4 mt-2.5 rounded-lg border border-[color-mix(in_srgb,#10b981_22%,var(--line))] bg-[color-mix(in_srgb,#10b981_7%,var(--surface))] px-2.5 py-2 text-xs text-[#0f9f6e]">
              已解析 AI建模师输出，共生成 {stats.classCount} 个类、{stats.objectPropertyCount + stats.dataPropertyCount} 个属性。
            </div>
          ) : modelingStatus === "completed" && classes.length === 0 ? (
            <div className="mx-4 mt-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--muted-strong)]">
              AI建模师已完成，但还没有解析到本体结果。请让 AI建模师输出 ontology-json 代码块。
            </div>
          ) : null}

          {shouldShowPrecheckPanel ? (
            <section className="ontology-precheck-panel mx-4 mt-2.5 min-h-0 max-h-[56vh] overflow-y-auto overscroll-contain rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--muted-strong)]">数据预检</div>
                  <p className="mt-1 max-w-[760px] text-[13px] leading-normal text-[var(--text)]">
                    {precheckResult
                      ? precheckResult.summary
                      : isPrecheckRunning
                        ? "AI建模师正在读取数据并生成预检结果。"
                        : "尚未完成数据预检。"}
                  </p>
                </div>
                {precheckResult ? (
                  <div className="ontology-precheck-score shrink-0 rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] px-3 py-2 text-right">
                    <div className="text-[11px] font-medium text-[var(--muted)]">质量评分</div>
                    <div className="text-xl font-semibold text-[var(--text-strong)]">{precheckResult.qualityScore}</div>
                  </div>
                ) : (
                  <button className="button button--secondary shrink-0" type="button" disabled={isPrecheckRunning} onClick={onRunPrecheck}>
                    运行数据预检
                  </button>
                )}
              </div>

              {precheckResult ? (
                <div className="mt-3 grid gap-3">
                  <div className="grid gap-2 lg:grid-cols-3">
                    <div>
                      <div className="mb-1 text-[11px] font-semibold text-[var(--muted-strong)]">质量发现</div>
                      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-xs text-[var(--text)]">
                        {(precheckResult.qualityFindings.length > 0 ? precheckResult.qualityFindings : ["暂无明确发现。"]).map((item, index) => (
                          <li key={`finding-${index}`} className="rounded bg-[var(--surface-muted)] px-2 py-1">{item}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="mb-1 text-[11px] font-semibold text-[var(--muted-strong)]">质量风险</div>
                      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-xs text-[var(--text)]">
                        {(precheckResult.qualityRisks.length > 0 ? precheckResult.qualityRisks : ["未发现显著风险。"]).map((item, index) => (
                          <li key={`risk-${index}`} className="rounded bg-[var(--surface-muted)] px-2 py-1">{item}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="mb-1 text-[11px] font-semibold text-[var(--muted-strong)]">改进建议</div>
                      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-xs text-[var(--text)]">
                        {(precheckResult.recommendations.length > 0 ? precheckResult.recommendations : ["可直接进入建模。"]).map((item, index) => (
                          <li key={`recommendation-${index}`} className="rounded bg-[var(--surface-muted)] px-2 py-1">{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold text-[var(--muted-strong)]">建模方向</div>
                    <div className="mb-2 flex justify-end text-[11px] text-[var(--muted)]">
                      已选 {selectedModelingDirectionIds.length} 项
                    </div>
                    <div className="grid gap-2 md:grid-cols-2">
                      {precheckResult.modelingDirections.map((direction) => (
                        <label
                          key={direction.id}
                          className={cn(
                            "ontology-direction-option flex cursor-pointer gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] px-2.5 py-2 text-left transition-colors",
                            selectedDirectionSet.has(direction.id) &&
                              "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_6%,var(--surface))]",
                          )}
                        >
                          <input
                            className="mt-0.5 h-4 w-4 shrink-0"
                            type="checkbox"
                            checked={selectedDirectionSet.has(direction.id)}
                            disabled={isModelingRunActive}
                            onChange={() => toggleModelingDirection(direction.id)}
                          />
                          <span className="min-w-0">
                            <span className="block text-[13px] font-semibold text-[var(--text-strong)]">{direction.title}</span>
                            <span className="mt-0.5 block text-xs leading-normal text-[var(--muted-strong)]">{direction.description}</span>
                            {direction.rationale ? (
                              <span className="mt-1 block text-[11px] leading-normal text-[var(--muted)]">{direction.rationale}</span>
                            ) : null}
                          </span>
                        </label>
                      ))}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] pt-3">
                      <span className="text-xs text-[var(--muted)]">
                        {canStartInterview ? "将按所选方向进入建模访谈。" : "请至少选择一个建模方向。"}
                      </span>
                      <button
                        className="ontology-precheck-submit button button--primary"
                        type="button"
                        disabled={isModelingRunActive || !canStartInterview}
                        onClick={handleRunPipeline}
                      >
                        按所选方向开始访谈
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          {shouldShowInterviewPanel && currentInterviewQuestion ? (
            <section className="ontology-interview-panel mx-4 mt-2.5 max-h-[58vh] min-h-0 overflow-y-auto overscroll-contain rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-3">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--line)] pb-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--muted-strong)]">建模访谈</div>
                  <h2 className="m-0 mt-1 text-base font-semibold text-[var(--text-strong)]">{currentInterviewQuestion.title}</h2>
                  <p className="m-0 mt-1 max-w-[760px] text-[13px] leading-normal text-[var(--text)]">
                    {currentInterviewQuestion.prompt}
                  </p>
                </div>
                <div className="shrink-0 rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] px-3 py-2 text-right">
                  <div className="text-[11px] font-medium text-[var(--muted)]">访谈进度</div>
                  <div className="text-lg font-semibold text-[var(--text-strong)]">
                    {currentInterviewIndex + 1}/{interview.questions.length}
                  </div>
                </div>
              </div>

              <div className="mt-3 grid gap-2 md:grid-cols-2">
                {currentInterviewQuestion.options.map((option) => {
                  const checked = currentInterviewSelections.includes(option.id);
                  return (
                    <label
                      key={option.id}
                      className={cn(
                        "ontology-interview-option flex min-h-[74px] cursor-pointer gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] px-2.5 py-2 text-left transition-colors",
                        checked && "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_6%,var(--surface))]",
                      )}
                    >
                      <input
                        className="mt-0.5 h-4 w-4 shrink-0"
                        type={currentInterviewQuestion.multiSelect ? "checkbox" : "radio"}
                        name={`interview-${currentInterviewQuestion.id}`}
                        checked={checked}
                        disabled={isModelingRunActive}
                        onChange={() => toggleInterviewOption(currentInterviewQuestion, option.id)}
                      />
                      <span className="min-w-0">
                        <span className="block text-[13px] font-semibold text-[var(--text-strong)]">{option.label}</span>
                        {option.description ? (
                          <span className="mt-0.5 block text-xs leading-normal text-[var(--muted-strong)]">{option.description}</span>
                        ) : null}
                      </span>
                    </label>
                  );
                })}
              </div>

              <label className="mt-3 block">
                <span className="mb-1 block text-[11px] font-semibold text-[var(--muted-strong)]">补充说明</span>
                <textarea
                  className="ontology-interview-note min-h-[72px] w-full resize-y rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] px-2.5 py-2 text-sm leading-normal text-[var(--text)] outline-none focus:border-[var(--accent)]"
                  value={currentInterviewNote}
                  disabled={isModelingRunActive}
                  placeholder={currentInterviewQuestion.freeTextPlaceholder ?? "补充你的判断、边界或例外情况..."}
                  onChange={(event) => setInterviewNotes((previous) => ({
                    ...previous,
                    [currentInterviewQuestion.id]: event.target.value,
                  }))}
                />
              </label>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
                <span className="text-xs text-[var(--muted)]">
                  {currentInterviewQuestion.multiSelect ? "可多选。" : "单选。"}{currentInterviewQuestion.required ? " 本题必答。" : " 可跳过。"}
                </span>
                <button
                  className="ontology-interview-submit button button--primary"
                  type="button"
                  disabled={isModelingRunActive || !canSubmitInterviewAnswer}
                  onClick={handleSubmitInterviewAnswer}
                >
                  {currentInterviewIndex === interview.questions.length - 1 ? "完成访谈，开始建模" : "提交并继续"}
                </button>
              </div>
            </section>
          ) : null}

          <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
            {!hasReadySources ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2.5 p-8 text-center">
                <div className="text-xs font-medium uppercase tracking-[0.06em] text-[var(--muted-soft)]">AI建模师本体建模</div>
                <h1 className="m-0 text-xl font-semibold text-[var(--text-strong)]">请先导入数据</h1>
                <p className="m-0 max-w-[440px] text-sm text-[var(--muted)]">本体建模会通过 AI建模师读取已选择的数据源，完成类、属性、关系和能力问题抽取。</p>
                <div className="mt-2.5 flex flex-wrap justify-center gap-2">
                  <button type="button" className="button button--primary" onClick={onGoToImport}>
                    去导入数据
                  </button>
                </div>
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2.5 p-8 text-center">
                <div className="text-xs font-medium uppercase tracking-[0.06em] text-[var(--muted-soft)]">AI建模师本体建模</div>
                <h1 className="m-0 text-xl font-semibold text-[var(--text-strong)]">让 AI建模师开始建模</h1>
                <p className="m-0 max-w-[440px] text-sm text-[var(--muted)]">
                  AI建模师会基于已选数据源完成预检、访谈、能力问题、实体抽取、审查和定稿，并输出可解析的 ontology-json。
                </p>
                <div className="mt-2.5 flex flex-wrap justify-center gap-2">
                  <button type="button" className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 py-[7px] text-[13px] text-[var(--text)] cursor-pointer transition-colors hover:border-[var(--accent)] hover:bg-[color-mix(in_srgb,var(--accent)_5%,var(--surface))]" onClick={() => onSendMessage("请分析已导入数据，并建议核心本体类。")}>
                    建议核心类
                  </button>
                  <button type="button" className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 py-[7px] text-[13px] text-[var(--text)] cursor-pointer transition-colors hover:border-[var(--accent)] hover:bg-[color-mix(in_srgb,var(--accent)_5%,var(--surface))]" onClick={() => onSendMessage("请为当前领域生成能力问题，并说明预期答案类型。")}>
                    生成能力问题
                  </button>
                  <button type="button" className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 py-[7px] text-[13px] text-[var(--text)] cursor-pointer transition-colors hover:border-[var(--accent)] hover:bg-[color-mix(in_srgb,var(--accent)_5%,var(--surface))]" onClick={onRunPrecheck}>
                    执行完整流程
                  </button>
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={cn(
                    "rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3.5 py-3",
                    msg.role === "user" && "border-[color-mix(in_srgb,var(--accent)_20%,var(--line))] bg-[color-mix(in_srgb,var(--accent)_5%,var(--surface))]",
                    msg.role === "system" && "border-dashed bg-[var(--surface-muted)] text-xs text-[var(--muted)]",
                  )}
                >
                  <div className="mb-1.5 flex justify-between">
                    <span className="text-xs font-semibold text-[var(--muted-strong)]">
                      {msg.role === "user" ? "你" : msg.role === "assistant" ? "AI建模师" : "系统"}
                    </span>
                    <span className="text-[11px] text-[var(--muted-soft)]">{msg.timestamp}</span>
                  </div>
                  <div className="whitespace-pre-wrap text-sm leading-[1.55] text-[var(--text)]">{msg.content}</div>
                  {msg.documents && msg.documents.length > 0 ? (
                    <div className="mt-2 grid gap-1.5">
                      {msg.documents.map((document) => (
                        <button
                          key={document.id}
                          className="ontology-message-document flex min-h-[54px] w-full cursor-pointer items-center gap-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] px-3 py-2 text-left transition-colors hover:border-[var(--accent)] hover:bg-[color-mix(in_srgb,var(--accent)_5%,var(--surface))]"
                          type="button"
                          title="双击打开文档"
                          onClick={() => undefined}
                          onDoubleClick={() => onOpenDocument(document.id)}
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--surface)] text-xs font-bold text-[var(--accent)]">MD</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-semibold text-[var(--text-strong)]">{document.title}</span>
                            <span className="mt-0.5 block truncate text-xs text-[var(--muted)]">
                              {document.fileName} · {formatDocumentSize(document.sizeBytes)}
                            </span>
                          </span>
                          <span className="shrink-0 text-xs font-medium text-[var(--accent)]">双击打开</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {msg.toolCalls && msg.toolCalls.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {msg.toolCalls.map((tc, i) => (
                        <div key={i} className="inline-flex items-center gap-1.5 rounded-[5px] border border-[var(--line)] bg-[var(--surface-muted)] px-2 py-[3px] text-xs">
                          <span className="font-semibold font-mono text-[var(--accent)]">{tc.name}</span>
                          {tc.result ? <span className="max-w-[200px] truncate text-[var(--muted)]">{tc.result}</span> : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>

          <form className="border-t border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5" onSubmit={handleSubmit}>
            <textarea
              className="w-full min-h-[60px] max-h-[140px] resize-y rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] px-2.5 py-2 text-sm text-[var(--text)] font-[inherit] outline-none transition-colors focus:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-[0.72]"
              placeholder="补充你的建模要求..."
              value={composerDraft}
              rows={3}
              disabled={!hasReadySources}
              onChange={(e) => setComposerDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit(e);
                }
              }}
            />
            <div className="mt-2 flex items-center justify-between">
              <span className="text-[11px] text-[var(--muted-soft)]">Enter 发送，Shift+Enter 换行</span>
              <button
                className="button button--primary"
                type="submit"
                disabled={!composerDraft.trim() || isModelingRunActive || !hasReadySources}
              >
                {isAgentRunning ? "AI建模师运行中..." : "发送"}
              </button>
            </div>
          </form>
        </main>

        <aside className="flex flex-col overflow-hidden border-l border-[var(--line)] bg-[var(--surface)]">
          {selectedClass ? (
            <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
              <header>
                <div className="text-xs font-medium uppercase tracking-[0.06em] text-[var(--muted-soft)]">类</div>
                <h2 className="mt-1 text-lg font-semibold text-[var(--text-strong)]">{selectedClass.name}</h2>
                <div className="mt-1 break-all font-mono text-[11px] text-[var(--muted-soft)]">{selectedClass.iri}</div>
              </header>

              {selectedClass.description ? (
                <p className="m-0 text-[13px] leading-normal text-[var(--text)]">{selectedClass.description}</p>
              ) : null}

              {selectedClass.superClassIris.length > 0 ? (
                <div className="flex flex-col gap-1.5">
                  <h3 className="m-0 text-xs font-semibold text-[var(--muted-strong)]">父类</h3>
                  <ul className="m-0 flex list-none flex-col gap-1 p-0">
                    {selectedClass.superClassIris.map((iri) => {
                      const parent = classMap.get(iri);
                      return (
                        <li key={iri}>
                          <button
                            className="border-none bg-none p-0.5 text-left text-[13px] text-[var(--accent)] cursor-pointer hover:underline"
                            type="button"
                            onClick={() => {
                              setSelectedClassIri(iri);
                              onSelectClass(iri);
                            }}
                          >
                            {parent?.name ?? iri}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}

              {selectedClassProperties.length > 0 ? (
                <div className="flex flex-col gap-1.5">
                  <h3 className="m-0 text-xs font-semibold text-[var(--muted-strong)]">属性（{selectedClassProperties.length}）</h3>
                  <ul className="m-0 flex list-none flex-col gap-1 p-0">
                    {selectedClassProperties.map((prop) => (
                      <li key={prop.iri} className="flex items-center gap-1.5 text-[13px]">
                        <span
                          className={cn(
                            "rounded-[3px] px-[5px] py-px text-[10px] font-bold uppercase tracking-[0.02em]",
                            prop.kind === "object"
                              ? "bg-[color-mix(in_srgb,#3b82f6_12%,var(--surface-muted))] text-[#3b82f6]"
                              : "bg-[color-mix(in_srgb,#10b981_12%,var(--surface-muted))] text-[#10b981]",
                          )}
                        >
                          {prop.kind === "object" ? "对象" : "数据"}
                        </span>
                        <span>{prop.name}</span>
                        <span className="text-xs text-[var(--muted)]">→ {prop.rangeName}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="mt-2 flex flex-col gap-1.5 border-t border-[var(--line)] pt-3">
                <button
                  className="button button--secondary button--danger"
                  type="button"
                  onClick={() => {
                    onDeleteClass(selectedClass.iri);
                    setSelectedClassIri(null);
                  }}
                >
                  删除类
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-4 text-center text-[13px] text-[var(--muted)]">
              <p className="m-0">选择一个类以查看描述、属性和关系。</p>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
