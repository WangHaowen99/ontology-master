import { shell } from "electron";
import { basename, extname, join } from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import {
  buildPiAgentDataPrecheckPrompt,
  buildPiAgentModelingPrompt,
  convertProtocolResultToOntology,
  extractOntologyJsonBlock,
  extractPrecheckJsonBlock,
  parseOntologyJsonBlock,
  parsePrecheckJsonBlock,
  type PiAgentModelingPromptSource,
  type PiAgentPrecheckDirectionJson,
} from "@om/modeler";
import { validateOntology, type IngestedSchema, type OntologyModel, type ValidationResult } from "@om/ontology";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import type { SessionTranscriptMessage } from "@pi-gui/pi-sdk-driver";
import type { AppStoreInternals } from "./app-store-internals";
import {
  createEmptyOntologyInterviewState,
  createEmptyOntologyWorkbenchState,
  getReadySelectedSourceIds,
  ONTOLOGY_PHASE_LABELS,
  ONTOLOGY_PHASE_ORDER,
  type ImportedOntologySource,
  type OntologyDatabaseConnectionInput,
  type OntologyExportFormat,
  type OntologyExportSummary,
  type OntologyImportFileInput,
  type OntologyInterviewAnswer,
  type OntologyInterviewQuestion,
  type OntologyMessageDocument,
  type OntologyModelingDirection,
  type OntologyPhaseId,
  type OntologyPhaseRun,
  type OntologySourceKind,
  type OntologyWorkbenchMessage,
  type OntologyWorkbenchState,
} from "../src/ontology-workbench-state";

type OntologyStateListener = (state: OntologyWorkbenchState) => void;

const MODELING_SESSION_TITLE = "本体建模";
const DATA_PRECHECK_SESSION_TITLE = "数据预检";
const AI_MODELER_LABEL = "AI建模师";
const AI_MODELING_EXPERT_LABEL = "AI建模专家";
const ASSISTANT_DOCUMENT_THRESHOLD = 1_200;

interface OntologyWorkbenchStoreOptions {
  readonly documentDir: string;
}

interface RegisteredOntologyDocument {
  readonly metadata: OntologyMessageDocument;
  readonly filePath: string;
}

export class OntologyWorkbenchStore {
  private state = createEmptyOntologyWorkbenchState();
  private readonly listeners = new Set<OntologyStateListener>();
  private readonly assistantBuffers = new Map<string, string>();
  private readonly documents = new Map<string, RegisteredOntologyDocument>();

  constructor(
    private readonly appStore: AppStoreInternals,
    private readonly options: OntologyWorkbenchStoreOptions,
  ) {}

  getState(): OntologyWorkbenchState {
    return structuredClone(this.state);
  }

