import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  desktopShortcut,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

test("frameless chrome keeps sidebar toggle clickable and provider UI compact", async () => {
  test.setTimeout(60_000);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("window-chrome-provider-ui");
  await seedAgentDir(agentDir, {
    withOpenAiAuth: false,
    withDefaultModel: false,
    enabledModels: ["openai/gpt-5"],
  });

  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "foreground",
  });

  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);

    await expect(window.locator(".sidebar")).toBeVisible();
    await expect(window.locator(".sidebar__brand")).toContainText("本体AI建模");
    await expect(window.getByTestId("sidebar-toggle")).toHaveCount(0);
    await expect(window.getByRole("button", { name: "技能" })).toHaveCount(0);
    await expect(window.getByRole("button", { name: "扩展" })).toHaveCount(0);

    await window.getByRole("button", { name: "设置" }).click();
    await expect(window.getByTestId("settings-surface")).toBeVisible();
    await expect(window.locator(".sidebar__nav-item--active")).toContainText("设置");

    const platform = await window.evaluate(() => window.piApp?.platform);
    if (platform !== "darwin") {
      const titleBox = await window.locator(".topbar__title").boundingBox();
      const actionsBox = await window.locator(".topbar__actions").boundingBox();
      const controlsBox = await window.locator(".window-controls").boundingBox();
      expect(titleBox).not.toBeNull();
      expect(actionsBox).not.toBeNull();
      expect(controlsBox).not.toBeNull();
      expect((titleBox?.x ?? 0) + (titleBox?.width ?? 0)).toBeLessThanOrEqual((actionsBox?.x ?? 0) + 1);
      expect((actionsBox?.x ?? 0) + (actionsBox?.width ?? 0)).toBeLessThanOrEqual((controlsBox?.x ?? 0) + 1);
    }

    await window.getByRole("button", { name: "模型配置", exact: true }).click();
    await expect(window.locator(".view-header__title")).toHaveText("模型配置");
    await expect(window.locator(".settings-section__title", { hasText: "自定义配置" })).toBeVisible();

    const allProviders = window.locator(".settings-section", {
      has: window.locator(".settings-section__title", { hasText: "全部服务商" }),
    });
    await expect(allProviders.locator(".settings-disclosure")).not.toHaveAttribute("open", "");
    await expect(allProviders.getByLabel("搜索服务商")).toBeHidden();
  } finally {
    await harness.close();
  }
});
