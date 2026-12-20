import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { SessionDriverEvent, SessionRef, WorkspaceRef } from "@pi-gui/session-driver";
import {
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

test("ontology modeling runs data precheck before ontology-json extraction", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("ontology-modeling-json");
  const csvPath = join(workspacePath, "customers.csv");
  await seedAgentDir(agentDir);
  await writeFile(csvPath, "customer_id,name,order_id\n1,Alice,O-100\n", "utf8");

  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);

    await window.locator(".data-import-dropzone input[type='file']").setInputFiles(csvPath);
    await expect(window.locator(".data-import-source__name", { hasText: "customers.csv" })).toBeVisible();

    await window.locator(".data-import-send-to-modeler").click();
    const precheckSessionRef = await waitForOntologyPrecheckSession(window);
    const precheckWorkspace = await workspaceRefForSession(window, precheckSessionRef);
    await emitOntologyPrecheckResult(harness, precheckSessionRef, precheckWorkspace);

    await expect(window.locator(".ontology-precheck-panel")).toContainText("88");
    await expect(window.locator(".ontology-direction-option", { hasText: "Customer order modeling" })).toBeVisible();
    await expect(window.locator(".ontology-precheck-submit")).toBeEnabled();
    await window.locator(".ontology-precheck-submit").click();
    await expect(window.locator(".ontology-precheck-panel")).toHaveCount(0);
    await answerOntologyInterview(window);
    await expect(window.locator(".ontology-interview-panel")).toHaveCount(0);

    const sessionRef = await waitForOntologyModelingSession(window);
    const workspace = await workspaceRefForSession(window, sessionRef);
    await emitOntologyToolActivities(harness, sessionRef, csvPath);
    await emitOntologyAgentResult(harness, sessionRef, workspace);

    await expect
      .poll(async () => (await window.evaluate(() => window.piApp?.getOntologyState()))?.modelingStatus, {
        timeout: 15_000,
      })
      .toBe("completed");
    await expect(window.locator(".ontology-modeler-alert--success")).toContainText("AI建模师");
    await expect(window.locator(".ontology-message-document")).toContainText("AI建模师输出文档");
    await expect(window.locator(".ontology-message-document")).toContainText("双击打开");
    await expect(window.locator("body")).not.toContainText("正在调用工具：read");
    await expect(window.locator("body")).toContainText("AI建模专家正在阅读");
    await expect(window.locator("body")).toContainText("AI建模专家执行");
    await expect(window.locator(".ontology-tree__item", { hasText: "Customer" })).toBeVisible();
    await expect(window.locator(".ontology-modeler-alert--error")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

async function answerOntologyInterview(window: Page): Promise<void> {
  await expect(window.locator(".ontology-interview-panel")).toBeVisible();
  for (let index = 0; index < 8; index += 1) {
    const panel = window.locator(".ontology-interview-panel");
    if (await panel.count() === 0) {
      return;
    }
    const firstOption = panel.locator(".ontology-interview-option input").first();
    await expect(firstOption).toBeVisible();
    await firstOption.check();
    await panel.locator(".ontology-interview-note").fill(`Confirmed interview answer ${index + 1}`);
    await expect(panel.locator(".ontology-interview-submit")).toBeEnabled();
    await panel.locator(".ontology-interview-submit").click();
  }
  throw new Error("Ontology interview did not complete");
}

async function waitForOntologyPrecheckSession(window: Page): Promise<SessionRef> {
  await expect
    .poll(async () => {
      const state = await window.evaluate(() => window.piApp?.getOntologyState());
      return state?.precheckSessionRef?.sessionId ?? null;
    }, { timeout: 15_000 })
    .not.toBeNull();

  const state = await window.evaluate(() => window.piApp?.getOntologyState());
  if (!state?.precheckSessionRef) {
    throw new Error("Expected ontology precheck session ref");
  }
  return state.precheckSessionRef;
}

async function waitForOntologyModelingSession(window: Page): Promise<SessionRef> {
  await expect
    .poll(async () => {
      const state = await window.evaluate(() => window.piApp?.getOntologyState());
      return state?.modelingSessionRef?.sessionId ?? null;
    }, { timeout: 15_000 })
    .not.toBeNull();

  const state = await window.evaluate(() => window.piApp?.getOntologyState());
  if (!state?.modelingSessionRef) {
    throw new Error("Expected ontology modeling session ref");
  }
  return state.modelingSessionRef;
}

async function workspaceRefForSession(
  window: Parameters<typeof getDesktopState>[0],
  sessionRef: SessionRef,
): Promise<WorkspaceRef> {
  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) => entry.id === sessionRef.workspaceId);
  if (!workspace) {
    throw new Error(`Expected workspace for ontology session ${sessionRef.workspaceId}`);
  }
  return {
    workspaceId: workspace.id,
    path: workspace.path,
    displayName: workspace.name,
  };
}