  subscribe(listener: OntologyStateListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  async importFiles(files: readonly OntologyImportFileInput[]): Promise<OntologyWorkbenchState> {
    const importedAt = new Date().toISOString();
    const sources = await Promise.all(files.map((file) => createFileSource(file, importedAt)));
    this.update({
      sources: [...this.state.sources, ...sources],
      selectedSourceIds: [...this.state.selectedSourceIds, ...sources.map((source) => source.id)],
      modelingStatus: this.state.modelingStatus === "idle" ? "ready" : this.state.modelingStatus,
      precheckResult: null,
      selectedModelingDirectionIds: [],
      interview: createEmptyOntologyInterviewState(),
      lastError: null,
    });
    return this.getState();
  }

  connectDatabase(input: OntologyDatabaseConnectionInput): OntologyWorkbenchState {
    const now = new Date().toISOString();
    const name = input.kind === "sqlite" ? basename(input.filePath || "SQLite 数据库") : `${input.host}:${input.port}/${input.database}`;
    const source: ImportedOntologySource = {
      id: nextId("db"),
      name,
      kind: input.kind,
      path: input.kind === "sqlite" ? input.filePath : undefined,
      sizeBytes: 0,
      importedAt: now,
      tableCount: 0,
      entityCount: 0,
      textSegmentCount: 0,
      summary: input.kind === "sqlite" ? "SQLite 数据库连接已登记，等待后续真实摄入。" : "数据库连接已登记，等待后续真实摄入。",
      status: "ready",
    };
    this.update({
      sources: [...this.state.sources, source],
      selectedSourceIds: [...this.state.selectedSourceIds, source.id],
      modelingStatus: this.state.modelingStatus === "idle" ? "ready" : this.state.modelingStatus,
      precheckResult: null,
      selectedModelingDirectionIds: [],
      interview: createEmptyOntologyInterviewState(),
      lastError: null,
    });
    return this.getState();
  }

  removeSource(id: string): OntologyWorkbenchState {
    this.update({
      sources: this.state.sources.filter((source) => source.id !== id),
      selectedSourceIds: this.state.selectedSourceIds.filter((sourceId) => sourceId !== id),
      precheckResult: null,
      selectedModelingDirectionIds: [],
      interview: createEmptyOntologyInterviewState(),
      lastError: null,
    });
    return this.getState();
  }

  selectSources(ids: readonly string[]): OntologyWorkbenchState {
    const knownReadyIds = new Set(this.state.sources.filter((source) => source.status === "ready").map((source) => source.id));
    this.update({
      selectedSourceIds: [...new Set(ids)].filter((id) => knownReadyIds.has(id)),
      modelingStatus: ids.length > 0 ? "ready" : this.state.modelingStatus,
      precheckResult: null,
      selectedModelingDirectionIds: [],
      interview: createEmptyOntologyInterviewState(),
      lastError: null,
    });
    return this.getState();
  }

  selectModelingDirections(ids: readonly string[]): OntologyWorkbenchState {
    const knownDirectionIds = new Set(this.state.precheckResult?.modelingDirections.map((direction) => direction.id) ?? []);
    this.update({
      selectedModelingDirectionIds: [...new Set(ids)].filter((id) => knownDirectionIds.has(id)),
      interview: createEmptyOntologyInterviewState(),
      lastError: null,
    });
    return this.getState();
  }

  startInterview(): OntologyWorkbenchState {
    const readySourceIds = getReadySelectedSourceIds(this.state);
    if (readySourceIds.length === 0) {
      this.update({ modelingStatus: "failed", lastError: "请先选择至少一个已就绪的数据源。" });
      return this.getState();
    }
    if (!this.state.precheckResult) {
      this.update({ modelingStatus: "failed", lastError: "请先完成数据预检。" });
      return this.getState();
    }
    if (this.state.selectedModelingDirectionIds.length === 0) {
      this.update({ modelingStatus: "ready", lastError: "请至少选择一个建模方向。" });
      return this.getState();
    }

    const selectedDirections = selectedModelingDirections(this.state);
    const questions = buildInterviewQuestions(this.state.precheckResult, selectedDirections);
    const now = new Date().toISOString();
    const firstQuestion = questions[0];
    this.update({
      modelingStatus: "ready",
      activePhase: "interview",
      phaseRuns: startInterviewPhaseRuns(this.state.phaseRuns),
      interview: {
        questions,
        answers: [],
        currentQuestionId: firstQuestion?.id ?? null,
        completed: false,
        startedAt: now,
      },
      messages: [
        ...this.state.messages,
        createMessage("system", `${AI_MODELER_LABEL}开始建模访谈，请按问题确认建模边界、粒度和规则。`),
        createMessage("assistant", firstQuestion ? `请先确认：${firstQuestion.title}\n${firstQuestion.prompt}` : "请先确认本次建模访谈问题。"),
      ],
      lastError: null,
    });
    return this.getState();
  }

  async submitInterviewAnswer(
    questionId: string,
    selectedOptionIds: readonly string[],
    note?: string,
  ): Promise<OntologyWorkbenchState> {
    const interview = this.state.interview;
    const question = interview.questions.find((item) => item.id === questionId);
    if (!question || interview.currentQuestionId !== questionId || interview.completed) {
      this.update({ lastError: "当前访谈问题已变化，请重新选择。" });
      return this.getState();
    }

    const knownOptionIds = new Set(question.options.map((option) => option.id));
    const normalizedOptionIds = [...new Set(selectedOptionIds)].filter((id) => knownOptionIds.has(id));
    const normalizedNote = note?.trim();
    if (question.required && normalizedOptionIds.length === 0 && !normalizedNote) {
      this.update({ lastError: "请先选择一个选项，或补充说明你的判断。" });
      return this.getState();
    }
    if (!question.multiSelect && normalizedOptionIds.length > 1) {
      normalizedOptionIds.splice(1);
    }

    const now = new Date().toISOString();
    const answer: OntologyInterviewAnswer = {
      questionId,
      selectedOptionIds: normalizedOptionIds,
      ...(normalizedNote ? { note: normalizedNote } : {}),
      submittedAt: now,
    };
    const answers = [...interview.answers.filter((item) => item.questionId !== questionId), answer];
    const currentIndex = interview.questions.findIndex((item) => item.id === questionId);
    const nextQuestion = interview.questions[currentIndex + 1];
    const answerText = formatInterviewAnswer(question, answer);

    if (nextQuestion) {
      this.update({
        activePhase: "interview",
        phaseRuns: startInterviewPhaseRuns(this.state.phaseRuns),
        interview: {
          ...interview,
          answers,
          currentQuestionId: nextQuestion.id,
          completed: false,
        },
        messages: [
          ...this.state.messages,
          createMessage("user", answerText),
          createMessage("assistant", `继续确认：${nextQuestion.title}\n${nextQuestion.prompt}`),
        ],
        lastError: null,
      });
      return this.getState();
    }

    this.update({
      activePhase: "interview",
      phaseRuns: completeThroughPhase(this.state.phaseRuns, "interview"),
      interview: {
        ...interview,
        answers,
        currentQuestionId: null,
        completed: true,
        completedAt: now,
      },
      messages: [
        ...this.state.messages,
        createMessage("user", answerText),
        createMessage("system", "建模访谈已完成，AI建模师将根据访谈纪要开始本体建模。"),
      ],
      lastError: null,
    });
    return this.startModeling();
  }

  async runDataPrecheck(): Promise<OntologyWorkbenchState> {
    await this.appStore.initialize();
    const readySourceIds = getReadySelectedSourceIds(this.state);
    if (readySourceIds.length === 0) {
      this.update({ modelingStatus: "failed", lastError: "请先选择至少一个已就绪的数据源。" });
      return this.getState();
    }

    const workspaceId = this.appStore.state.selectedWorkspaceId;
    const workspace = this.appStore.workspaceRefFromState(workspaceId);
    if (!workspace) {
      this.update({ modelingStatus: "failed", lastError: "请先打开一个工作区。" });
      return this.getState();
    }

    try {
      const sessionRef = await this.ensurePrecheckSession(workspaceId);
      const prompt = buildPiAgentDataPrecheckPrompt({
        sources: this.selectedPromptSources(),
      });

      this.update({
        precheckSessionRef: sessionRef,
        modelingStatus: "running",
        activePhase: "precheck",
        phaseRuns: startPhaseRuns("precheck"),
        precheckResult: null,
        selectedModelingDirectionIds: [],
        interview: createEmptyOntologyInterviewState(),
        messages: [
          ...this.state.messages,
          createMessage("user", "请对已导入数据进行预检，给出数据说明、质量评分和可选建模方向。"),
          createMessage("system", `已通过 ${AI_MODELER_LABEL} 启动数据预检任务。`),
        ],
        lastError: null,
      });

      await this.appStore.driver.sendUserMessage(sessionRef, { text: prompt });
      return this.getState();
    } catch (error) {
      this.update({
        modelingStatus: "failed",
        activePhase: null,
        phaseRuns: failActivePhase(this.state.phaseRuns, this.state.activePhase, formatError(error)),
        lastError: formatError(error),
      });
      return this.getState();
    }
  }

  async startModeling(userRequirement?: string): Promise<OntologyWorkbenchState> {
    await this.appStore.initialize();
    const readySourceIds = getReadySelectedSourceIds(this.state);
    if (readySourceIds.length === 0) {
      this.update({ modelingStatus: "failed", lastError: "请先选择至少一个已就绪的数据源。" });
      return this.getState();
    }
    if (this.state.precheckResult && !this.state.interview.completed) {
      return this.startInterview();
    }

    const workspaceId = this.appStore.state.selectedWorkspaceId;
    const workspace = this.appStore.workspaceRefFromState(workspaceId);
    if (!workspace) {
      this.update({ modelingStatus: "failed", lastError: "请先打开一个工作区。" });
      return this.getState();
    }

    try {
      const sessionRef = await this.ensureModelingSession(workspaceId);
      const prompt = buildPiAgentModelingPrompt({
        phase: "extract",
        sources: this.selectedPromptSources(),
        userRequirement: this.buildModelingRequirement(userRequirement),
      });

      this.update({
        modelingSessionRef: sessionRef,
        modelingStatus: "running",
        activePhase: "extract",
        phaseRuns: startModelingPhaseRuns(this.state.phaseRuns),
        messages: [
          ...this.state.messages,
          createMessage("user", userRequirement?.trim() || "请基于已选择的数据源开始本体建模。"),
          createMessage("system", `已通过 ${AI_MODELER_LABEL} 启动本体建模任务。`),
        ],
        lastError: null,
      });

      await this.appStore.driver.sendUserMessage(sessionRef, { text: prompt });
      return this.getState();
    } catch (error) {
      this.update({
        modelingStatus: "failed",
        activePhase: null,
        phaseRuns: failActivePhase(this.state.phaseRuns, this.state.activePhase, formatError(error)),
        lastError: formatError(error),
      });
      return this.getState();
    }
  }

  async sendModelingMessage(text: string): Promise<OntologyWorkbenchState> {
    const trimmed = text.trim();
    if (!trimmed) {
      return this.getState();
    }
    const sessionRef = this.state.modelingSessionRef;
    if (!sessionRef) {
      return this.startModeling(trimmed);
    }

    try {
      this.update({
        modelingStatus: "running",
        messages: [...this.state.messages, createMessage("user", trimmed)],
        lastError: null,
      });
      await this.appStore.driver.sendUserMessage(sessionRef, { text: trimmed, deliverAs: "followUp" });
      return this.getState();
    } catch (error) {
      this.update({ modelingStatus: "failed", lastError: formatError(error) });
      return this.getState();
    }
  }

  async openDocument(documentId: string): Promise<void> {
    const registered = this.documents.get(documentId);
    if (!registered) {
      throw new Error(`Unknown ontology document: ${documentId}`);
    }
    const result = await shell.openPath(registered.filePath);
    if (result) {
      throw new Error(result);
    }
  }

  createClass(name: string, superClassName?: string): OntologyWorkbenchState {
    const model = this.state.ontologyModel;
    if (!model || !name.trim()) {
      return this.getState();
    }
    const namespace = `${model.iri}#`;
    const iri = `${namespace}${name.trim()}`;
    if (model.classes.some((item) => item.iri.full === iri)) {
      this.update({ lastError: `类已存在：${name.trim()}` });
      return this.getState();
    }
    const nextModel: OntologyModel = structuredClone(model);
    nextModel.classes.push({
      type: "class",
      iri: { full: iri, namespace, local: name.trim() },
      label: name.trim(),
      labels: { zh: name.trim() },
      superClasses: superClassName ? [{ full: `${namespace}${superClassName}`, namespace, local: superClassName }] : [],
      equivalentClasses: [],
      disjointWith: [],
      restrictions: [],
    });
    nextModel.metadata.modified = new Date().toISOString();
    this.setOntologyModel(nextModel);
    return this.getState();
  }

  deleteClass(iri: string): OntologyWorkbenchState {
    const model = this.state.ontologyModel;
    if (!model) {
      return this.getState();
    }
    const target = model.classes.find((item) => item.iri.full === iri);
    if (!target) {
      return this.getState();
    }
    const nextModel: OntologyModel = structuredClone(model);
    nextModel.classes = nextModel.classes
      .filter((item) => item.iri.full !== iri)
      .map((item) => ({
        ...item,
        superClasses: item.superClasses.filter((superClass) => superClass.full !== iri),
      }));
    nextModel.objectProperties = nextModel.objectProperties.filter((property) =>
      !property.domain.some((domain) => domain.kind === "iri" && domain.iri.full === iri) &&
      !property.range.some((range) => range.kind === "iri" && range.iri.full === iri),
    );
    nextModel.dataProperties = nextModel.dataProperties.filter((property) =>
      !property.domain.some((domain) => domain.kind === "iri" && domain.iri.full === iri),
    );
    nextModel.metadata.modified = new Date().toISOString();
    this.setOntologyModel(nextModel);
    return this.getState();
  }

  validate(): OntologyWorkbenchState {
    if (!this.state.ontologyModel) {
      this.update({ validationResult: null, lastError: "暂无可验证的本体。" });
      return this.getState();
    }
    const validationResult = validateOntology(this.state.ontologyModel);
    this.update({
      validationResult,
      exportSummary: createExportSummary(this.state.ontologyModel, validationResult),
      lastError: null,
    });
    return this.getState();
  }

  runReasoner(): OntologyWorkbenchState {
    const validationResult = this.state.ontologyModel
      ? validateOntology(this.state.ontologyModel)
      : { valid: false, errors: [{ severity: "error" as const, message: "暂无可推理的本体。" }], warnings: [] };
    this.update({
      validationResult,
      lastError: validationResult.valid ? null : "推理前验证未通过。",
    });
    return this.getState();
  }

  export(format: OntologyExportFormat): OntologyWorkbenchState {
    if (!this.state.ontologyModel) {
      this.update({ exportPreview: null, lastError: "暂无可导出的本体。" });
      return this.getState();
    }
    this.update({
      exportPreview: format === "turtle"
        ? generateTurtlePreview(this.state.ontologyModel)
        : `${format} 导出将在接入 Python reasoner 后生成。\n\n${generateTurtlePreview(this.state.ontologyModel)}`,
      lastError: null,
    });
    return this.getState();
  }

  async handleSessionEvent(event: SessionDriverEvent): Promise<void> {
    if (!this.isWorkbenchSession(event.sessionRef)) {
      return;
    }

    switch (event.type) {
      case "assistantDelta":
        await this.appendAssistantDelta(event);
        return;
      case "toolStarted":
        this.update({
          messages: [...this.state.messages, createMessage("system", formatOntologyToolActivity(event.toolName, event.input))],
        });
        return;
      case "runCompleted":
        if (this.isPrecheckSession(event.sessionRef)) {
          await this.completePrecheckRun(event.sessionRef);
        } else {
          await this.completeModelingRun(event.sessionRef);
        }
        return;
      case "runFailed":
        this.update({
          modelingStatus: "failed",
          activePhase: null,
          phaseRuns: failActivePhase(this.state.phaseRuns, this.state.activePhase, event.error.message),
          lastError: event.error.message,
        });
        return;
      case "sessionUpdated":
        if (event.snapshot.status === "running") {
          if (this.isPrecheckSession(event.sessionRef) && this.state.precheckResult) {
            return;
          }
          if (this.isModelingSession(event.sessionRef) && this.state.modelingStatus === "completed") {
            return;
          }
          this.update({ modelingStatus: "running" });
        }
        return;
      default:
        return;
    }
  }

  private async ensureModelingSession(workspaceId: string): Promise<SessionRef> {
    const existing = this.state.modelingSessionRef;
    if (existing?.workspaceId === workspaceId) {
      await this.appStore.ensureSessionReady(existing);
      return existing;
    }

    const workspace = this.appStore.workspaceRefFromState(workspaceId);
    if (!workspace) {
      throw new Error(`Unknown workspace: ${workspaceId}`);
    }
    const createOptions = await this.appStore.buildCreateSessionOptions(workspaceId);
    const snapshot = await this.appStore.driver.createSession(workspace, {
      ...createOptions,
      title: MODELING_SESSION_TITLE,
    });
    await this.appStore.ensureSessionSubscribed(snapshot.ref);
    return snapshot.ref;
  }

  private async ensurePrecheckSession(workspaceId: string): Promise<SessionRef> {
    const existing = this.state.precheckSessionRef;
    if (existing?.workspaceId === workspaceId) {
      await this.appStore.ensureSessionReady(existing);
      return existing;
    }

    const workspace = this.appStore.workspaceRefFromState(workspaceId);
    if (!workspace) {
      throw new Error(`Unknown workspace: ${workspaceId}`);
    }
    const createOptions = await this.appStore.buildCreateSessionOptions(workspaceId);
    const snapshot = await this.appStore.driver.createSession(workspace, {
      ...createOptions,
      title: DATA_PRECHECK_SESSION_TITLE,
    });
    await this.appStore.ensureSessionSubscribed(snapshot.ref);
    return snapshot.ref;
  }

  private selectedPromptSources(): PiAgentModelingPromptSource[] {
    const selectedIds = new Set(getReadySelectedSourceIds(this.state));
    return this.state.sources
      .filter((source) => selectedIds.has(source.id))
      .map((source) => ({
        id: source.id,
        name: source.name,
        kind: source.kind,
        summary: source.summary,
      }));
  }

  private buildModelingRequirement(userRequirement?: string): string {
    const selectedDirections = selectedModelingDirections(this.state);
    const directionText = selectedDirections.length > 0
      ? [
          "用户已在数据预检后选择以下建模方向，请优先围绕这些方向建模：",
          ...selectedDirections.map((direction, index) => {
            const rationale = direction.rationale ? `；依据：${direction.rationale}` : "";
            return `${index + 1}. ${direction.title}：${direction.description}${rationale}`;
          }),
        ].join("\n")
      : "用户未选择具体建模方向，请基于数据预检结果自行聚焦。";
    const precheckText = this.state.precheckResult
      ? [
          `数据预检说明：${this.state.precheckResult.summary}`,
          `数据质量评分：${this.state.precheckResult.qualityScore}/100`,
          this.state.precheckResult.qualityRisks.length > 0
            ? `质量风险：${this.state.precheckResult.qualityRisks.join("；")}`
            : "",
        ].filter(Boolean).join("\n")
      : "";
    const interviewText = buildInterviewRequirementText(this.state.interview);
    return [userRequirement?.trim(), precheckText, directionText, interviewText].filter(Boolean).join("\n\n");
  }

  private async appendAssistantDelta(event: Extract<SessionDriverEvent, { type: "assistantDelta" }>): Promise<void> {
    const key = `${event.sessionRef.workspaceId}:${event.sessionRef.sessionId}`;
    const nextText = `${this.assistantBuffers.get(key) ?? ""}${event.text}`;
    this.assistantBuffers.set(key, nextText);
    const existingIndex = this.state.messages.findIndex((message) => message.id === `assistant-${key}`);
    const assistantMessage = await this.createAssistantMessage(`assistant-${key}`, nextText, event.timestamp);
    const messages = existingIndex === -1
      ? [...this.state.messages, assistantMessage]
      : this.state.messages.map((message, index) => index === existingIndex ? assistantMessage : message);
    this.update({
      messages,
      activePhase: advancePhaseForText(nextText, this.state.activePhase),
      phaseRuns: updatePhaseRunsForText(this.state.phaseRuns, nextText),
    });
  }

  private async createAssistantMessage(id: string, text: string, timestamp: string): Promise<OntologyWorkbenchMessage> {
    const normalizedText = text.trim();
    if (normalizedText.length < ASSISTANT_DOCUMENT_THRESHOLD) {
      return {
        id,
        role: "assistant",
        content: normalizedText || text,
        timestamp,
      };
    }

    const document = await this.writeAssistantDocument(id, normalizedText || text, timestamp);
    return {
      id,
      role: "assistant",
      content: `${AI_MODELER_LABEL} 已生成较长的建模说明文档，双击下方文档打开查看。`,
      timestamp,
      documents: [document],
    };
  }

  private async writeAssistantDocument(messageId: string, text: string, timestamp: string): Promise<OntologyMessageDocument> {
    await mkdir(this.options.documentDir, { recursive: true });
    const documentId = `doc-${messageId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
    const fileName = `${documentId}.md`;
    const filePath = join(this.options.documentDir, fileName);
    const content = [
      `# ${AI_MODELER_LABEL}输出文档`,
      "",
      `生成时间：${timestamp}`,
      "",
      text,
    ].join("\n");
    await writeFile(filePath, content, "utf8");
    const metadata: OntologyMessageDocument = {
      id: documentId,
      title: `${AI_MODELER_LABEL}输出文档`,
      fileName,
      mimeType: "text/markdown",
      sizeBytes: Buffer.byteLength(content, "utf8"),
      createdAt: timestamp,
    };
    this.documents.set(documentId, { metadata, filePath });
    return metadata;
  }

