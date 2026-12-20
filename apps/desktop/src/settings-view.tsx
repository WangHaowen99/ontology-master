import type { RuntimeSettingsSnapshot, RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type { ReactNode } from "react";
import type { ModelSettingsScopeMode, NotificationPreferences, WorkspaceRecord } from "./desktop-state";
import type { DesktopNotificationPermissionStatus } from "./ipc";
import { SettingsAppearanceSection } from "./settings-appearance-section";
import { SettingsGeneralSection } from "./settings-general-section";
import { SettingsModelsSection } from "./settings-models-section";
import { SettingsNotificationsSection } from "./settings-notifications-section";
import { SettingsProvidersSection } from "./settings-providers-section";
import { type SettingsSection, sectionTitle, sectionDescription } from "./settings-utils";
import { cn } from "@/lib/utils";

export type { SettingsSection } from "./settings-utils";

interface SettingsViewProps {
  readonly workspace?: WorkspaceRecord;
  readonly runtime?: RuntimeSnapshot;
  readonly section: SettingsSection;
  readonly notificationPreferences: NotificationPreferences;
  readonly notificationPermissionStatus: DesktopNotificationPermissionStatus;
  readonly notificationPermissionPending: boolean;
  readonly modelSettingsScopeMode: ModelSettingsScopeMode;
  readonly integratedTerminalShell: string;
  readonly themeMode: "system" | "light" | "dark";
  readonly navItems?: readonly { readonly id: SettingsSection; readonly label: string }[];
  readonly toolbar?: ReactNode;
  readonly onSelectSection?: (section: SettingsSection) => void;
  readonly onSetModelSettingsScopeMode: (mode: ModelSettingsScopeMode) => void;
  readonly onSetDefaultModel: (provider: string, modelId: string) => void;
  readonly onSetThinkingLevel: (thinkingLevel: RuntimeSettingsSnapshot["defaultThinkingLevel"]) => void;
  readonly onToggleSkillCommands: (enabled: boolean) => void;
  readonly onSetScopedModelPatterns: (patterns: readonly string[]) => void;
  readonly onLoginProvider: (providerId: string) => void;
  readonly onLogoutProvider: (providerId: string) => void;
  readonly onSetProviderApiKey: (
    providerId: string,
    apiKey: string,
    baseUrl?: string,
  ) => Promise<string | undefined>;
  readonly onSetProviderBaseUrl: (providerId: string, baseUrl: string) => Promise<string | undefined>;
  readonly onRemoveProviderApiKey: (providerId: string) => Promise<string | undefined>;
  readonly onSetNotificationPreferences: (preferences: Partial<NotificationPreferences>) => void;
  readonly onSetIntegratedTerminalShell: (shellPath: string) => void;
  readonly onRequestNotificationPermission: () => void;
  readonly onOpenSystemNotificationSettings: () => void;
  readonly onSetThemeMode: (mode: "system" | "light" | "dark") => void;
}

export function SettingsView({
  workspace,
  runtime,
  section,
  notificationPreferences,
  notificationPermissionStatus,
  notificationPermissionPending,
  modelSettingsScopeMode,
  integratedTerminalShell,
  themeMode,
  navItems,
  toolbar,
  onSelectSection,
  onSetModelSettingsScopeMode,
  onSetDefaultModel,
  onSetThinkingLevel,
  onToggleSkillCommands,
  onSetScopedModelPatterns,
  onLoginProvider,
  onLogoutProvider,
  onSetProviderApiKey,
  onSetProviderBaseUrl,
  onRemoveProviderApiKey,
  onSetNotificationPreferences,
  onSetIntegratedTerminalShell,
  onRequestNotificationPermission,
  onOpenSystemNotificationSettings,
  onSetThemeMode,
}: SettingsViewProps) {
  if (!workspace && section !== "general" && section !== "notifications" && section !== "appearance") {
    return (
      <section className="overflow-auto px-7 pt-5 pb-0">
        <div className="mx-auto grid w-full max-w-[760px] gap-2">
          <div className="text-xs font-medium uppercase tracking-wide text-[var(--muted-subtle)]">设置</div>
          <h1 className="text-xl font-semibold text-[var(--text-strong)]">请选择工作区</h1>
          <p className="text-sm text-[var(--muted)]">模型服务商和技能设置需要先选择一个工作区。</p>
        </div>
      </section>
    );
  }

  return (
    <section className="overflow-auto px-7 pt-5 pb-0" data-testid="settings-surface">
      <div className="mx-auto w-full max-w-[1120px] pb-6">
        <header className="mb-4 flex items-start justify-between gap-4">
          <div>
            <div className="text-xs font-medium uppercase tracking-wide text-[var(--muted-subtle)]">设置</div>
            <h1 className="mt-1 text-[26px] font-semibold tracking-tight text-[var(--text-strong)]">{sectionTitle(section)}</h1>
            <p className="mt-2 max-w-[640px] text-sm leading-relaxed text-[var(--muted-strong)]">
              {sectionDescription(section, workspace?.name ?? "this workspace")}
            </p>
          </div>
        </header>

        {navItems && onSelectSection ? (
          <nav className="mb-4 flex flex-wrap gap-2" aria-label="设置分区">
            {navItems.map((item) => (
              <button
                key={item.id}
                className={cn(
                  "min-h-[34px] rounded-[10px] border px-3 py-1.5 text-[13px] font-medium transition-colors",
                  section === item.id
                    ? "border-[#e1e5ee] bg-[#eef1f6] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-white/[0.06]"
                    : "border-[#dfe4ee] bg-white text-[var(--muted-strong)] hover:bg-[#eef1f6] hover:text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface)] dark:hover:bg-white/[0.06]",
                )}
                type="button"
                onClick={() => onSelectSection(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>
        ) : null}

        {toolbar}

        <div className="grid gap-6">
          {section === "appearance" ? (
            <SettingsAppearanceSection
              themeMode={themeMode}
              onSetThemeMode={onSetThemeMode}
            />
          ) : null}

          {section === "general" ? (
            <SettingsGeneralSection
              runtime={runtime}
              modelSettingsScopeMode={modelSettingsScopeMode}
              integratedTerminalShell={integratedTerminalShell}
              onSetModelSettingsScopeMode={onSetModelSettingsScopeMode}
              onSetIntegratedTerminalShell={onSetIntegratedTerminalShell}
              onToggleSkillCommands={onToggleSkillCommands}
            />
          ) : null}

          {section === "providers" ? (
            <SettingsProvidersSection
              runtime={runtime}
              onLoginProvider={onLoginProvider}
              onLogoutProvider={onLogoutProvider}
              onSetProviderApiKey={onSetProviderApiKey}
              onSetProviderBaseUrl={onSetProviderBaseUrl}
              onRemoveProviderApiKey={onRemoveProviderApiKey}
            />
          ) : null}

          {section === "models" ? (
            <SettingsModelsSection
              runtime={runtime}
              onSetDefaultModel={onSetDefaultModel}
              onSetScopedModelPatterns={onSetScopedModelPatterns}
              onSetThinkingLevel={onSetThinkingLevel}
            />
          ) : null}

          {section === "notifications" ? (
            <SettingsNotificationsSection
              notificationPreferences={notificationPreferences}
              notificationPermissionStatus={notificationPermissionStatus}
              notificationPermissionPending={notificationPermissionPending}
              onSetNotificationPreferences={onSetNotificationPreferences}
              onRequestNotificationPermission={onRequestNotificationPermission}
              onOpenSystemNotificationSettings={onOpenSystemNotificationSettings}
            />
          ) : null}
        </div>
      </div>
    </section>
  );
}
