import { useMemo, useState } from "react";
import type { RuntimeExtensionRecord, RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type { ExtensionCommandCompatibilityRecord, WorkspaceRecord } from "./desktop-state";
import { RefreshIcon } from "./icons";
import { cn } from "@/lib/utils";

interface ExtensionsViewProps {
  readonly workspace?: WorkspaceRecord;
  readonly runtime?: RuntimeSnapshot;
  readonly commandCompatibility?: readonly ExtensionCommandCompatibilityRecord[];
  readonly onRefresh: () => void;
  readonly onOpenExtensionFolder: (filePath: string) => void;
  readonly onToggleExtension: (filePath: string, enabled: boolean) => void;
}

export function ExtensionsView({
  workspace,
  runtime,
  commandCompatibility = [],
  onRefresh,
  onOpenExtensionFolder,
  onToggleExtension,
}: ExtensionsViewProps) {
  const [query, setQuery] = useState("");
  const [selectedExtensionPath, setSelectedExtensionPath] = useState<string | undefined>();
  const extensions = runtime?.extensions ?? [];
  const filteredExtensions = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return extensions;
    }

    return extensions.filter((extension) =>
      [
        extension.displayName,
        extension.path,
        extension.sourceInfo.source,
        extension.sourceInfo.scope,
        extension.sourceInfo.origin,
        ...extension.commands,
        ...extension.tools,
        ...extension.flags,
        ...extension.shortcuts,
        ...extension.diagnostics.map((diagnostic) => diagnostic.message),
      ].some((value) => value.toLowerCase().includes(normalized)),
    );
  }, [extensions, query]);
  const selectedExtension =
    filteredExtensions.find((extension) => extension.path === selectedExtensionPath) ?? filteredExtensions[0];
  const selectedCompatibilityRecords = useMemo(
    () =>
      selectedExtension
        ? commandCompatibility
            .filter((record) => record.extensionPath === selectedExtension.path)
            .sort((left, right) => left.commandName.localeCompare(right.commandName))
        : [],
    [commandCompatibility, selectedExtension],
  );

  if (!workspace) {
    return (
      <section className="flex flex-col items-center justify-center px-7 py-10 text-center">
        <div className="mx-auto grid w-full max-w-[520px] gap-2">
          <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted-soft)]">扩展</div>
          <h1>选择工作区</h1>
          <p>扩展会从当前工作区和用户级扩展目录中发现。</p>
        </div>
      </section>
    );
  }

  return (
    <section className="min-h-0 flex-1">
      <div className="mx-auto w-full max-w-[1120px] pb-6">
        <header className="mb-[18px] flex items-start justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted-soft)]">扩展</div>
            <h1 className="mt-1 text-[26px] font-semibold tracking-[-0.04em] text-[var(--text-strong)]">扩展</h1>
            <p className="mt-2 max-w-[640px] text-sm leading-[1.6] text-[var(--muted-strong)]">
              查看并管理当前工作区的运行时扩展。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button className="button button--secondary" type="button" onClick={onRefresh}>
              <RefreshIcon />
              <span>刷新</span>
            </button>
          </div>
        </header>

        <div className="mb-4">
          <input
            aria-label="搜索扩展"
            className="w-full max-w-[360px] min-h-[40px] rounded-xl border border-[#d9e0ec] bg-white px-3 py-2.5 font-[inherit] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface)]"
            placeholder="搜索扩展"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
        </div>

        <div className="grid grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)] items-start gap-[18px] max-[980px]:grid-cols-1">
          <div className="grid grid-cols-2 gap-3 max-[980px]:grid-cols-1" data-testid="extensions-list">
            {filteredExtensions.length === 0 ? (
              <ExtensionsEmptyState message="刷新运行时发现结果，以加载工作区和用户级扩展。" />
            ) : (
              filteredExtensions.map((extension) => (
                <button
                  className={cn(
                    "grid gap-2.5 rounded-[18px] border border-[#dfe4ee] bg-white px-[18px] py-4 text-left transition-colors hover:border-[#cfd7ea] hover:bg-[#fbfcfe] dark:border-[var(--line)] dark:bg-[var(--surface)] dark:hover:border-white/10 dark:hover:bg-[var(--surface-muted)]",
                    selectedExtension?.path === extension.path && "border-[#cfd7ea] bg-[#fbfcfe] dark:border-white/10 dark:bg-[var(--surface-muted)]",
                  )}
                  key={extension.path}
                  type="button"
                  onClick={() => {
                    setSelectedExtensionPath(extension.path);
                  }}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[15px] font-semibold text-[var(--text-strong)]">{extension.displayName}</span>
                    <span className={cn(
                      "rounded-full bg-[#f1f3f8] px-2 py-[5px] text-[11px] font-semibold text-[var(--muted-soft)] dark:bg-[var(--surface-muted)]",
                      extension.enabled && "bg-[#e8f3ea] text-[#2e6a3a] dark:bg-[rgba(46,160,67,0.15)] dark:text-[#6ee7b7]",
                    )}>
                      {extension.enabled ? "已启用" : "已停用"}
                    </span>
                  </span>
                  <span className="text-[13px] leading-[1.55] text-[var(--muted-strong)]">
                    {extension.sourceInfo.scope} · {extension.sourceInfo.origin}
                  </span>
                  <span className="flex flex-wrap gap-2 text-xs text-[var(--muted-soft)]">
                    <span>{extension.sourceInfo.source}</span>
                    {extension.commands.length > 0 ? <span>{extension.commands.length} 个命令</span> : null}
                    {extension.tools.length > 0 ? <span>{extension.tools.length} 个工具</span> : null}
                    {extension.diagnostics.length > 0 ? <span>{extension.diagnostics.length} 个问题</span> : null}
                  </span>
                </button>
              ))
            )}
          </div>

          <div className="sticky top-0 grid gap-3.5 rounded-[18px] border border-[#dfe4ee] bg-white px-[18px] py-4 dark:border-[var(--line)] dark:bg-[var(--surface)]">
            {selectedExtension ? (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="m-0 text-[22px] font-semibold text-[var(--text-strong)]">{selectedExtension.displayName}</h2>
                    <div className="mt-1.5 text-[13px] text-[var(--muted-soft)]">{selectedExtension.sourceInfo.source}</div>
                  </div>
                  <span className={cn(
                    "rounded-full bg-[#f1f3f8] px-2 py-[5px] text-[11px] font-semibold text-[var(--muted-soft)] dark:bg-[var(--surface-muted)]",
                    selectedExtension.enabled && "bg-[#e8f3ea] text-[#2e6a3a] dark:bg-[rgba(46,160,67,0.15)] dark:text-[#6ee7b7]",
                  )}>
                    {selectedExtension.enabled ? "已启用" : "已停用"}
                  </span>
                </div>
                <div className="grid gap-2.5 [&>div]:grid [&>div]:gap-1">
                  <DetailItem label="范围" value={selectedExtension.sourceInfo.scope} />
                  <DetailItem label="来源" value={selectedExtension.sourceInfo.origin} />
                  <DetailItem label="路径" value={selectedExtension.path} mono />
                  {selectedExtension.sourceInfo.baseDir ? (
                    <DetailItem label="基础目录" value={selectedExtension.sourceInfo.baseDir} mono />
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button className="button button--secondary" type="button" onClick={() => onOpenExtensionFolder(selectedExtension.path)}>
                    打开文件夹
                  </button>
                  <button
                    className="button button--secondary"
                    type="button"
                    onClick={() => onToggleExtension(selectedExtension.path, !selectedExtension.enabled)}
                  >
                    {selectedExtension.enabled ? "停用" : "启用"}
                  </button>
                </div>

                <ExtensionContributionSection title="命令" items={selectedExtension.commands} emptyLabel="未贡献命令。" />
                <ExtensionCompatibilitySection
                  commands={selectedExtension.commands}
                  compatibilityRecords={selectedCompatibilityRecords}
                />
                <ExtensionContributionSection title="工具" items={selectedExtension.tools} emptyLabel="未贡献工具。" />
                <ExtensionContributionSection title="标志" items={selectedExtension.flags} emptyLabel="未贡献标志。" />
                <ExtensionContributionSection title="快捷方式" items={selectedExtension.shortcuts} emptyLabel="未贡献快捷方式。" />
                <ExtensionDiagnostics diagnostics={selectedExtension.diagnostics} />
              </>
            ) : (
              <ExtensionsEmptyState message="刷新运行时发现结果，以查看扩展元数据和诊断。" />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function DetailItem({
  label,
  value,
  mono,
}: {
  readonly label: string;
  readonly value: string;
  readonly mono?: boolean;
}) {
  return (
    <div>
      <div className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--muted-soft)]">{label}</div>
      <div className={mono ? "font-mono text-sm leading-[1.6] break-words text-[var(--muted-strong)]" : "text-sm leading-[1.6] break-words text-[var(--muted-strong)]"}>{value}</div>
    </div>
  );
}

function ExtensionContributionSection({
  title,
  items,
  emptyLabel,
}: {
  readonly title: string;
  readonly items: readonly string[];
  readonly emptyLabel: string;
}) {
  return (
    <div className="grid gap-2.5 [&>div]:grid [&>div]:gap-1">
      <div>
        <div className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--muted-soft)]">{title}</div>
        {items.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {items.map((item) => (
              <span className="rounded-full bg-[#f1f3f8] px-2 py-1 text-[11px] font-semibold text-[var(--muted-soft)] dark:bg-[var(--surface-muted)]" key={item}>
                {item}
              </span>
            ))}
          </div>
        ) : (
          <div className="text-sm leading-[1.6] break-words text-[var(--muted-strong)]">{emptyLabel}</div>
        )}
      </div>
    </div>
  );
}

