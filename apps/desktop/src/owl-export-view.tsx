import { useState } from "react";
import { cn } from "@/lib/utils";

export type OwlExportFormat = "turtle" | "rdfxml" | "owlxml" | "jsonld";

export interface OntologyExportSummary {
  readonly title: string;
  readonly iri: string;
  readonly classCount: number;
  readonly objectPropertyCount: number;
  readonly dataPropertyCount: number;
  readonly individualCount: number;
  readonly axiomCount: number;
  readonly validationErrors: readonly string[];
  readonly lastModified: string;
}

interface OwlExportViewProps {
  readonly summary: OntologyExportSummary | null;
  readonly onExport: (format: OwlExportFormat) => void;
  readonly onValidate: () => void;
  readonly onRunReasoner: () => void;
  readonly validationResult: { ok: boolean; messages: readonly string[] } | null;
  readonly isExporting: boolean;
  readonly isValidating: boolean;
  readonly isReasoning: boolean;
  readonly exportPreview: string | null;
  readonly onGoToModeler: () => void;
}

const FORMAT_OPTIONS: { readonly id: OwlExportFormat; readonly label: string; readonly extension: string; readonly description: string }[] = [
  { id: "turtle", label: "Turtle (.ttl)", extension: ".ttl", description: "紧凑、便于人工阅读的 RDF 序列化，推荐作为默认导出格式。" },
  { id: "rdfxml", label: "RDF/XML (.rdf)", extension: ".rdf", description: "W3C 标准 RDF XML 序列化，兼容传统语义网工具。" },
  { id: "owlxml", label: "OWL/XML (.owl)", extension: ".owl", description: "面向 OWL 的 XML 序列化，适合 Java/XML 工具链。" },
  { id: "jsonld", label: "JSON-LD (.jsonld)", extension: ".jsonld", description: "基于 JSON 的链接数据格式，适合 Web 应用集成。" },
];

