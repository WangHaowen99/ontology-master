import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type DataSourceKind =
  | "csv"
  | "excel"
  | "json"
  | "xml"
  | "yaml"
  | "pdf"
  | "docx"
  | "markdown"
  | "sqlite"
  | "postgres"
  | "mysql";

export interface ImportedSource {
  readonly id: string;
  readonly name: string;
  readonly kind: DataSourceKind;
  readonly sizeBytes: number;
  readonly importedAt: string;
  readonly tableCount: number;
  readonly entityCount: number;
  readonly textSegmentCount: number;
  readonly status: "ready" | "processing" | "failed";
  readonly errorMessage?: string;
}

interface DatabaseConnectionForm {
  readonly kind: "postgres" | "mysql" | "sqlite";
  readonly host: string;
  readonly port: string;
  readonly database: string;
  readonly username: string;
  readonly password: string;
  readonly filePath: string;
}

interface DataImportViewProps {
  readonly sources: readonly ImportedSource[];
  readonly selectedSourceIds: readonly string[];
  readonly onImportFiles: (files: FileList) => void;
  readonly onConnectDatabase: (form: DatabaseConnectionForm) => void;
  readonly onRemoveSource: (id: string) => void;
  readonly onSelectSources: (ids: readonly string[]) => void;
  readonly onSendToModeler: (ids: readonly string[]) => void;
}

const FILE_ACCEPT = [
  ".csv",
  ".tsv",
  ".xlsx",
  ".xls",
  ".json",
  ".xml",
  ".yaml",
  ".yml",
  ".pdf",
  ".docx",
  ".md",
  ".markdown",
  ".sqlite",
  ".db",
].join(",");

const SOURCE_KIND_LABELS: Record<DataSourceKind, string> = {
  csv: "CSV",
  excel: "Excel",
  json: "JSON",
  xml: "XML",
  yaml: "YAML",
  pdf: "PDF",
  docx: "DOCX",
  markdown: "Markdown",
  sqlite: "SQLite",
  postgres: "PostgreSQL",
  mysql: "MySQL",
};

const SOURCE_STATUS_LABELS: Record<ImportedSource["status"], string> = {
  ready: "已就绪",
  processing: "处理中",
  failed: "失败",
};

const EMPTY_DB_FORM: DatabaseConnectionForm = {
  kind: "postgres",
  host: "localhost",
  port: "5432",
  database: "",
  username: "",
  password: "",
  filePath: "",
};

