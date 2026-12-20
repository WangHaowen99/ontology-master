import { useEffect, useState } from "react";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import { filterProviders, ProviderRow, SettingsGroup } from "./settings-utils";

const FEATURED_PROVIDER_IDS = [
  "openai",
  "anthropic",
  "google",
  "openrouter",
  "xai",
  "zai",
  "azure-openai-responses",
];

interface SettingsProvidersSectionProps {
  readonly runtime?: RuntimeSnapshot;
  readonly onLoginProvider: (providerId: string) => void;
  readonly onLogoutProvider: (providerId: string) => void;
  readonly onSetProviderApiKey: (
    providerId: string,
    apiKey: string,
    baseUrl?: string,
  ) => Promise<string | undefined>;
  readonly onSetProviderBaseUrl: (providerId: string, baseUrl: string) => Promise<string | undefined>;
  readonly onRemoveProviderApiKey: (providerId: string) => Promise<string | undefined>;
}

export function SettingsProvidersSection({
  runtime,
  onLoginProvider,
  onLogoutProvider,
  onSetProviderApiKey,
  onSetProviderBaseUrl,
  onRemoveProviderApiKey,
}: SettingsProvidersSectionProps) {
  const [providerQuery, setProviderQuery] = useState("");
  const [apiKeyProviderId, setApiKeyProviderId] = useState<string | undefined>();
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const [baseUrlDraft, setBaseUrlDraft] = useState("");
  const [apiKeyError, setApiKeyError] = useState<string | undefined>();
  const [apiKeyPending, setApiKeyPending] = useState(false);
  const [customProviderId, setCustomProviderId] = useState("openai");
  const [customApiKeyDraft, setCustomApiKeyDraft] = useState("");
  const [customBaseUrlDraft, setCustomBaseUrlDraft] = useState("");
  const [customError, setCustomError] = useState<string | undefined>();
  const [customPending, setCustomPending] = useState(false);

  const providers = runtime?.providers ?? [];
  const connectedProviders = providers.filter((p) => p.hasAuth);
  const filteredProviders = filterProviders(providers, providerQuery);
  const apiKeyProvider = apiKeyProviderId ? providers.find((provider) => provider.id === apiKeyProviderId) : undefined;
  const customConfigurableProviders = providers.filter((provider) => provider.apiKeySetupSupported);
  const trimmedCustomProviderId = customProviderId.trim();
  const selectedCustomProvider = providers.find((provider) => provider.id === trimmedCustomProviderId);
  const connectedProviderIds = new Set(connectedProviders.map((provider) => provider.id));
  const featuredProviders = providers
    .filter((provider) => !connectedProviderIds.has(provider.id))
    .filter((provider) => FEATURED_PROVIDER_IDS.includes(provider.id) || provider.oauthSupported)
    .slice(0, 7);
  const canSaveCustomConfig =
    trimmedCustomProviderId.length > 0 &&
    (customApiKeyDraft.trim().length > 0 || customBaseUrlDraft.trim().length > 0) &&
    (selectedCustomProvider?.apiKeySetupSupported || customBaseUrlDraft.trim().length > 0);

  useEffect(() => {
    setApiKeyDraft("");
    setBaseUrlDraft(apiKeyProvider?.baseUrl ?? "");
    setApiKeyError(undefined);
    setApiKeyPending(false);
  }, [apiKeyProvider?.baseUrl, apiKeyProviderId]);

  useEffect(() => {
    if (customConfigurableProviders.length === 0) {
      return;
    }
    if (!customProviderId.trim()) {
      setCustomProviderId(
        customConfigurableProviders.find((provider) => provider.id === "openai")?.id ??
          customConfigurableProviders[0]?.id ??
          "openai",
      );
    }
  }, [customConfigurableProviders, customProviderId]);

  const closeApiKeyDialog = () => {
    if (apiKeyPending) {
      return;
    }
    setApiKeyProviderId(undefined);
  };

  const handleSaveApiKey = async () => {
    if (!apiKeyProvider) {
      return;
    }
    setApiKeyPending(true);
    setApiKeyError(undefined);
    const trimmedBaseUrl = baseUrlDraft.trim();
    const trimmedApiKey = apiKeyDraft.trim();
    const nextError = trimmedApiKey
      ? await onSetProviderApiKey(apiKeyProvider.id, trimmedApiKey, trimmedBaseUrl)
      : await onSetProviderBaseUrl(apiKeyProvider.id, trimmedBaseUrl);
    if (nextError) {
      setApiKeyPending(false);
      setApiKeyError(nextError);
      return;
    }
    setApiKeyProviderId(undefined);
  };

  const handleRemoveApiKey = async () => {
    if (!apiKeyProvider) {
      return;
    }
    setApiKeyPending(true);
    setApiKeyError(undefined);
    const nextError = await onRemoveProviderApiKey(apiKeyProvider.id);
    if (nextError) {
      setApiKeyPending(false);
      setApiKeyError(nextError);
      return;
    }
    setApiKeyProviderId(undefined);
  };

  const handleSaveCustomConfig = async () => {
    const providerId = trimmedCustomProviderId;
    if (!providerId || !canSaveCustomConfig) {
      return;
    }

    setCustomPending(true);
    setCustomError(undefined);
    const trimmedBaseUrl = customBaseUrlDraft.trim();
    const trimmedApiKey = customApiKeyDraft.trim();
    const nextError = trimmedApiKey
      ? await onSetProviderApiKey(providerId, trimmedApiKey, trimmedBaseUrl)
      : await onSetProviderBaseUrl(providerId, trimmedBaseUrl);
    if (nextError) {
      setCustomPending(false);
      setCustomError(nextError);
      return;
    }

    setCustomPending(false);
    setCustomApiKeyDraft("");
  };

  return (
    <>
      <SettingsGroup title="已连接" description="已连接的服务商会优先用于模型选择。">
        {connectedProviders.length > 0 ? (
          connectedProviders.map((provider) => (
            <ProviderRow
              key={provider.id}
              provider={provider}
              onLoginProvider={onLoginProvider}
              onLogoutProvider={onLogoutProvider}
              onConfigureApiKey={(entry) => setApiKeyProviderId(entry.id)}
            />
          ))
        ) : (
          <div className="flex items-center justify-between gap-6 px-[18px] py-3.5">
            <span className="text-[13px] leading-[1.4] text-[var(--muted-soft)]">还没有连接模型服务商。</span>
          </div>
        )}
      </SettingsGroup>

      <SettingsGroup title="自定义配置" description="为 OpenAI 兼容或可配置的服务商保存 API Key 和 Base URL。">
        <div className="grid gap-3 px-[18px] py-3.5">
          <div className="grid grid-cols-[minmax(160px,0.75fr)_minmax(220px,1fr)_minmax(180px,0.9fr)] gap-3 max-[980px]:grid-cols-1">
            <label className="grid min-w-0 gap-1.5 text-xs font-semibold text-[var(--muted-soft)]">
              <span>Provider ID</span>
              <input
                className="w-full min-w-0 max-w-[420px] min-h-[40px] rounded-xl border border-[#d9e0ec] bg-white px-3 py-2.5 font-[inherit] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface)]"
                disabled={customPending}
                placeholder="openai"
                value={customProviderId}
                onChange={(event) => setCustomProviderId(event.target.value)}
              />
            </label>
            <label className="grid min-w-0 gap-1.5 text-xs font-semibold text-[var(--muted-soft)]">
              <span>Base URL</span>
              <input
                className="w-full min-w-0 max-w-[420px] min-h-[40px] rounded-xl border border-[#d9e0ec] bg-white px-3 py-2.5 font-[inherit] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface)]"
                disabled={customPending}
                placeholder="https://api.openai.com/v1"
                type="url"
                value={customBaseUrlDraft}
                onChange={(event) => setCustomBaseUrlDraft(event.target.value)}
              />
            </label>
            <label className="grid min-w-0 gap-1.5 text-xs font-semibold text-[var(--muted-soft)]">
              <span>API Key</span>
              <input
                className="w-full min-w-0 max-w-[420px] min-h-[40px] rounded-xl border border-[#d9e0ec] bg-white px-3 py-2.5 font-[inherit] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface)]"
                disabled={customPending}
                placeholder="sk-..."
                type="password"
                value={customApiKeyDraft}
                onChange={(event) => setCustomApiKeyDraft(event.target.value)}
              />
            </label>
          </div>
          {!selectedCustomProvider?.apiKeySetupSupported && customApiKeyDraft.trim() && !customBaseUrlDraft.trim() ? (
            <div className="text-[13px] text-[var(--warning,#d97706)]">自定义 Provider ID 需要同时填写 Base URL，才能保存 API Key。</div>
          ) : null}
          {customError ? <div className="text-[13px] text-[var(--warning,#d97706)]">{customError}</div> : null}
          <div className="flex justify-end">
            <button
              className="button"
              disabled={customPending || !canSaveCustomConfig}
              type="button"
              onClick={() => void handleSaveCustomConfig()}
            >
              保存自定义配置
            </button>
          </div>
        </div>
      </SettingsGroup>

      <SettingsGroup title="常用服务商" description="默认只展示少量常用入口，完整列表在下方折叠查看。">
        {featuredProviders.length > 0 ? (
          featuredProviders.map((provider) => (
            <ProviderRow
              key={provider.id}
              provider={provider}
              onLoginProvider={onLoginProvider}
              onLogoutProvider={onLogoutProvider}
              onConfigureApiKey={(entry) => setApiKeyProviderId(entry.id)}
            />
          ))
        ) : (
          <div className="flex items-center justify-between gap-6 px-[18px] py-3.5">
            <span className="text-[13px] leading-[1.4] text-[var(--muted-soft)]">暂无常用服务商。</span>
          </div>
        )}
      </SettingsGroup>

      <SettingsGroup title="全部服务商" description="查看可用模型服务商，并配置 API Key 或 Base URL。">
        <details className="border-t border-[#edf0f6] pt-3 dark:border-[var(--line)] [&_.settings-group_&]:border-t-0 [&_.settings-group_&]:px-[18px] [&_.settings-group_&]:py-3.5">
          <summary className="flex cursor-pointer items-center justify-between gap-3 text-[13px] font-semibold list-none text-[var(--text-strong)] [&::-webkit-details-marker]:hidden">
            <span>浏览全部服务商</span>
            <span>{filteredProviders.length}</span>
          </summary>
          <div className="mt-3 grid gap-3">
            <input
              aria-label="搜索服务商"
              className="w-full min-w-0 max-w-[420px] min-h-[40px] rounded-xl border border-[#d9e0ec] bg-white px-3 py-2.5 font-[inherit] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface)]"
              placeholder="搜索服务商"
              value={providerQuery}
              onChange={(event) => setProviderQuery(event.target.value)}
            />
            <div className="grid gap-2.5">
              {filteredProviders.map((provider) => (
                <ProviderRow
                  key={provider.id}
                  provider={provider}
                  onLoginProvider={onLoginProvider}
                  onLogoutProvider={onLogoutProvider}
                  onConfigureApiKey={(entry) => setApiKeyProviderId(entry.id)}
                />
              ))}
            </div>
          </div>
        </details>
      </SettingsGroup>

      {apiKeyProvider ? (
        <ProviderApiKeyDialog
          provider={apiKeyProvider}
          draft={apiKeyDraft}
          baseUrlDraft={baseUrlDraft}
          error={apiKeyError}
          pending={apiKeyPending}
          onChangeDraft={setApiKeyDraft}
          onChangeBaseUrl={setBaseUrlDraft}
          onClose={closeApiKeyDialog}
          onRemove={apiKeyProvider.authSource === "auth_file" ? handleRemoveApiKey : undefined}
          onSave={handleSaveApiKey}
        />
      ) : null}
    </>
  );
}