export function OwlExportView(props: OwlExportViewProps) {
  const {
    summary,
    onExport,
    onValidate,
    onRunReasoner,
    validationResult,
    isExporting,
    isValidating,
    isReasoning,
    exportPreview,
    onGoToModeler,
  } = props;

  const [selectedFormat, setSelectedFormat] = useState<OwlExportFormat>("turtle");
  const [showPreview, setShowPreview] = useState(false);

  if (!summary) {
    return (
      <section className="overflow-auto px-7 pt-5 pb-0">
        <div className="mx-auto w-full max-w-[920px] pb-6 flex flex-col gap-5 p-6 overflow-y-auto">
          <section className="overflow-auto px-7 pt-5 pb-0">
            <div className="mx-auto grid w-full max-w-[520px] gap-2 text-center">
              <div className="text-xs font-medium uppercase tracking-[0.06em] text-[var(--muted-soft)]">OWL 导出</div>
              <h1>暂无可导出的本体</h1>
              <p>请先通过 AI建模师完成本体建模，再回到这里导出 OWL 文件。</p>
              <div>
                <button className="button button--primary" type="button" onClick={onGoToModeler}>
                  去本体建模
                </button>
              </div>
            </div>
          </section>
        </div>
      </section>
    );
  }

  const hasValidationErrors = summary.validationErrors.length > 0;

  return (
    <section className="overflow-auto px-7 pt-5 pb-0">
      <div className="mx-auto w-full max-w-[920px] pb-6 flex flex-col gap-5 p-6 overflow-y-auto">
        <header className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--line)]">
          <div>
            <div className="text-xs font-medium uppercase tracking-[0.06em] text-[var(--muted-soft)]">OWL 导出</div>
            <h1 className="mt-1 text-[22px] font-bold text-[var(--text-strong)]">导出本体文件</h1>
            <p className="mt-1 text-sm text-[var(--muted)]">
              将 AI建模师生成的本体导出为标准 OWL 2 相关格式。
            </p>
          </div>
        </header>

        {/* Ontology summary card */}
        <div className="rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-5">
          <h2 className="m-0 mb-1 text-lg font-semibold text-[var(--text-strong)]">{summary.title}</h2>
          <div className="mb-4 font-mono text-xs text-[var(--muted-soft)]">{summary.iri}</div>
          <div className="grid grid-cols-5 gap-3">
            <div className="rounded-lg bg-[var(--surface-muted)] px-2 py-2.5 text-center">
              <div className="text-[22px] font-bold tabular-nums text-[var(--text-strong)]">{summary.classCount}</div>
              <div className="mt-0.5 text-[11px] text-[var(--muted)]">类</div>
            </div>
            <div className="rounded-lg bg-[var(--surface-muted)] px-2 py-2.5 text-center">
              <div className="text-[22px] font-bold tabular-nums text-[var(--text-strong)]">{summary.objectPropertyCount}</div>
              <div className="mt-0.5 text-[11px] text-[var(--muted)]">对象属性</div>
            </div>
            <div className="rounded-lg bg-[var(--surface-muted)] px-2 py-2.5 text-center">
              <div className="text-[22px] font-bold tabular-nums text-[var(--text-strong)]">{summary.dataPropertyCount}</div>
              <div className="mt-0.5 text-[11px] text-[var(--muted)]">数据属性</div>
            </div>
            <div className="rounded-lg bg-[var(--surface-muted)] px-2 py-2.5 text-center">
              <div className="text-[22px] font-bold tabular-nums text-[var(--text-strong)]">{summary.individualCount}</div>
              <div className="mt-0.5 text-[11px] text-[var(--muted)]">个体</div>
            </div>
            <div className="rounded-lg bg-[var(--surface-muted)] px-2 py-2.5 text-center">
              <div className="text-[22px] font-bold tabular-nums text-[var(--text-strong)]">{summary.axiomCount}</div>
              <div className="mt-0.5 text-[11px] text-[var(--muted)]">公理</div>
            </div>
          </div>
          <div className="mt-3 text-xs text-[var(--muted-soft)]">最后修改：{summary.lastModified}</div>
        </div>

        {/* Validation status */}
        <div className="flex flex-col gap-3 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-5">
          <div className="flex items-center justify-between">
            <h3 className="m-0 text-[15px] font-semibold text-[var(--text-strong)]">验证</h3>
            <div className="flex gap-2">
              <button
                className="button button--secondary"
                type="button"
                disabled={isValidating}
                onClick={onValidate}
              >
                {isValidating ? "验证中..." : "运行 SHACL 验证"}
              </button>
              <button
                className="button button--secondary"
                type="button"
                disabled={isReasoning}
                onClick={onRunReasoner}
              >
                {isReasoning ? "推理中..." : "运行推理"}
              </button>
            </div>
          </div>

          {hasValidationErrors ? (
            <div>
              <div className="inline-block rounded-full bg-[color-mix(in_srgb,var(--error)_10%,var(--surface-muted))] px-2.5 py-[3px] text-xs font-semibold text-[var(--error)]">
                发现 {summary.validationErrors.length} 个问题
              </div>
              <ul className="mt-2 list-inside pl-5 text-[13px] text-[var(--text)] [&>li]:mb-1">
                {summary.validationErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          ) : validationResult ? (
            <div>
              <div
                className={cn(
                  "inline-block rounded-full px-2.5 py-[3px] text-xs font-semibold",
                  validationResult.ok
                    ? "bg-[color-mix(in_srgb,#10b981_12%,var(--surface-muted))] text-[#10b981]"
                    : "bg-[color-mix(in_srgb,var(--error)_10%,var(--surface-muted))] text-[var(--error)]",
                )}
              >
                {validationResult.ok ? "验证通过" : "发现验证问题"}
              </div>
              {validationResult.messages.length > 0 ? (
                <ul className="mt-2 list-inside pl-5 text-[13px] text-[var(--text)] [&>li]:mb-1">
                  {validationResult.messages.map((msg, i) => (
                    <li key={i}>{msg}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <div className="text-[13px] text-[var(--muted)]">
              <p className="m-0">运行验证以检查本体一致性和 SHACL 约束。</p>
            </div>
          )}
        </div>

        {/* Format selection and export */}
        <div className="flex flex-col gap-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-5">
          <h3 className="m-0 text-[15px] font-semibold text-[var(--text-strong)]">导出格式</h3>
          <div className="grid grid-cols-2 gap-2.5">
            {FORMAT_OPTIONS.map((fmt) => (
              <label
                key={fmt.id}
                className={cn(
                  "flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--line)] p-3 transition-colors hover:border-[var(--line-strong)]",
                  selectedFormat === fmt.id && "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_4%,var(--surface))]",
                )}
              >
                <input
                  className="mt-0.5"
                  type="radio"
                  name="export-format"
                  value={fmt.id}
                  checked={selectedFormat === fmt.id}
                  onChange={() => setSelectedFormat(fmt.id)}
                />
                <div>
                  <div className="text-[13px] font-medium text-[var(--text-strong)]">{fmt.label}</div>
                  <div className="mt-0.5 text-xs leading-[1.4] text-[var(--muted)]">{fmt.description}</div>
                </div>
              </label>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <button
              className="button button--secondary"
              type="button"
              disabled={isExporting}
              onClick={() => setShowPreview(!showPreview)}
            >
              {showPreview ? "隐藏预览" : "预览输出"}
            </button>
            <button
              className="button button--primary"
              type="button"
              disabled={isExporting || hasValidationErrors}
              onClick={() => onExport(selectedFormat)}
            >
              {isExporting ? "导出中..." : `导出为 ${FORMAT_OPTIONS.find((f) => f.id === selectedFormat)?.label}`}
            </button>
          </div>
        </div>

        {/* Export preview */}
        {showPreview && exportPreview ? (
          <div className="flex flex-col gap-2.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-5">
            <h3 className="m-0 text-[15px] font-semibold text-[var(--text-strong)]">预览</h3>
            <pre className="m-0 max-h-[400px] overflow-auto whitespace-pre rounded-md border border-[var(--line)] bg-[var(--surface-muted)] p-3.5 font-mono text-xs leading-[1.6] text-[var(--text)]">{exportPreview}</pre>
          </div>
        ) : null}
      </div>
    </section>
  );
}
