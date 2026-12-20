import type { ReactNode } from "react";
import type { RuntimeSettingsSnapshot, RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import { cn } from "@/lib/utils";

export type SettingsSection = "appearance" | "general" | "providers" | "models" | "notifications";

export const THINKING_LEVELS: NonNullable<RuntimeSettingsSnapshot["defaultThinkingLevel"]>[] = [
  "low",
  "medium",
  "high",
  "xhigh",
];

export function settingsPill(active: boolean): string {
  return cn(
    "rounded-full border px-3 py-2 text-[13px] font-semibold",
    active
      ? "border-[#c3cad9] bg-[#eef1f8] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface-muted)]"
      : "border-[#dfe4ee] bg-white text-[var(--muted-strong)] hover:border-[#c3cad9] dark:border-[var(--line)] dark:bg-[var(--surface)]",
  );
}

export function labelForThinking(level: NonNullable<RuntimeSettingsSnapshot["defaultThinkingLevel"]>): string {
  const labels: Record<NonNullable<RuntimeSettingsSnapshot["defaultThinkingLevel"]>, string> = {
    off: "关闭",
    minimal: "极低",
    low: "低",
    medium: "中",
    high: "高",
    xhigh: "超高",
  };
  return labels[level];
}

export function sectionTitle(section: SettingsSection): string {
  switch (section) {
    case "appearance":
      return "外观主题";
    case "providers":
      return "模型配置";
    case "models":
      return "模型选择";
    case "notifications":
      return "通知";
    default:
      return "通用";
  }
}

export function sectionDescription(section: SettingsSection, workspaceName: string): string {
  switch (section) {
    case "appearance":
      return "选择浅色、深色或跟随系统的界面主题。";
    case "providers":
      return `为 ${workspaceName} 配置模型服务商、API Key 和 Base URL。`;
    case "models":
      return "选择默认模型，并控制哪些模型出现在选择器中。";
    case "notifications":
      return "管理系统通知权限和后台事件提醒。";
    default:
      return "管理应用范围、技能命令和终端等常用设置。";
  }
}

export function filterProviders(
  providers: readonly RuntimeSnapshot["providers"][number][],
  query: string,
): readonly RuntimeSnapshot["providers"][number][] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return providers;
  }
  return providers.filter((provider) =>
    [provider.id, provider.name, provider.authType].some((value) => value.toLowerCase().includes(normalized)),
  );
}

export function filterModels(
  models: readonly RuntimeSnapshot["models"][number][],
  query: string,
): readonly RuntimeSnapshot["models"][number][] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return models;
  }
  return models.filter((model) =>
    [model.providerId, model.providerName, model.modelId, model.label].some((value) =>
      value.toLowerCase().includes(normalized),
    ),
  );
}

/* ── Layout components ────────────────────────────────── */

const textInputClasses =
  "w-full min-w-0 max-w-[420px] min-h-[40px] rounded-xl border border-[#d9e0ec] bg-white px-3 py-2.5 font-[inherit] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface)]";

export function SettingsGroup({
  title,
  description,
  children,
}: {
  readonly title?: string;
  readonly description?: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="grid gap-2">
      {title ? <h3 className="text-base font-semibold text-inherit">{title}</h3> : null}
      {description ? <p className="text-[13px] text-[var(--muted-soft)]">{description}</p> : null}
      <div className="overflow-hidden rounded-[18px] border border-[#dfe4ee] bg-white dark:border-[var(--line)] dark:bg-[var(--surface)] [&>[class]]:border-t [&>[class]]:border-[#edf0f6] dark:[&>[class]]:border-[var(--line)] [&>:first-child]:border-t-0 [&>:first-child]:rounded-t-[18px] [&>:last-child]:rounded-b-[18px]">
        {children}
      </div>
    </div>
  );
}

export function SettingsRow({
  title,
  description,
  children,
}: {
  readonly title: string;
  readonly description?: string;
  readonly children?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-6 px-[18px] py-3.5">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{title}</div>
        {description ? <div className="text-[13px] leading-[1.4] text-[var(--muted-soft)]">{description}</div> : null}
      </div>
      {children ? <div className="shrink-0">{children}</div> : null}
    </div>
  );
}

export function SettingsInfoRow({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div className="flex items-center justify-between gap-6 px-[18px] py-3.5">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{label}</div>
      </div>
      <div className="shrink-0">
        <span className="text-[13px] text-[var(--muted-soft)]">{value}</span>
      </div>
    </div>
  );
}

export function ProviderRow({
  provider,
  onLoginProvider,
  onLogoutProvider,
  onConfigureApiKey,
}: {
  readonly provider: RuntimeSnapshot["providers"][number];
  readonly onLoginProvider: (providerId: string) => void;
  readonly onLogoutProvider: (providerId: string) => void;
  readonly onConfigureApiKey: (provider: RuntimeSnapshot["providers"][number]) => void;
}) {
  const action = resolveProviderAction(provider, onLoginProvider, onLogoutProvider, onConfigureApiKey);
  return (
    <div className="flex items-center justify-between gap-6 px-[18px] py-3.5">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{provider.name}</div>
        <div className="text-[13px] leading-[1.4] text-[var(--muted-soft)]">{describeProviderStatus(provider)}</div>
      </div>
      <div className="shrink-0">
        <button
          className="button button--secondary"
          disabled={action.disabled}
          type="button"
          onClick={action.onClick}
        >
          {action.label}
        </button>
      </div>
    </div>
  );
}

function describeProviderStatus(provider: RuntimeSnapshot["providers"][number]): string {
  switch (provider.authSource) {
    case "oauth":
      return "OAuth · 已连接";
    case "auth_file":
      return provider.baseUrl ? `API Key · 已连接 · ${provider.baseUrl}` : "API Key · 已连接";
    case "env":
      return "环境变量 · 已连接";
    case "external":
      return provider.hasAuth ? "外部配置 · 已连接" : "需要外部配置";
    default:
      if (provider.oauthSupported) {
        return "OAuth";
      }
      if (provider.apiKeySetupSupported) {
        return provider.baseUrl ? `API Key · ${provider.baseUrl}` : "API Key";
      }
      return provider.authType === "api_key" ? "API Key" : "内置";
  }
}

function resolveProviderAction(
  provider: RuntimeSnapshot["providers"][number],
  onLoginProvider: (providerId: string) => void,
  onLogoutProvider: (providerId: string) => void,
  onConfigureApiKey: (provider: RuntimeSnapshot["providers"][number]) => void,
): {
  readonly disabled: boolean;
  readonly label: string;
  readonly onClick?: () => void;
} {
  if (provider.authSource === "oauth") {
    return {
      disabled: false,
      label: "退出登录",
      onClick: () => onLogoutProvider(provider.id),
    };
  }

  if (provider.oauthSupported && provider.authSource === "none") {
    return {
      disabled: false,
      label: "登录",
      onClick: () => onLoginProvider(provider.id),
    };
  }

  if (provider.apiKeySetupSupported && (provider.authSource === "none" || provider.authSource === "auth_file")) {
    return {
      disabled: false,
      label: provider.authSource === "auth_file" ? "管理" : "设置 API Key",
      onClick: () => onConfigureApiKey(provider),
    };
  }

  return {
    disabled: true,
    label: provider.authSource === "env" || provider.authSource === "external" ? "由外部管理" : "外部配置",
  };
}