  private async completeModelingRun(sessionRef: SessionRef): Promise<void> {
    let assistantText = this.assistantBuffers.get(`${sessionRef.workspaceId}:${sessionRef.sessionId}`) ?? "";
    try {
      const transcript = await this.appStore.driver.getTranscript(sessionRef);
      const transcriptText = transcriptAssistantText(transcript);
      const parsedFromTranscript = extractOntologyJsonBlock(transcriptText);
      if (parsedFromTranscript) {
        assistantText = parsedFromTranscript;
      }
    } catch {
      // The streamed assistant buffer remains the fallback source.
    }

    const block = extractOntologyJsonBlock(assistantText) ?? (assistantText.trim().startsWith("{") ? assistantText.trim() : null);
    if (!block) {
      this.update({
        modelingStatus: "waitingReview",
        activePhase: "review",
        phaseRuns: completeThroughPhase(this.state.phaseRuns, "review"),
        lastError: "未检测到可解析本体结果。",
      });
      return;
    }

    try {
      const parsed = parseOntologyJsonBlock(block);
      const model = convertProtocolResultToOntology(parsed);
      this.setOntologyModel(model, {
        modelingStatus: "completed",
        activePhase: "finalize",
        phaseRuns: completeThroughPhase(this.state.phaseRuns, "finalize"),
        messages: [...this.state.messages, createMessage("system", `已解析 ${AI_MODELER_LABEL} 返回的本体结果。`)],
      });
    } catch (error) {
      this.update({
        modelingStatus: "waitingReview",
        activePhase: "review",
        phaseRuns: completeThroughPhase(this.state.phaseRuns, "review"),
        lastError: formatError(error),
      });
    }
  }