export function DataImportView(props: DataImportViewProps) {
  const {
    sources,
    selectedSourceIds,
    onImportFiles,
    onConnectDatabase,
    onRemoveSource,
    onSelectSources,
    onSendToModeler,
  } = props;
  const [mode, setMode] = useState<"files" | "database">("files");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(selectedSourceIds));
  const [dbForm, setDbForm] = useState<DatabaseConnectionForm>(EMPTY_DB_FORM);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSelectedIds(new Set(selectedSourceIds));
  }, [selectedSourceIds]);

  const handleDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      setIsDragOver(false);
      if (event.dataTransfer.files.length > 0) {
        onImportFiles(event.dataTransfer.files);
      }
    },
    [onImportFiles],
  );

  const handleDragOver = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setIsDragOver(false);
  }, []);

  const toggleSelected = (source: ImportedSource) => {
    if (source.status !== "ready") {
      return;
    }
    const next = new Set(selectedIds);
    if (next.has(source.id)) {
      next.delete(source.id);
    } else {
      next.add(source.id);
    }
    const nextIds = Array.from(next);
    setSelectedIds(next);
    onSelectSources(nextIds);
  };

  const fileSources = sources.filter((s) => s.kind !== "postgres" && s.kind !== "mysql" && s.kind !== "sqlite");
  const dbSources = sources.filter((s) => s.kind === "postgres" || s.kind === "mysql" || s.kind === "sqlite");
  const visibleSources = mode === "files" ? fileSources : dbSources;
  const sendableSourceIds = useMemo(
    () => getSendableSourceIds(sources, Array.from(selectedIds)),
    [selectedIds, sources],
  );
  const canConnectDatabase = dbForm.kind === "sqlite"
    ? dbForm.filePath.trim().length > 0
    : dbForm.host.trim().length > 0 && dbForm.port.trim().length > 0 && dbForm.database.trim().length > 0;

  return (
    <section className="data-import-view overflow-auto px-7 pt-5 pb-0">
      <div className={cn("conversation mx-auto w-full max-w-[1120px] pb-6 flex flex-col gap-4 p-6 overflow-y-auto")}>
        <header className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--line)]">
          <div>
            <div className="text-xs font-medium uppercase tracking-[0.06em] text-[var(--muted-soft)]">数据导入</div>
            <h1 className="text-[22px] font-bold text-[var(--text-strong)] mt-1">导入数据源</h1>
            <p className="text-sm text-[var(--muted)] mt-1">
              接入结构化、半结构化和非结构化数据，作为 AI建模师本体建模的上下文。
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              className="data-import-send-to-modeler button button--primary"
              type="button"
              disabled={sendableSourceIds.length === 0}
              onClick={() => onSendToModeler(sendableSourceIds)}
            >
              发送到建模（{sendableSourceIds.length}）
            </button>
          </div>
        </header>

        <div className="flex gap-2 items-center">
          <div className="flex gap-1 rounded-lg bg-[var(--surface-muted)] p-[3px]">
            <button
              className={cn(
                "rounded-md border-none bg-transparent px-3.5 py-1.5 text-[13px] font-medium transition-colors cursor-pointer",
                mode === "files"
                  ? "bg-[var(--surface)] text-[var(--text-strong)] shadow-sm"
                  : "text-[var(--muted)] hover:text-[var(--text)]",
              )}
              type="button"
              onClick={() => setMode("files")}
            >
              文件数据源
            </button>
            <button
              className={cn(
                "rounded-md border-none bg-transparent px-3.5 py-1.5 text-[13px] font-medium transition-colors cursor-pointer",
                mode === "database"
                  ? "bg-[var(--surface)] text-[var(--text-strong)] shadow-sm"
                  : "text-[var(--muted)] hover:text-[var(--text)]",
              )}
              type="button"
              onClick={() => setMode("database")}
            >
              数据库连接
            </button>
          </div>
        </div>

        {mode === "files" ? (
          <div
            className={cn(
              "data-import-dropzone rounded-xl border-2 border-dashed border-[var(--line-strong)] bg-[var(--surface-muted)] p-10 px-6 text-center transition-colors",
              isDragOver && "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_5%,var(--surface-muted))]",
            )}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
          >
            <div className="flex flex-col items-center gap-2.5">
              <div className="text-[var(--muted-icon)] mb-1">
                <svg viewBox="0 0 24 24" width="48" height="48" fill="none">
                  <path
                    d="M12 16V4m0 0L8 8m4-4 4 4M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <h2 className="text-base font-semibold text-[var(--text-strong)] m-0">拖入文件</h2>
              <p className="text-[13px] text-[var(--muted)] m-0">CSV, Excel, JSON, XML, YAML, PDF, DOCX, Markdown</p>
              <button
                className="button button--secondary"
                type="button"
                onClick={() => fileInputRef.current?.click()}
              >
                选择文件
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={FILE_ACCEPT}
                style={{ display: "none" }}
                onChange={(event) => {
                  if (event.target.files && event.target.files.length > 0) {
                    onImportFiles(event.target.files);
                    event.target.value = "";
                  }
                }}
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-5">
            <div className="flex flex-col gap-3">
              <label className="grid gap-1">
                <span className="text-xs font-medium text-[var(--muted-strong)]">数据库类型</span>
                <select
                  className="min-h-[34px] rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-[7px] text-[13px] text-[var(--text)] outline-none transition-colors focus:border-[var(--accent)]"
                  value={dbForm.kind}
                  onChange={(e) => {
                    const kind = e.target.value as DatabaseConnectionForm["kind"];
                    setDbForm((prev) => ({
                      ...prev,
                      kind,
                      port: kind === "postgres" ? "5432" : kind === "mysql" ? "3306" : "",
                    }));
                  }}
                >
                  <option value="postgres">PostgreSQL</option>
                  <option value="mysql">MySQL</option>
                  <option value="sqlite">SQLite</option>
                </select>
              </label>
            </div>
            {dbForm.kind === "sqlite" ? (
              <label className="grid gap-1">
                <span className="text-xs font-medium text-[var(--muted-strong)]">数据库文件路径</span>
                <input
                  className="min-h-[34px] rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-[7px] text-[13px] text-[var(--text)] outline-none transition-colors focus:border-[var(--accent)]"
                  type="text"
                  placeholder="/path/to/database.sqlite"
                  value={dbForm.filePath}
                  onChange={(e) => setDbForm((prev) => ({ ...prev, filePath: e.target.value }))}
                />
              </label>
            ) : (
              <>
                <div className="flex flex-row gap-3">
                  <label className="grid flex-1 gap-1">
                    <span className="text-xs font-medium text-[var(--muted-strong)]">主机</span>
                    <input
                      className="min-h-[34px] rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-[7px] text-[13px] text-[var(--text)] outline-none transition-colors focus:border-[var(--accent)]"
                      type="text"
                      value={dbForm.host}
                      onChange={(e) => setDbForm((prev) => ({ ...prev, host: e.target.value }))}
                    />
                  </label>
                  <label className="grid flex-1 gap-1">
                    <span className="text-xs font-medium text-[var(--muted-strong)]">端口</span>
                    <input
                      className="min-h-[34px] rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-[7px] text-[13px] text-[var(--text)] outline-none transition-colors focus:border-[var(--accent)]"
                      type="text"
                      value={dbForm.port}
                      onChange={(e) => setDbForm((prev) => ({ ...prev, port: e.target.value }))}
                    />
                  </label>
                </div>
                <label className="grid gap-1">
                  <span className="text-xs font-medium text-[var(--muted-strong)]">数据库名</span>
                  <input
                    className="min-h-[34px] rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-[7px] text-[13px] text-[var(--text)] outline-none transition-colors focus:border-[var(--accent)]"
                    type="text"
                    value={dbForm.database}
                    onChange={(e) => setDbForm((prev) => ({ ...prev, database: e.target.value }))}
                  />
                </label>
                <div className="flex flex-row gap-3">
                  <label className="grid flex-1 gap-1">
                    <span className="text-xs font-medium text-[var(--muted-strong)]">用户名</span>
                    <input
                      className="min-h-[34px] rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-[7px] text-[13px] text-[var(--text)] outline-none transition-colors focus:border-[var(--accent)]"
                      type="text"
                      value={dbForm.username}
                      onChange={(e) => setDbForm((prev) => ({ ...prev, username: e.target.value }))}
                    />
                  </label>
                  <label className="grid flex-1 gap-1">
                    <span className="text-xs font-medium text-[var(--muted-strong)]">密码</span>
                    <input
                      className="min-h-[34px] rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-[7px] text-[13px] text-[var(--text)] outline-none transition-colors focus:border-[var(--accent)]"
                      type="password"
                      value={dbForm.password}
                      onChange={(e) => setDbForm((prev) => ({ ...prev, password: e.target.value }))}
                    />
                  </label>
                </div>
              </>
            )}
            <div className="flex justify-end gap-2 mt-1">
              <button
                className="button button--primary"
                type="button"
                disabled={!canConnectDatabase}
                onClick={() => {
                  onConnectDatabase(dbForm);
                  setDbForm(EMPTY_DB_FORM);
                }}
              >
                连接并读取结构
              </button>
            </div>
          </div>
        )}

        <div className="mt-2">
          <h3 className="text-[13px] font-semibold text-[var(--muted-strong)] mb-2.5">
            已导入数据源（{visibleSources.length}）
          </h3>
          {visibleSources.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--muted)]">
              <p>{mode === "files" ? "暂无文件数据源。" : "暂无数据库连接。"}</p>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {visibleSources.map((source) => (
                <label
                  key={source.id}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 transition-colors hover:border-[var(--line-strong)]",
                    selectedIds.has(source.id) && "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_4%,var(--surface))]",
                    source.status !== "ready" && "cursor-default opacity-[0.72]",
                    source.status === "ready" && "cursor-pointer",
                  )}
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0"
                    checked={selectedIds.has(source.id)}
                    disabled={source.status !== "ready"}
                    onChange={() => toggleSelected(source)}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="data-import-source__name truncate text-[13px] font-medium text-[var(--text-strong)]">{source.name}</div>
                    <div className="flex gap-2.5 text-xs text-[var(--muted)] mt-0.5">
                      <span className="rounded bg-[var(--surface-muted)] px-1.5 py-px text-[11px] font-medium">{SOURCE_KIND_LABELS[source.kind]}</span>
                      <span>{formatBytes(source.sizeBytes)}</span>
                      {source.tableCount > 0 ? <span>{source.tableCount} 张表</span> : null}
                      {source.entityCount > 0 ? <span>{source.entityCount} 个实体</span> : null}
                      {source.textSegmentCount > 0 ? <span>{source.textSegmentCount} 个文本段</span> : null}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-0.5">
                    <span
                      className={cn(
                        "inline-flex min-h-5 items-center rounded-full bg-[var(--surface-muted)] px-[7px] py-0.5 text-[11px] font-semibold",
                        source.status === "ready" && "text-[#0f9f6e] bg-[color-mix(in_srgb,#10b981_12%,var(--surface-muted))]",
                        source.status === "processing" && "text-[#b7791f] bg-[color-mix(in_srgb,#f59e0b_14%,var(--surface-muted))]",
                        source.status === "failed" && "text-[var(--error)] bg-[color-mix(in_srgb,var(--error)_10%,var(--surface-muted))]",
                      )}
                    >
                      {SOURCE_STATUS_LABELS[source.status]}
                    </span>
                    {source.status === "failed" && source.errorMessage ? (
                      <span className="max-w-[200px] truncate text-[11px] text-[var(--error)]">{source.errorMessage}</span>
                    ) : null}
                  </div>
                  <button
                    className="icon-button"
                    type="button"
                    aria-label={`移除 ${source.name}`}
                    onClick={(event) => {
                      event.preventDefault();
                      onRemoveSource(source.id);
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        next.delete(source.id);
                        return next;
                      });
                    }}
                  >
                    ×
                  </button>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function getSendableSourceIds(
  sources: readonly ImportedSource[],
  selectedIds: readonly string[],
): string[] {
  const readyIds = new Set(sources.filter((source) => source.status === "ready").map((source) => source.id));
  return selectedIds.filter((id) => readyIds.has(id));
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}