function ProviderApiKeyDialog({
  provider,
  draft,
  baseUrlDraft,
  error,
  pending,
  onChangeDraft,
  onChangeBaseUrl,
  onClose,
  onRemove,
  onSave,
}: {
  readonly provider: RuntimeSnapshot["providers"][number];
  readonly draft: string;
  readonly baseUrlDraft: string;
  readonly error?: string;
  readonly pending: boolean;
  readonly onChangeDraft: (value: string) => void;
  readonly onChangeBaseUrl: (value: string) => void;
  readonly onClose: () => void;
  readonly onRemove?: () => Promise<void>;
  readonly onSave: () => Promise<void>;
}) {
  const title = provider.authSource === "auth_file" ? "管理模型服务商" : "设置模型服务商";
  const body =
    provider.authSource === "auth_file"
      ? `更新 ${provider.name} 的 API Key 或 Base URL。`
      : `为 ${provider.name} 本地保存 API Key，并可按需设置 Base URL。`;

  return (
    <div className="fixed inset-0 z-30 grid place-items-center bg-[rgba(24,31,44,0.26)] p-6 backdrop-blur-[6px]">
      <div
        className="grid w-full min-w-0 max-w-[560px] gap-3.5 rounded-[22px] border border-[#dfe4ee] bg-white p-[22px] shadow-[0_28px_80px_rgba(22,29,41,0.16)] dark:border-[var(--line)] dark:bg-[var(--surface)]"
        data-testid="provider-api-key-dialog"
      >
        <div className="text-xl font-semibold text-[var(--text-strong)]">{title}</div>
        <p className="m-0 text-sm leading-[1.65] text-[var(--muted-strong)]">{body}</p>
        <input
          aria-label={`${provider.name} API Key`}
          autoFocus
          className="w-full min-w-0 max-w-[420px] min-h-[40px] rounded-xl border border-[#d9e0ec] bg-white px-3 py-2.5 font-[inherit] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface)]"
          disabled={pending}
          placeholder="输入 API Key"
          type="password"
          value={draft}
          onChange={(event) => onChangeDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              onClose();
              return;
            }
            if (event.key === "Enter" && (draft.trim() || baseUrlDraft.trim())) {
              event.preventDefault();
              void onSave();
            }
          }}
        />
        <input
          aria-label={`${provider.name} Base URL`}
          className="w-full min-w-0 max-w-[420px] min-h-[40px] rounded-xl border border-[#d9e0ec] bg-white px-3 py-2.5 font-[inherit] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface)]"
          disabled={pending}
          placeholder="Base URL，例如 https://api.openai.com/v1"
          type="url"
          value={baseUrlDraft}
          onChange={(event) => onChangeBaseUrl(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              onClose();
              return;
            }
            if (event.key === "Enter" && (draft.trim() || baseUrlDraft.trim())) {
              event.preventDefault();
              void onSave();
            }
          }}
        />
        {error ? <p className="m-0 text-sm leading-[1.65] text-[var(--warning,#d97706)]">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <button className="button button--secondary" disabled={pending} type="button" onClick={onClose}>
            取消
          </button>
          {onRemove ? (
            <button className="button button--secondary" disabled={pending} type="button" onClick={() => void onRemove()}>
              移除已保存 Key
            </button>
          ) : null}
          <button
            className="button"
            disabled={pending || (draft.trim().length === 0 && baseUrlDraft.trim().length === 0)}
            type="button"
            onClick={() => void onSave()}
          >
            保存配置
          </button>
        </div>
      </div>
    </div>
  );
}