  private async completePrecheckRun(sessionRef: SessionRef): Promise<void> {
    let assistantText = this.assistantBuffers.get(`${sessionRef.workspaceId}:${sessionRef.sessionId}`) ?? "";
    try {
      const transcript = await this.appStore.driver.getTranscript(sessionRef);
      const transcriptText = transcriptAssistantText(transcript);
      const parsedFromTranscript = extractPrecheckJsonBlock(transcriptText);
      if (parsedFromTranscript) {
        assistantText = parsedFromTranscript;
      }
    } catch {
      // The streamed assistant buffer remains the fallback source.
    }

    const block = extractPrecheckJsonBlock(assistantText) ?? (assistantText.trim().startsWith("{") ? assistantText.trim() : null);
    if (!block) {
      this.update({
        modelingStatus: "waitingReview",
        activePhase: "precheck",
        phaseRuns: failActivePhase(this.state.phaseRuns, "precheck", "未检测到可解析的数据预检结果。"),
        lastError: "未检测到可解析的数据预检结果。",
      });
      return;
    }

    try {
      const parsed = parsePrecheckJsonBlock(block);
      const directions = normalizePrecheckDirections(parsed.modelingDirections);
      this.update({
        precheckResult: {
          summary: parsed.summary,
          qualityScore: parsed.qualityScore,
          qualityFindings: parsed.qualityFindings,
          qualityRisks: parsed.qualityRisks,
          recommendations: parsed.recommendations,
          modelingDirections: directions,
          completedAt: new Date().toISOString(),
        },
        selectedModelingDirectionIds: directions.map((direction) => direction.id),
        interview: createEmptyOntologyInterviewState(),
        modelingStatus: "ready",
        activePhase: "precheck",
        phaseRuns: completeThroughPhase(this.state.phaseRuns, "precheck"),
        messages: [...this.state.messages, createMessage("system", "已完成数据预检，请选择建模方向后开始建模访谈。")],
        lastError: null,
      });
    } catch (error) {
      this.update({
        modelingStatus: "waitingReview",
        activePhase: "precheck",
        phaseRuns: failActivePhase(this.state.phaseRuns, "precheck", formatError(error)),
        lastError: formatError(error),
      });
    }
  }

