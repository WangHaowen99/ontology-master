import { useMemo, useState } from "react";
import type { RuntimeSkillRecord, RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type { WorkspaceRecord } from "./desktop-state";
import { RefreshIcon } from "./icons";
import { titleCase } from "./string-utils";
import { cn } from "@/lib/utils";

interface SkillsViewProps {
  readonly workspace?: WorkspaceRecord;
  readonly runtime?: RuntimeSnapshot;
  readonly onRefresh: () => void;
  readonly onOpenSkillFolder: (filePath: string) => void;
  readonly onToggleSkill: (filePath: string, enabled: boolean) => void;
  readonly onTrySkill: (skill: RuntimeSkillRecord) => void;
}

export function SkillsView({
  workspace,
  runtime,
  onRefresh,
  onOpenSkillFolder,
  onToggleSkill,
  onTrySkill,
}: SkillsViewProps) {
  const [query, setQuery] = useState("");
  const [selectedSkillPath, setSelectedSkillPath] = useState<string | undefined>();
  const skills = runtime?.skills ?? [];
  const filteredSkills = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return skills;
    }

    return skills.filter((skill) =>
      [skill.name, skill.description, skill.source, skill.slashCommand].some((value) =>
        value.toLowerCase().includes(normalized),
      ),
    );
  }, [query, skills]);
  const selectedSkill =
    filteredSkills.find((skill) => skill.filePath === selectedSkillPath) ?? filteredSkills[0];

  if (!workspace) {
    return (
      <section className="flex flex-col items-center justify-center px-7 py-10 text-center">
        <div className="mx-auto grid w-full max-w-[520px] gap-2">
          <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted-soft)]">技能</div>
          <h1>选择工作区</h1>
          <p>技能会从当前工作区和用户级技能目录中发现。</p>
        </div>
      </section>
    );
  }

  return (
    <section className="min-h-0 flex-1">
      <div className="mx-auto w-full max-w-[1120px] pb-6">
        <header className="mb-[18px] flex items-start justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted-soft)]">技能</div>
            <h1 className="mt-1 text-[26px] font-semibold tracking-[-0.04em] text-[var(--text-strong)]">技能</h1>
            <p className="mt-2 max-w-[640px] text-sm leading-[1.6] text-[var(--muted-strong)]">
              为 pi 提供当前工作区专属能力和可复用工作流。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button className="button button--secondary" type="button" onClick={onRefresh}>
              <RefreshIcon />
              <span>刷新</span>
            </button>
            <button
              className="button button--primary"
              type="button"
              onClick={() =>
                onTrySkill({
                  name: "new-skill",
                  description: "为当前工作区创建新技能",
                  filePath: "",
                  baseDir: workspace.path,
                  source: "project",
                  enabled: true,
                  disableModelInvocation: false,
                  slashCommand: "/skill:new-skill",
                })
              }
            >
              新建技能
            </button>
          </div>
        </header>

        <div className="mb-4">
          <input
            aria-label="搜索技能"
            className="w-full max-w-[360px] min-h-[40px] rounded-xl border border-[#d9e0ec] bg-white px-3 py-2.5 font-[inherit] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface)]"
            placeholder="搜索技能"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
        </div>

        <div className="grid grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)] items-start gap-[18px] max-[980px]:grid-cols-1">
          <div className="grid grid-cols-2 gap-3 max-[980px]:grid-cols-1" data-testid="skills-list">
            {filteredSkills.length === 0 ? (
              <SkillsEmptyState message="刷新发现结果，或为当前工作区创建新技能。" />
            ) : (
              filteredSkills.map((skill) => (
                <button
                  className={cn(
                    "grid gap-2.5 rounded-[18px] border border-[#dfe4ee] bg-white px-[18px] py-4 text-left transition-colors hover:border-[#cfd7ea] hover:bg-[#fbfcfe] dark:border-[var(--line)] dark:bg-[var(--surface)] dark:hover:border-white/10 dark:hover:bg-[var(--surface-muted)]",
                    selectedSkill?.filePath === skill.filePath && "border-[#cfd7ea] bg-[#fbfcfe] dark:border-white/10 dark:bg-[var(--surface-muted)]",
                  )}
                  key={skill.filePath}
                  type="button"
                  onClick={() => {
                    setSelectedSkillPath(skill.filePath);
                  }}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[15px] font-semibold text-[var(--text-strong)]">{titleCase(skill.name)}</span>
                    <span className={cn(
                      "rounded-full bg-[#f1f3f8] px-2 py-[5px] text-[11px] font-semibold text-[var(--muted-soft)] dark:bg-[var(--surface-muted)]",
                      skill.enabled && "bg-[#e8f3ea] text-[#2e6a3a] dark:bg-[rgba(46,160,67,0.15)] dark:text-[#6ee7b7]",
                    )}>
                      {skill.enabled ? "已启用" : "已停用"}
                    </span>
                  </span>
                  <span className="text-[13px] leading-[1.55] text-[var(--muted-strong)]">{skill.description}</span>
                  <span className="flex flex-wrap gap-2 text-xs text-[var(--muted-soft)]">
                    <span>{skill.source}</span>
                    <span>{skill.slashCommand}</span>
                    {skill.disableModelInvocation ? <span>仅斜杠命令</span> : null}
                  </span>
                </button>
              ))
            )}
          </div>

          <div className="sticky top-0 grid gap-3.5 rounded-[18px] border border-[#dfe4ee] bg-white px-[18px] py-4 dark:border-[var(--line)] dark:bg-[var(--surface)]">
            {selectedSkill ? (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="m-0 text-[22px] font-semibold text-[var(--text-strong)]">{titleCase(selectedSkill.name)}</h2>
                    <div className="mt-1.5 text-[13px] text-[var(--muted-soft)]">{selectedSkill.slashCommand}</div>
                  </div>
                  <span className={cn(
                    "rounded-full bg-[#f1f3f8] px-2 py-[5px] text-[11px] font-semibold text-[var(--muted-soft)] dark:bg-[var(--surface-muted)]",
                    selectedSkill.enabled && "bg-[#e8f3ea] text-[#2e6a3a] dark:bg-[rgba(46,160,67,0.15)] dark:text-[#6ee7b7]",
                  )}>
                    {selectedSkill.enabled ? "已启用" : "已停用"}
                  </span>
                </div>
                <p className="text-sm leading-[1.6] break-words text-[var(--muted-strong)]">{selectedSkill.description}</p>
                <div className="grid gap-2.5 [&>div]:grid [&>div]:gap-1">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--muted-soft)]">来源</div>
                    <div className="text-sm leading-[1.6] break-words text-[var(--muted-strong)]">{selectedSkill.source}</div>
                  </div>
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--muted-soft)]">路径</div>
                    <div className="font-mono text-sm leading-[1.6] break-words text-[var(--muted-strong)]">{selectedSkill.filePath}</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button className="button button--secondary" type="button" onClick={() => onOpenSkillFolder(selectedSkill.filePath)}>
                    打开文件夹
                  </button>
                  <button
                    className="button button--secondary"
                    type="button"
                    onClick={() => onToggleSkill(selectedSkill.filePath, !selectedSkill.enabled)}
                  >
                    {selectedSkill.enabled ? "停用" : "启用"}
                  </button>
                  <button className="button button--primary" type="button" onClick={() => onTrySkill(selectedSkill)}>
                    试用
                  </button>
                </div>
              </>
            ) : (
              <SkillsEmptyState message="刷新运行时发现结果，以加载工作区和用户级技能。" />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function SkillsEmptyState({ message }: { readonly message: string }) {
  return (
    <div className="grid place-items-center gap-1 py-10 text-center">
      <h2 className="text-lg font-semibold text-[var(--text-strong)]">未找到技能</h2>
      <p className="text-sm text-[var(--muted-strong)]">{message}</p>
    </div>
  );
}