function ExtensionDiagnostics({
  diagnostics,
}: {
  readonly diagnostics: RuntimeExtensionRecord["diagnostics"];
}) {
  return (
    <div className="grid gap-2.5 [&>div]:grid [&>div]:gap-1">
      <div>
        <div className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--muted-soft)]">诊断</div>
        {diagnostics.length > 0 ? (
          <div className="grid gap-2">
            {diagnostics.map((diagnostic, index) => (
              <div className={cn(
                "grid gap-1 rounded-lg border border-[#e1e6ef] bg-[#f9fafc] px-3 py-2.5 dark:border-[var(--line)] dark:bg-[var(--surface-muted)]",
                diagnostic.type === "error" && "border-[rgba(196,86,102,0.25)] bg-[rgba(196,86,102,0.06)]",
              )} key={`${diagnostic.message}:${index}`}>
                <div className="text-sm text-[var(--text-strong)]">{diagnostic.message}</div>
                {diagnostic.path ? <div className="text-xs text-[var(--muted-soft)]">{diagnostic.path}</div> : null}
              </div>
            ))}
          </div>
        ) : (
          <div className="text-sm leading-[1.6] break-words text-[var(--muted-strong)]">暂无诊断。</div>
        )}
      </div>
    </div>
  );
}

function ExtensionCompatibilitySection({
  commands,
  compatibilityRecords,
}: {
  readonly commands: readonly string[];
  readonly compatibilityRecords: readonly ExtensionCommandCompatibilityRecord[];
}) {
  const supported = compatibilityRecords.filter((record) => record.status === "supported");
  const terminalOnly = compatibilityRecords.filter((record) => record.status === "terminal-only");
  const unknown = commands.filter((commandName) =>
    compatibilityRecords.every(
      (record) => record.commandName !== commandName && !record.commandName.startsWith(`${commandName}:`),
    ),
  );

  return (
    <div className="grid gap-2.5 [&>div]:grid [&>div]:gap-1">
      <div>
        <div className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--muted-soft)]">命令兼容性</div>
        <div className="text-sm leading-[1.6] break-words text-[var(--muted-strong)]">
          根据真实 GUI 执行结果学习。未列出的命令在执行前保持未知状态。
        </div>
        <div className="flex flex-wrap gap-2">
          {supported.map((record) => (
            <span className="rounded-full bg-[#f1f3f8] px-2 py-1 text-[11px] font-semibold text-[var(--muted-soft)] dark:bg-[var(--surface-muted)]" key={`supported:${record.commandName}`}>
              {record.commandName} · GUI 兼容
            </span>
          ))}
          {terminalOnly.map((record) => (
            <span className={cn(
              "rounded-full bg-[#f1f3f8] px-2 py-1 text-[11px] font-semibold text-[var(--muted-soft)] dark:bg-[var(--surface-muted)]",
              "bg-[#fef3c7] text-[#92400e] dark:bg-[rgba(251,191,36,0.15)] dark:text-[#fbbf24]",
            )} key={`terminal:${record.commandName}`}>
              {record.commandName} · 仅终端
            </span>
          ))}
          {unknown.map((commandName) => (
            <span className="rounded-full bg-[#f1f3f8] px-2 py-1 text-[11px] font-semibold text-[var(--muted-soft)] dark:bg-[var(--surface-muted)]" key={`unknown:${commandName}`}>
              {commandName} · 未知
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function ExtensionsEmptyState({ message }: { readonly message: string }) {
  return (
    <div className="grid place-items-center gap-1 py-10 text-center">
      <h2 className="text-lg font-semibold text-[var(--text-strong)]">未找到扩展</h2>
      <p className="text-sm text-[var(--muted-strong)]">{message}</p>
    </div>
  );
}