  private isModelingSession(sessionRef: SessionRef): boolean {
    return this.state.modelingSessionRef?.workspaceId === sessionRef.workspaceId &&
      this.state.modelingSessionRef.sessionId === sessionRef.sessionId;
  }

  private isPrecheckSession(sessionRef: SessionRef): boolean {
    return this.state.precheckSessionRef?.workspaceId === sessionRef.workspaceId &&
      this.state.precheckSessionRef.sessionId === sessionRef.sessionId;
  }

  private isWorkbenchSession(sessionRef: SessionRef): boolean {
    return this.isModelingSession(sessionRef) || this.isPrecheckSession(sessionRef);
  }

  private setOntologyModel(model: OntologyModel, extra?: Partial<OntologyWorkbenchState>): void {
    const validationResult = validateOntology(model);
    this.update({
      ontologyModel: model,
      exportSummary: createExportSummary(model, validationResult),
      validationResult,
      modelingStatus: "completed",
      exportPreview: generateTurtlePreview(model),
      lastError: null,
      ...extra,
    });
  }

  private update(patch: Partial<OntologyWorkbenchState>): void {
    this.state = {
      ...this.state,
      ...patch,
      revision: this.state.revision + 1,
    };
    this.emit();
  }

  private emit(): void {
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

async function createFileSource(file: OntologyImportFileInput, importedAt: string): Promise<ImportedOntologySource> {
  const kind = detectKind(file.name);
  const base = {
    id: nextId("src"),
    name: file.name,
    kind,
    path: file.path,
    sizeBytes: file.sizeBytes,
    importedAt,
  } satisfies Pick<ImportedOntologySource, "id" | "name" | "kind" | "path" | "sizeBytes" | "importedAt">;

  try {
    const summary = await summarizeReadableFile(kind, file);
    return {
      ...base,
      tableCount: kind === "csv" || kind === "excel" ? 1 : 0,
      entityCount: kind === "json" ? 1 : 0,
      textSegmentCount: kind === "pdf" || kind === "docx" || kind === "markdown" ? 1 : 0,
      summary,
      status: "ready",
    };
  } catch (error) {
    return {
      ...base,
      tableCount: kind === "csv" || kind === "excel" ? 1 : 0,
      entityCount: 0,
      textSegmentCount: kind === "pdf" || kind === "docx" || kind === "markdown" ? 1 : 0,
      summary: summarizeIngestionFailure(kind, file, error),
      status: "ready",
      errorMessage: formatError(error),
    };
  }
}

function normalizePrecheckDirections(directions: readonly PiAgentPrecheckDirectionJson[]): OntologyModelingDirection[] {
  const seen = new Set<string>();
  const normalized = directions.slice(0, 5).map((direction, index) => {
    const baseId = direction.id.trim() || `direction-${index + 1}`;
    let id = baseId;
    let suffix = 2;
    while (seen.has(id)) {
      id = `${baseId}-${suffix}`;
      suffix += 1;
    }
    seen.add(id);
    return {
      id,
      title: direction.title.trim() || `建模方向 ${index + 1}`,
      description: direction.description.trim() || direction.title.trim() || `建模方向 ${index + 1}`,
      rationale: direction.rationale?.trim() || undefined,
    };
  });
  return normalized.length > 0
    ? normalized
    : [{
        id: "core-domain",
        title: "核心业务对象建模",
        description: "围绕数据中最稳定的实体、属性和关系建立基础本体。",
        rationale: "预检未返回可用方向，使用保守默认方向。",
      }];
}

function selectedModelingDirections(state: OntologyWorkbenchState): OntologyModelingDirection[] {
  const selectedIds = new Set(state.selectedModelingDirectionIds);
  return (state.precheckResult?.modelingDirections ?? []).filter((direction) => selectedIds.has(direction.id));
}

function buildInterviewQuestions(
  precheckResult: NonNullable<OntologyWorkbenchState["precheckResult"]>,
  selectedDirections: readonly OntologyModelingDirection[],
): OntologyInterviewQuestion[] {
  const directionOptions = selectedDirections.length > 0
    ? selectedDirections.map((direction) => ({
        id: direction.id,
        label: direction.title,
        description: direction.description,
      }))
    : precheckResult.modelingDirections.map((direction) => ({
        id: direction.id,
        label: direction.title,
        description: direction.description,
      }));
  const qualityRiskOptions = precheckResult.qualityRisks.slice(0, 4).map((risk, index) => ({
    id: `risk-${index + 1}`,
    label: `优先处理风险 ${index + 1}`,
    description: risk,
  }));

  return [
    {
      id: "scope-priority",
      title: "确认建模重点",
      prompt: "这次建模优先解决哪些业务目标？可以保留多个方向，AI建模师会按优先级组织类和关系。",
      required: true,
      multiSelect: true,
      options: directionOptions.length > 0
        ? directionOptions
        : [{
            id: "core-domain",
            label: "核心业务对象建模",
            description: "围绕数据中最稳定的实体、属性和关系建立基础本体。",
          }],
      freeTextPlaceholder: "补充你希望优先覆盖或暂缓处理的业务范围...",
    },
    {
      id: "modeling-granularity",
      title: "确认建模粒度",
      prompt: "本次本体需要细到什么程度？",
      required: true,
      multiSelect: false,
      options: [
        {
          id: "conceptual",
          label: "概念层",
          description: "只保留核心类、关键属性和主要关系，适合快速形成领域词表。",
        },
        {
          id: "business-rule",
          label: "业务规则层",
          description: "加入条件、约束、状态和决策规则，适合后续规则校验。",
        },
        {
          id: "operational",
          label: "可落地数据层",
          description: "细化到字段、编码、单据、证照和数据属性，适合对接系统数据。",
        },
      ],
      freeTextPlaceholder: "例如：字段级属性可以先少建，重点保留业务规则...",
    },
    {
      id: "relationship-priority",
      title: "确认关系优先级",
      prompt: "AI建模师抽取关系时应该优先覆盖哪些关系类型？",
      required: true,
      multiSelect: true,
      options: [
        {
          id: "entity-association",
          label: "实体关联",
          description: "客户、产品、单据、机构等对象之间的稳定关联。",
        },
        {
          id: "process-flow",
          label: "业务流程",
          description: "申请、审核、签约、放款、归档等阶段和状态流转。",
        },
        {
          id: "decision-rule",
          label: "决策规则",
          description: "准入条件、比例上限、期限、评级和例外规则。",
        },
        {
          id: "evidence-document",
          label: "资料凭证",
          description: "材料、证明、合同、订单、发票等单据支撑关系。",
        },
      ],
      freeTextPlaceholder: "补充必须保留的关系、基数或约束...",
    },
    {
      id: "competency-questions",
      title: "确认能力问题",
      prompt: "后续希望这个本体能回答哪些问题？",
      required: true,
      multiSelect: true,
      options: [
        {
          id: "eligibility",
          label: "适用条件判断",
          description: "某个对象在什么条件下适用某产品、流程或规则。",
        },
        {
          id: "traceability",
          label: "业务链路追踪",
          description: "从主体、产品、单据到结果之间的可追溯路径。",
        },
        {
          id: "risk-review",
          label: "风险与合规审查",
          description: "识别缺失材料、冲突规则、风险点和审批边界。",
        },
        {
          id: "data-mapping",
          label: "系统字段映射",
          description: "把文本概念映射到字段、编码、枚举和值域。",
        },
      ],
      freeTextPlaceholder: "写下你最关心的 1-3 个问题，例如：某产品需要哪些资料才能办理？",
    },
    {
      id: "quality-handling",
      title: "确认数据质量处理",
      prompt: "预检发现的数据质量问题，建模时应该怎么处理？",
      required: true,
      multiSelect: true,
      options: [
        {
          id: "strict-source-only",
          label: "严格依据数据",
          description: "只抽取数据中明确出现的类、属性和关系。",
        },
        {
          id: "mark-assumptions",
          label: "允许保守推断",
          description: "可做领域常识补全，但必须在说明里标注推断依据。",
        },
        {
          id: "keep-risk-notes",
          label: "保留风险备注",
          description: "把数据缺口、命名歧义和待确认项写入类或属性描述。",
        },
        ...qualityRiskOptions,
      ],
      freeTextPlaceholder: "补充哪些风险要先忽略，哪些必须反映到模型中...",
    },
  ];
}

function formatInterviewAnswer(question: OntologyInterviewQuestion, answer: OntologyInterviewAnswer): string {
  const optionLabels = answer.selectedOptionIds
    .map((id) => question.options.find((option) => option.id === id)?.label)
    .filter(Boolean);
  return [
    `访谈回答：${question.title}`,
    optionLabels.length > 0 ? `选择：${optionLabels.join("、")}` : "",
    answer.note ? `补充：${answer.note}` : "",
  ].filter(Boolean).join("\n");
}

function buildInterviewRequirementText(interview: OntologyWorkbenchState["interview"]): string {
  if (!interview.completed || interview.answers.length === 0) {
    return "";
  }
  const lines = interview.answers.map((answer, index) => {
    const question = interview.questions.find((item) => item.id === answer.questionId);
    if (!question) {
      return "";
    }
    const selectedOptions = answer.selectedOptionIds
      .map((id) => question.options.find((option) => option.id === id))
      .filter(Boolean)
      .map((option) => option?.description ? `${option.label}（${option.description}）` : option?.label)
      .filter(Boolean);
    return [
      `${index + 1}. ${question.title}`,
      selectedOptions.length > 0 ? `   选项：${selectedOptions.join("；")}` : "",
      answer.note ? `   补充：${answer.note}` : "",
    ].filter(Boolean).join("\n");
  }).filter(Boolean);
  return lines.length > 0
    ? ["用户已完成建模访谈，请严格结合以下访谈纪要建模：", ...lines].join("\n")
    : "";
}

async function summarizeReadableFile(kind: OntologySourceKind, file: OntologyImportFileInput): Promise<string> {
  if (kind === "csv") {
    const content = await readFile(file.path, "utf8");
    return summarizeCsvFile(file, content);
  }
  if (kind === "json") {
    const content = await readFile(file.path, "utf8");
    return summarizeJsonFile(file, content);
  }
  if (kind === "markdown") {
    const content = await readFile(file.path, "utf8");
    return summarizeMarkdownFile(file, content);
  }
  if (kind === "xml" || kind === "yaml") {
    const content = await readFile(file.path, "utf8");
    return summarizeTextLikeFile(kind, file, content);
  }
  return summarizeSource(kind, file);
}

function summarizeCsvFile(file: OntologyImportFileInput, content: string): string {
  const lines = content.split(/\r?\n/).filter((line) => line.trim().length > 0);
  const header = splitCsvLine(lines[0] ?? "");
  const sampleRows = lines.slice(1, 6).map(splitCsvLine);
  const columns = header.map((column, index) => {
    const samples = sampleRows.map((row) => row[index]).filter((value) => value);
    const uniqueCount = new Set(samples).size;
    return `${column || `column_${index + 1}`} samples=[${samples.slice(0, 3).join(", ")}] uniqueSamples=${uniqueCount}`;
  });
  return [
    `CSV file ${file.name}, size ${formatBytes(file.sizeBytes)}, rows ${Math.max(lines.length - 1, 0)}, columns ${header.length}.`,
    `Columns: ${columns.join("; ")}.`,
    sampleRows.length > 0 ? `Sample rows: ${sampleRows.map((row) => row.join(" | ")).join(" / ")}.` : "No sample rows detected.",
  ].join(" ");
}

function summarizeJsonFile(file: OntologyImportFileInput, content: string): string {
  const parsed = JSON.parse(content) as unknown;
  if (Array.isArray(parsed)) {
    const first = parsed.find((item) => item && typeof item === "object") as Record<string, unknown> | undefined;
    const keys = first ? Object.keys(first).slice(0, 20) : [];
    return `JSON array ${file.name}, size ${formatBytes(file.sizeBytes)}, items ${parsed.length}, first object keys: ${keys.join(", ") || "none"}.`;
  }
  if (parsed && typeof parsed === "object") {
    const value = parsed as Record<string, unknown>;
    const keys = Object.keys(value).slice(0, 20);
    const arrayKeys = keys.filter((key) => Array.isArray(value[key]));
    return `JSON object ${file.name}, size ${formatBytes(file.sizeBytes)}, top-level keys: ${keys.join(", ") || "none"}, array keys: ${arrayKeys.join(", ") || "none"}.`;
  }
  return `JSON scalar ${file.name}, size ${formatBytes(file.sizeBytes)}, value type ${typeof parsed}.`;
}

function summarizeMarkdownFile(file: OntologyImportFileInput, content: string): string {
  const lines = content.split(/\r?\n/);
  const headings = lines
    .map((line) => line.match(/^(#{1,6})\s+(.+)$/)?.[2]?.trim())
    .filter((heading): heading is string => Boolean(heading))
    .slice(0, 12);
  const excerpt = content.replace(/\s+/g, " ").trim().slice(0, 900);
  return [
    `Markdown file ${file.name}, size ${formatBytes(file.sizeBytes)}, headings: ${headings.join(" | ") || "none"}.`,
    `Excerpt: ${excerpt}`,
  ].join(" ");
}

function summarizeTextLikeFile(kind: OntologySourceKind, file: OntologyImportFileInput, content: string): string {
  const excerpt = content.replace(/\s+/g, " ").trim().slice(0, 900);
  return `${kind.toUpperCase()} file ${file.name}, size ${formatBytes(file.sizeBytes)}, excerpt: ${excerpt}`;
}

function splitCsvLine(line: string): string[] {
  const values: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (inQuotes && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      values.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  values.push(current.trim());
  return values;
}

function summarizeIngestedSource(
  kind: OntologySourceKind,
  file: OntologyImportFileInput,
  schema: IngestedSchema,
): string {
  const size = formatBytes(file.sizeBytes);
  const parts = [`文件大小 ${size}`];

  if (schema.tables && schema.tables.length > 0) {
    const tableSummaries = schema.tables.slice(0, 6).map((table) => {
      const columns = table.columns.slice(0, 12).map((column) => {
        const samples = column.sampleValues && column.sampleValues.length > 0
          ? `，样本：${column.sampleValues.slice(0, 3).join("/")}`
          : "";
        return `${column.name}(${column.dataType}${column.nullable ? " nullable" : ""}${samples})`;
      }).join("、");
      const keys = [
        table.primaryKey && table.primaryKey.length > 0 ? `主键：${table.primaryKey.join(",")}` : "",
        table.foreignKeys && table.foreignKeys.length > 0
          ? `外键：${table.foreignKeys.map((fk) => `${fk.columns.join(",")} -> ${fk.referencedTable}`).join("；")}`
          : "",
      ].filter(Boolean).join("；");
      return `${table.name}（${table.rowCount ?? "未知"} 行）：${columns}${keys ? `；${keys}` : ""}`;
    });
    parts.push(`结构化表 ${schema.tables.length} 张：${tableSummaries.join(" | ")}`);
  }

  if (schema.entities && schema.entities.length > 0) {
    const entities = schema.entities.slice(0, 12).map((entity) => {
      const props = entity.properties ? Object.keys(entity.properties).slice(0, 8).join(",") : "";
      return `${entity.name}${entity.type ? `(${entity.type})` : ""}${props ? ` 属性：${props}` : ""}`;
    });
    parts.push(`实体线索 ${schema.entities.length} 个：${entities.join("；")}`);
  }

  if (schema.textSegments && schema.textSegments.length > 0) {
    const segments = schema.textSegments.slice(0, 5).map((segment) => {
      const heading = segment.heading ? `${segment.heading}：` : "";
      return `${heading}${segment.content.slice(0, 180)}`;
    });
    parts.push(`文本片段 ${schema.textSegments.length} 段：${segments.join(" | ")}`);
  }

  if (parts.length === 1) {
    parts.push(summarizeSource(kind, file));
  }

  return parts.join("。");
}

function createFallbackFileSource(file: OntologyImportFileInput, importedAt: string): ImportedOntologySource {
  const kind = detectKind(file.name);
  return {
    id: nextId("src"),
    name: file.name,
    kind,
    path: file.path,
    sizeBytes: file.sizeBytes,
    importedAt,
    tableCount: kind === "csv" || kind === "excel" ? 1 : 0,
    entityCount: 0,
    textSegmentCount: kind === "pdf" || kind === "docx" || kind === "markdown" ? 1 : 0,
    summary: summarizeSource(kind, file),
    status: "ready",
  };
}

function detectKind(fileName: string): OntologySourceKind {
  const ext = extname(fileName).toLowerCase().replace(".", "");
  switch (ext) {
    case "csv":
    case "tsv":
      return "csv";
    case "xlsx":
    case "xls":
      return "excel";
    case "json":
      return "json";
    case "xml":
      return "xml";
    case "yaml":
    case "yml":
      return "yaml";
    case "pdf":
      return "pdf";
    case "docx":
      return "docx";
    case "md":
    case "markdown":
      return "markdown";
    case "sqlite":
    case "db":
      return "sqlite";
    default:
      return "csv";
  }
}

function summarizeSource(kind: OntologySourceKind, file: OntologyImportFileInput): string {
  const size = formatBytes(file.sizeBytes);
  if (kind === "csv" || kind === "excel") {
    return `表格数据源，文件大小 ${size}。后续真实摄入会提取字段、样例值和关系。`;
  }
  if (kind === "pdf" || kind === "docx" || kind === "markdown") {
    return `文档数据源，文件大小 ${size}。后续真实摄入会提取文本片段和候选概念。`;
  }
  return `结构化数据源，文件大小 ${size}。后续真实摄入会提取实体和关系。`;
}

function summarizeIngestionFailure(
  kind: OntologySourceKind,
  file: OntologyImportFileInput,
  error: unknown,
): string {
  return [
    summarizeSource(kind, file),
    `真实读取/解析时出现错误：${formatError(error)}。`,
    "请在数据预检中把该错误作为数据质量风险，并基于文件类型和文件名给出保守建模方向。",
  ].join(" ");
}

function createExportSummary(model: OntologyModel, validationResult?: ValidationResult): OntologyExportSummary {
  return {
    title: model.metadata.title,
    iri: model.iri,
    classCount: model.classes.length,
    objectPropertyCount: model.objectProperties.length,
    dataPropertyCount: model.dataProperties.length,
    individualCount: model.individuals.length,
    axiomCount: model.axioms.length,
    validationErrors: validationResult?.errors.map((error) => error.message) ?? [],
    lastModified: model.metadata.modified,
  };
}

function startPhaseRuns(activePhase: OntologyPhaseId): OntologyPhaseRun[] {
  const now = new Date().toISOString();
  return ONTOLOGY_PHASE_ORDER.map((id) => ({
    id,
    label: ONTOLOGY_PHASE_LABELS[id],
    status: id === activePhase ? "running" : "pending",
    ...(id === activePhase ? { startedAt: now } : {}),
  }));
}

function startInterviewPhaseRuns(phaseRuns: readonly OntologyPhaseRun[]): OntologyPhaseRun[] {
  const now = new Date().toISOString();
  const existingById = new Map(phaseRuns.map((phase) => [phase.id, phase]));
  return ONTOLOGY_PHASE_ORDER.map((id) => {
    const existing = existingById.get(id);
    if (id === "precheck") {
      return {
        id,
        label: ONTOLOGY_PHASE_LABELS[id],
        status: "completed",
        startedAt: existing?.startedAt,
        completedAt: existing?.completedAt ?? now,
      };
    }
    if (id === "interview") {
      return {
        id,
        label: ONTOLOGY_PHASE_LABELS[id],
        status: "running",
        startedAt: existing?.startedAt ?? now,
      };
    }
    return {
      id,
      label: ONTOLOGY_PHASE_LABELS[id],
      status: "pending",
    };
  });
}

function startModelingPhaseRuns(phaseRuns: readonly OntologyPhaseRun[]): OntologyPhaseRun[] {
  const now = new Date().toISOString();
  const existingById = new Map(phaseRuns.map((phase) => [phase.id, phase]));
  return ONTOLOGY_PHASE_ORDER.map((id) => {
    const existing = existingById.get(id);
    if (id === "precheck" || id === "interview" || id === "cqs") {
      return {
        id,
        label: ONTOLOGY_PHASE_LABELS[id],
        status: "completed",
        startedAt: existing?.startedAt,
        completedAt: existing?.completedAt ?? now,
      };
    }
    if (id === "extract") {
      return {
        id,
        label: ONTOLOGY_PHASE_LABELS[id],
        status: "running",
        startedAt: now,
      };
    }
    return {
      id,
      label: ONTOLOGY_PHASE_LABELS[id],
      status: "pending",
    };
  });
}

function completeThroughPhase(phaseRuns: readonly OntologyPhaseRun[], activePhase: OntologyPhaseId): OntologyPhaseRun[] {
  const activeIndex = ONTOLOGY_PHASE_ORDER.indexOf(activePhase);
  const now = new Date().toISOString();
  return phaseRuns.map((phase) => {
    const index = ONTOLOGY_PHASE_ORDER.indexOf(phase.id);
    if (index <= activeIndex) {
      return { ...phase, status: "completed", completedAt: phase.completedAt ?? now };
    }
    return phase;
  });
}

function failActivePhase(
  phaseRuns: readonly OntologyPhaseRun[],
  activePhase: OntologyPhaseId | null,
  errorMessage: string,
): readonly OntologyPhaseRun[] {
  if (!activePhase) {
    return phaseRuns;
  }
  return phaseRuns.map((phase) => phase.id === activePhase ? { ...phase, status: "failed", errorMessage } : phase);
}

function advancePhaseForText(text: string, fallback: OntologyPhaseId | null): OntologyPhaseId | null {
  for (const phase of ONTOLOGY_PHASE_ORDER) {
    if (text.includes(ONTOLOGY_PHASE_LABELS[phase])) {
      return phase;
    }
  }
  if (text.includes("ontology-json")) {
    return "finalize";
  }
  return fallback;
}

function transcriptAssistantText(transcript: readonly SessionTranscriptMessage[]): string {
  return transcript
    .filter((message) => message.role === "assistant")
    .map((message) => message.text)
    .join("\n\n");
}

function updatePhaseRunsForText(phaseRuns: readonly OntologyPhaseRun[], text: string): OntologyPhaseRun[] {
  const activePhase = advancePhaseForText(text, null);
  if (!activePhase) {
    return [...phaseRuns];
  }
  const activeIndex = ONTOLOGY_PHASE_ORDER.indexOf(activePhase);
  const now = new Date().toISOString();
  return phaseRuns.map((phase) => {
    const index = ONTOLOGY_PHASE_ORDER.indexOf(phase.id);
    if (index < activeIndex) {
      return { ...phase, status: "completed", completedAt: phase.completedAt ?? now };
    }
    if (index === activeIndex) {
      return { ...phase, status: "running", startedAt: phase.startedAt ?? now };
    }
    return phase;
  });
}

function generateTurtlePreview(model: OntologyModel): string {
  const lines = [
    `@prefix ${model.prefix}: <${model.iri}#> .`,
    "@prefix owl: <http://www.w3.org/2002/07/owl#> .",
    "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .",
    "@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .",
    "",
    `<${model.iri}> a owl:Ontology ;`,
    `  rdfs:label "${escapeTurtle(model.metadata.title)}" .`,
    "",
  ];

  for (const cls of model.classes) {
    lines.push(`${model.prefix}:${cls.iri.local} a owl:Class ;`);
    lines.push(`  rdfs:label "${escapeTurtle(cls.label)}"${cls.description ? " ;" : " ."}`);
    if (cls.description) {
      lines.push(`  rdfs:comment "${escapeTurtle(cls.description)}" .`);
    }
    lines.push("");
  }

  for (const prop of model.objectProperties) {
    lines.push(`${model.prefix}:${prop.iri.local} a owl:ObjectProperty ;`);
    lines.push(`  rdfs:label "${escapeTurtle(prop.label)}" ;`);
    const domain = prop.domain.find((item) => item.kind === "iri");
    const range = prop.range.find((item) => item.kind === "iri");
    if (domain?.kind === "iri") {
      lines.push(`  rdfs:domain ${model.prefix}:${domain.iri.local} ;`);
    }
    if (range?.kind === "iri") {
      lines.push(`  rdfs:range ${model.prefix}:${range.iri.local} .`);
    } else {
      lines[lines.length - 1] = lines[lines.length - 1]?.replace(/ ;$/, " .") ?? "";
    }
    lines.push("");
  }

  for (const prop of model.dataProperties) {
    lines.push(`${model.prefix}:${prop.iri.local} a owl:DatatypeProperty ;`);
    lines.push(`  rdfs:label "${escapeTurtle(prop.label)}" ;`);
    const domain = prop.domain.find((item) => item.kind === "iri");
    if (domain?.kind === "iri") {
      lines.push(`  rdfs:domain ${model.prefix}:${domain.iri.local} ;`);
    }
    lines.push(`  rdfs:range ${prop.range[0] ?? "xsd:string"} .`);
    lines.push("");
  }

  return lines.join("\n");
}

function createMessage(role: OntologyWorkbenchMessage["role"], content: string): OntologyWorkbenchMessage {
  return {
    id: nextId("msg"),
    role,
    content,
    timestamp: new Date().toLocaleTimeString("zh-CN", { hour12: false }),
  };
}

function formatOntologyToolActivity(toolName: string, input: unknown): string {
  const normalized = toolName.trim() || "工具";
  const lowerName = normalized.toLowerCase();
  const detail = extractToolDetail(input);
  if (/^(read|open|view_file|read_file|fs_read)$/.test(lowerName) || lowerName.includes("read")) {
    return detail
      ? `${AI_MODELING_EXPERT_LABEL}正在阅读 ${detail}`
      : `${AI_MODELING_EXPERT_LABEL}正在阅读数据`;
  }
  if (/(bash|shell|terminal|powershell|cmd|command)/i.test(normalized)) {
    return detail
      ? `${AI_MODELING_EXPERT_LABEL}执行 ${detail}`
      : `${AI_MODELING_EXPERT_LABEL}正在执行命令`;
  }
  if (/(search|grep|rg|find)/i.test(normalized)) {
    return detail
      ? `${AI_MODELING_EXPERT_LABEL}正在检索 ${detail}`
      : `${AI_MODELING_EXPERT_LABEL}正在检索相关内容`;
  }
  return detail
    ? `${AI_MODELING_EXPERT_LABEL}正在执行 ${normalized}：${detail}`
    : `${AI_MODELING_EXPERT_LABEL}正在执行 ${normalized}`;
}

function extractToolDetail(input: unknown): string | undefined {
  if (typeof input === "string") {
    return compactToolDetail(input);
  }
  if (!input || typeof input !== "object") {
    return undefined;
  }
  const record = input as Record<string, unknown>;
  for (const key of ["path", "filePath", "filepath", "file", "uri", "url", "command", "cmd", "script", "query", "pattern"]) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) {
      return compactToolDetail(value);
    }
  }
  return compactToolDetail(JSON.stringify(record));
}

function compactToolDetail(value: string): string | undefined {
  const compacted = value.replace(/\s+/g, " ").trim();
  if (!compacted) {
    return undefined;
  }
  return compacted.length > 140 ? `${compacted.slice(0, 137)}...` : compacted;
}

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${idCounter}-${Date.now().toString(36)}`;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) {
    return "0 B";
  }
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function escapeTurtle(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}
