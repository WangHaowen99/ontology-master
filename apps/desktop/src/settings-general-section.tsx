import { useEffect, useState } from "react";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type { ModelSettingsScopeMode } from "./desktop-state";
import { SettingsGroup, SettingsInfoRow, SettingsRow, settingsPill } from "./settings-utils";

interface SettingsGeneralSectionProps {
  readonly runtime?: RuntimeSnapshot;
  readonly modelSettingsScopeMode: ModelSettingsScopeMode;
  readonly integratedTerminalShell: string;
  readonly onSetModelSettingsScopeMode: (mode: ModelSettingsScopeMode) => void;
  readonly onSetIntegratedTerminalShell: (shellPath: string) => void;
  readonly onToggleSkillCommands: (enabled: boolean) => void;
}

export function SettingsGeneralSection({
  runtime,
  modelSettingsScopeMode,
  integratedTerminalShell,
  onSetModelSettingsScopeMode,
  onSetIntegratedTerminalShell,
  onToggleSkillCommands,
}: SettingsGeneralSectionProps) {
  const connectedCount = runtime?.providers.filter((p) => p.hasAuth).length ?? 0;
  const [terminalShellDraft, setTerminalShellDraft] = useState(integratedTerminalShell);

  useEffect(() => {
    setTerminalShellDraft(integratedTerminalShell);
  }, [integratedTerminalShell]);

  const commitTerminalShellDraft = () => {
    if (terminalShellDraft !== integratedTerminalShell) {
      onSetIntegratedTerminalShell(terminalShellDraft);
    }
  };

  return (
    <>
      <SettingsGroup title="通用">
        <SettingsInfoRow
          label="已连接服务商"
          value={connectedCount > 0 ? String(connectedCount) : "无"}
        />
        <SettingsInfoRow label="已发现技能" value={String(runtime?.skills.length ?? 0)} />
        <SettingsRow title="模型设置范围" description="选择默认模型设置是全局生效，还是按仓库分别生效。">
          <div className="flex flex-wrap gap-2">
            <button
              className={settingsPill(modelSettingsScopeMode === "app-global")}
              type="button"
              aria-pressed={modelSettingsScopeMode === "app-global"}
              onClick={() => onSetModelSettingsScopeMode("app-global")}
            >
              应用全局
            </button>
            <button
              className={settingsPill(modelSettingsScopeMode === "per-repo")}
              type="button"
              aria-pressed={modelSettingsScopeMode === "per-repo"}
              onClick={() => onSetModelSettingsScopeMode("per-repo")}
            >
              按仓库
            </button>
          </div>
        </SettingsRow>
        <SettingsRow title="启用技能斜杠命令" description="在输入框中保留 skill 相关斜杠命令。">
          <input
            aria-label="启用技能斜杠命令"
            checked={runtime?.settings.enableSkillCommands ?? true}
            type="checkbox"
            onChange={(event) => onToggleSkillCommands(event.target.checked)}
          />
        </SettingsRow>
        <SettingsRow title="集成终端 Shell" description="留空时使用系统默认登录 Shell。">
          <input
            aria-label="集成终端 Shell"
            className="w-full min-w-0 max-w-[420px] min-h-[40px] rounded-xl border border-[#d9e0ec] bg-white px-3 py-2.5 font-[inherit] text-[var(--text-strong)] dark:border-[var(--line)] dark:bg-[var(--surface)]"
            placeholder="/bin/zsh"
            spellCheck={false}
            type="text"
            value={terminalShellDraft}
            onBlur={commitTerminalShellDraft}
            onChange={(event) => setTerminalShellDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.currentTarget.blur();
              }
            }}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="快捷键">
        <SettingsInfoRow label="打开项目流程" value="Cmd+Shift+O" />
        <SettingsInfoRow label="打开设置" value="Cmd+," />
        <SettingsInfoRow label="切换终端" value="Cmd+J" />
        <SettingsInfoRow label="新建终端标签" value="Cmd+T" />
        <SettingsInfoRow label="发送消息" value="Enter" />
        <SettingsInfoRow label="换行" value="Shift+Enter" />
      </SettingsGroup>
    </>
  );
}
