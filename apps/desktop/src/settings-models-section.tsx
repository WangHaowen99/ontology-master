import { useState } from "react";
import type { RuntimeSettingsSnapshot, RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import {
  filterModels,
  labelForThinking,
  settingsPill,
  SettingsGroup,
  SettingsRow,
  THINKING_LEVELS,
} from "./settings-utils";

interface SettingsModelsSectionProps {
  readonly runtime?: RuntimeSnapshot;
  readonly onSetDefaultModel: (provider: string, modelId: string) => void;
  readonly onSetThinkingLevel: (thinkingLevel: RuntimeSettingsSnapshot["defaultThinkingLevel"]) => void;
  readonly onSetScopedModelPatterns: (patterns: readonly string[]) => void;
}

export function SettingsModelsSection({
  runtime,
  onSetDefaultModel,
  onSetThinkingLevel,
  onSetScopedModelPatterns,
}: SettingsModelsSectionProps) {
  const [modelQuery, setModelQuery] = useState("");
  const [scopedQuery, setScopedQuery] = useState("");

  const models = runtime?.models ?? [];
  const availableModels = models.filter((m) => m.available);

  const enabledPatterns = runtime?.settings.enabledModelPatterns ?? [];
  const allImplicitlyEnabled = enabledPatterns.length === 0;

  const activeScopedPatterns = allImplicitlyEnabled
    ? availableModels.map((model) => `${model.providerId}/${model.modelId}`)
    : enabledPatterns;
  const activeScopedSet = new Set(activeScopedPatterns);

  const enabledAvailableModels = availableModels.filter((model) => {
    if (allImplicitlyEnabled) return true;
    return activeScopedSet.has(`${model.providerId}/${model.modelId}`);
  });
  const enabledAvailablePatterns = enabledAvailableModels.map((model) => `${model.providerId}/${model.modelId}`);

  const defaultProvider = runtime?.settings.defaultProvider;
  const defaultModelId = runtime?.settings.defaultModelId;
  const defaultIsEnabled =
    defaultProvider && defaultModelId
      ? enabledAvailableModels.some((m) => m.providerId === defaultProvider && m.modelId === defaultModelId)
      : false;

  const filteredModels = filterModels(availableModels, modelQuery);
  const filteredScopedModels = filterModels(availableModels, scopedQuery);

  const togglePattern = (pattern: string, checked: boolean) => {
    const newPatterns = checked
      ? [...activeScopedPatterns, pattern]
      : activeScopedPatterns.filter((entry) => entry !== pattern);
    if (newPatterns.length === 0) return;
    onSetScopedModelPatterns(newPatterns);
  };

  return (
    <>
      <SettingsGroup>
        <SettingsRow title="默认模型" description="选择项目流程默认使用的模型。">
          <select
            className="w-full min-w-0 max-w-[420px] min-h-[40px] rounded-xl border border-[#d9e0ec] bg-white px-3 py-2.5 font-[inherit] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface)]"
            value={
              defaultProvider && defaultModelId && defaultIsEnabled
                ? `${defaultProvider}:${defaultModelId}`
                : ""
            }
            onChange={(event) => {
              const [provider, ...modelParts] = event.target.value.split(":");
              const modelId = modelParts.join(":");
              if (provider && modelId) {
                onSetDefaultModel(provider, modelId);
              }
            }}
          >
            <option value="">选择模型</option>
            {enabledAvailableModels.map((model) => (
              <option key={`${model.providerId}:${model.modelId}`} value={`${model.providerId}:${model.modelId}`}>
                {model.providerName} · {model.label}
              </option>
            ))}
          </select>
        </SettingsRow>
        <SettingsRow title="推理强度" description="设置项目流程默认推理强度。">
          <div className="flex flex-wrap gap-2">
            {THINKING_LEVELS.map((level) => (
              <button
                className={settingsPill(runtime?.settings.defaultThinkingLevel === level)}
                key={level}
                type="button"
                onClick={() => onSetThinkingLevel(level)}
              >
                {labelForThinking(level)}
              </button>
            ))}
          </div>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="启用的模型" description="选择哪些模型出现在应用内模型选择器中。">
        <div className="flex items-center justify-between gap-6 px-[18px] py-3.5">
          {enabledAvailablePatterns.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {enabledAvailablePatterns.map((pattern) => (
                <span className={settingsPill(true)} key={pattern}>
                  {pattern}
                </span>
              ))}
            </div>
          ) : (
            <span className="text-[13px] italic text-[var(--muted-soft)]">
              {availableModels.length === 0
                ? "还没有可用的已连接模型。"
                : "当前没有启用可用模型。"}
            </span>
          )}
        </div>
        {allImplicitlyEnabled && availableModels.length > 0 ? (
          <div className="flex items-center justify-between gap-6 px-[18px] py-3.5">
            <span className="text-[13px] italic text-[var(--muted-soft)]">默认启用全部可用模型。</span>
          </div>
        ) : null}
        {!defaultIsEnabled && defaultProvider && defaultModelId ? (
          <div className="flex items-center justify-between gap-6 px-[18px] py-3.5">
            <span className="text-[13px] text-[var(--warning,#d97706)]">
              当前默认模型（{defaultProvider}:{defaultModelId}）未启用，请在上方选择新的默认模型。
            </span>
          </div>
        ) : null}
        <details className="border-t border-[#edf0f6] pt-3 dark:border-[var(--line)] [&_.settings-group_&]:border-t-0 [&_.settings-group_&]:px-[18px] [&_.settings-group_&]:py-3.5">
          <summary className="flex cursor-pointer items-center justify-between gap-3 text-[13px] font-semibold list-none text-[var(--text-strong)] [&::-webkit-details-marker]:hidden">
            <span>编辑启用模型</span>
            <span>{filteredScopedModels.length}</span>
          </summary>
          <div className="mt-3 grid gap-3">
            <input
              aria-label="搜索启用模型"
              className="w-full min-w-0 max-w-[420px] min-h-[40px] rounded-xl border border-[#d9e0ec] bg-white px-3 py-2.5 font-[inherit] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface)]"
              placeholder="搜索启用模型"
              value={scopedQuery}
              onChange={(event) => setScopedQuery(event.target.value)}
            />
            <div className="grid gap-2.5">
              {filteredScopedModels.map((model) => {
                const pattern = `${model.providerId}/${model.modelId}`;
                const enabled = activeScopedSet.has(pattern);
                const isLast = enabled && activeScopedPatterns.length <= 1;
                return (
                  <label
                    className="flex items-center gap-2.5 rounded-xl border border-[#e1e6ef] bg-[#f9fafc] px-3 py-[11px] text-sm text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface-muted)]"
                    key={pattern}
                  >
                    <input
                      checked={enabled}
                      disabled={isLast}
                      title={isLast ? "至少需要启用一个模型" : undefined}
                      type="checkbox"
                      onChange={(event) => togglePattern(pattern, event.target.checked)}
                    />
                    <span>
                      <strong>{model.providerName}</strong> · {model.label}
                      <span className="text-xs text-[var(--muted-soft)]"> · {pattern}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </details>
      </SettingsGroup>

      <SettingsGroup title="已连接模型" description="浏览当前已连接服务商返回的模型。需要使用的模型请先在上方启用。">
        <details className="border-t border-[#edf0f6] pt-3 dark:border-[var(--line)] [&_.settings-group_&]:border-t-0 [&_.settings-group_&]:px-[18px] [&_.settings-group_&]:py-3.5">
          <summary className="flex cursor-pointer items-center justify-between gap-3 text-[13px] font-semibold list-none text-[var(--text-strong)] [&::-webkit-details-marker]:hidden">
            <span>浏览已连接模型列表</span>
            <span>{filteredModels.length}</span>
          </summary>
          <div className="mt-3 grid gap-3">
            <input
              aria-label="搜索模型"
              className="w-full min-w-0 max-w-[420px] min-h-[40px] rounded-xl border border-[#d9e0ec] bg-white px-3 py-2.5 font-[inherit] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface)]"
              placeholder="搜索模型"
              value={modelQuery}
              onChange={(event) => setModelQuery(event.target.value)}
            />
            <div className="grid gap-2.5">
              {filteredModels.map((model) => {
                const pattern = `${model.providerId}/${model.modelId}`;
                const enabled = activeScopedSet.has(pattern);
                const isLast = enabled && activeScopedPatterns.length <= 1;
                return (
                  <div
                    className="grid gap-1 rounded-xl border border-[#e1e6ef] bg-[#f9fafc] px-3 py-[11px] text-left dark:border-[var(--line)] dark:bg-[var(--surface-muted)]"
                    key={`${model.providerId}:${model.modelId}`}
                  >
                    <span className="text-sm font-semibold text-[var(--text-strong)]">{model.providerName} · {model.label}</span>
                    <span className="text-xs text-[var(--muted-soft)]">
                      {model.providerId}:{model.modelId}
                      {model.reasoning ? " · 支持推理" : ""}
                      {model.supportsImages ? " · 支持图片" : ""}
                      {!model.available ? " · 未登录" : ""}
                    </span>
                    {model.available ? (
                      <label className="ml-auto inline-flex cursor-pointer items-center">
                        <input
                          checked={enabled}
                          disabled={isLast}
                          title={isLast ? "至少需要启用一个模型" : undefined}
                          type="checkbox"
                          onChange={(event) => togglePattern(pattern, event.target.checked)}
                        />
                        <span className="sr-only">启用</span>
                      </label>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        </details>
      </SettingsGroup>
    </>
  );
}