async function emitOntologyPrecheckResult(
  harness: Awaited<ReturnType<typeof launchDesktop>>,
  sessionRef: SessionRef,
  workspace: WorkspaceRef,
): Promise<void> {
  const text = [
    "Data precheck complete.",
    "```precheck-json",
    "{",
    '  "summary": "Customers and orders are present with stable IDs and a clear transaction clue.",',
    '  "qualityScore": 88,',
    '  "qualityFindings": ["customer_id is present", "order_id links customers to orders"],',
    '  "qualityRisks": ["Only one sample row is available"],',
    '  "recommendations": ["Confirm customer_id and order_id cardinality"],',
    '  "modelingDirections": [',
    '    { "id": "customer-order", "title": "Customer order modeling", "description": "Model customers, orders, and order placement relations.", "rationale": "customer_id and order_id appear in the imported data" },',
    '    { "id": "customer-profile", "title": "Customer profile modeling", "description": "Model customer identity and profile attributes.", "rationale": "name appears with customer_id" }',
    "  ]",
    "}",
    "```",
  ].join("\n");
  await emitAssistantRun(harness, sessionRef, workspace, "ontology-precheck-run", text, "precheck-json");
}

async function emitOntologyToolActivities(
  harness: Awaited<ReturnType<typeof launchDesktop>>,
  sessionRef: SessionRef,
  csvPath: string,
): Promise<void> {
  const timestamp = new Date().toISOString();
  const readEvent: Extract<SessionDriverEvent, { type: "toolStarted" }> = {
    type: "toolStarted",
    sessionRef,
    timestamp,
    runId: "ontology-tool-read-run",
    toolName: "read",
    callId: "read-source",
    input: { path: csvPath },
  };
  await emitTestSessionEvent(harness, readEvent);

  const bashEvent: Extract<SessionDriverEvent, { type: "toolStarted" }> = {
    type: "toolStarted",
    sessionRef,
    timestamp,
    runId: "ontology-tool-bash-run",
    toolName: "bash",
    callId: "bash-inspect",
    input: { command: "python inspect_ontology.py" },
  };
  await emitTestSessionEvent(harness, bashEvent);
}

async function emitOntologyAgentResult(
  harness: Awaited<ReturnType<typeof launchDesktop>>,
  sessionRef: SessionRef,
  workspace: WorkspaceRef,
): Promise<void> {
  const text = [
    "Ontology extraction complete.",
    ...Array.from({ length: 24 }, (_, index) => `Long modeling design note ${index + 1}: keep the generated ontology explanation in an external document.`),
    "```ontology-json",
    "{",
    "  title: 'Customer order ontology',",
    "  iri: 'http://example.org/customer-order',",
    "  classes: [",
    "    { name: 'Customer', label: 'Customer', description: 'A buyer of goods or services', },",
    "    { name: 'Order', label: 'Order', description: 'A transaction initiated by a customer' },",
    "  ],",
    "  objectProperties: [",
    "    { name: 'placesOrder', label: 'places order', domain: 'Customer', range: 'Order', },",
    "  ],",
    "  dataProperties: [",
    "    { name: 'hasName', label: 'name', domain: 'Customer', range: 'xsd:string' },",
    "  ],",
    "  individuals: [],",
    "  competencyQuestions: [",
    "    { question: 'Which orders belong to a customer?', expectedAnswerType: 'Order' },",
    "  ],",
    "  // AI modeler often emits this shape while drafting",
    "  notes: [],",
    "}",
    "```",
  ].join("\n");
  await emitAssistantRun(harness, sessionRef, workspace, "ontology-json-drift-run", text, "ontology-json");
}

async function emitAssistantRun(
  harness: Awaited<ReturnType<typeof launchDesktop>>,
  sessionRef: SessionRef,
  workspace: WorkspaceRef,
  runId: string,
  text: string,
  preview: string,
): Promise<void> {
  const timestamp = new Date().toISOString();
  const delta: Extract<SessionDriverEvent, { type: "assistantDelta" }> = {
    type: "assistantDelta",
    sessionRef,
    timestamp,
    runId,
    text,
  };
  await emitTestSessionEvent(harness, delta);

  const completedAt = new Date(Date.now() + 1_000).toISOString();
  const completion: Extract<SessionDriverEvent, { type: "runCompleted" }> = {
    type: "runCompleted",
    sessionRef,
    timestamp: completedAt,
    runId,
    snapshot: {
      ref: sessionRef,
      workspace,
      title: "ontology",
      status: "idle",
      updatedAt: completedAt,
      preview,
    },
  };
  await emitTestSessionEvent(harness, completion);
}
