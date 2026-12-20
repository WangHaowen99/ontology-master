import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import {
  DefaultPackageManager,
  DefaultResourceLoader,
  type PackageSource,
  SettingsManager,
  parseFrontmatter,
  stripFrontmatter,
  type PathMetadata,
  type ResolvedPaths,
  type ResolvedResource,
} from "@earendil-works/pi-coding-agent";
import type {
  RuntimeLoginCallbacks,
  RuntimeExtensionDiagnostic,
  RuntimeExtensionRecord,
  RuntimeModelRecord,
  RuntimeProviderRecord,
  RuntimeResourceDriver,
  RuntimeSettingsSnapshot,
  RuntimeSkillRecord,
  RuntimeSourceInfo,
  RuntimeSnapshot,
} from "@pi-gui/session-driver/runtime-types";
import type { WorkspaceRef } from "@pi-gui/session-driver";
import { createRuntimeDependencies } from "./runtime-deps.js";
import { createSettingsManagerWithoutNpmPackages, isGlobalNpmLookupError } from "./npm-package-fallback.js";
import { skillSlashCommand } from "./runtime-command-utils.js";
import type { AuthStatus, AuthStorage, ModelRegistry } from "@earendil-works/pi-coding-agent";

interface ModelSettingsSnapshot {
  readonly defaultProvider?: string;
  readonly defaultModelId?: string;
  readonly defaultThinkingLevel?: RuntimeSettingsSnapshot["defaultThinkingLevel"];
  readonly enabledModelPatterns: readonly string[];
}

interface RuntimeContext {
  readonly workspace: WorkspaceRef;
  readonly settingsManager: SettingsManager;
  readonly packageManager: DefaultPackageManager;
  readonly resourceLoader: DefaultResourceLoader;
}

interface ProjectWritableSettingsManager {
  markProjectModified(field: string, nestedKey?: string): void;
  saveProjectSettings(settings: Record<string, unknown>): void;
}

interface ModelsJsonProviderConfig {
  readonly baseUrl?: string;
  readonly [key: string]: unknown;
}

interface DiscoveredModelConfig {
  readonly id: string;
  readonly name?: string;
  readonly api?: string;
  readonly reasoning?: boolean;
  readonly input?: readonly ("text" | "image")[];
  readonly contextWindow?: number;
  readonly maxTokens?: number;
}

interface DiscoveredProviderConfig {
  readonly baseUrl: string;
  readonly discoveredAt: string;
  readonly models: readonly DiscoveredModelConfig[];
}

interface DiscoveredModelsConfig {
  readonly providers?: Record<string, DiscoveredProviderConfig>;
}

interface OpenAiModelsResponse {
  readonly data?: readonly unknown[];
}

interface OpenAiModelEntry {
  readonly id: string;
  readonly name?: string;
}

const OPENAI_COMPATIBLE_MODEL_API = "openai-completions";
const OPENAI_RESPONSES_MODEL_API = "openai-responses";

export interface RuntimeSupervisorOptions {
  readonly agentDir?: string;
  readonly authStorage?: AuthStorage;
  readonly modelRegistry?: ModelRegistry;
}

type ResourceScope = "user" | "project";
type ToggleableResourceKind = "extension" | "skill";

export class RuntimeSupervisor implements RuntimeResourceDriver {
  private readonly agentDir: string;
  private readonly authStorage: AuthStorage;
  private readonly modelRegistry: ModelRegistry;
  private readonly contexts = new Map<string, RuntimeContext>();

  constructor(options: RuntimeSupervisorOptions = {}) {
    const deps = createRuntimeDependencies(options);
    this.agentDir = deps.agentDir;
    this.authStorage = deps.authStorage;
    this.modelRegistry = deps.modelRegistry;
  }

  async getRuntimeSnapshot(workspace: WorkspaceRef): Promise<RuntimeSnapshot> {
    const context = await this.ensureContext(workspace);
    return this.buildSnapshot(context);
  }

  async refreshRuntime(workspace: WorkspaceRef): Promise<RuntimeSnapshot> {
    const context = await this.ensureContext(workspace);
    context.settingsManager.reload();
    this.authStorage.reload();
    await this.refreshModelRegistry();
    await context.resourceLoader.reload();
    await this.autoEnableModelsForAuthenticatedProviders(context);
    return this.buildSnapshot(context);
  }

  async login(workspace: WorkspaceRef, providerId: string, callbacks: RuntimeLoginCallbacks): Promise<RuntimeSnapshot> {
    const context = await this.ensureContext(workspace);
    await this.authStorage.login(providerId, callbacks);
    await this.refreshModelRegistry();
    await context.resourceLoader.reload();
    await this.autoEnableModelsForAuthenticatedProviders(context, [providerId]);
    return this.buildSnapshot(context);
  }

  async logout(workspace: WorkspaceRef, providerId: string): Promise<RuntimeSnapshot> {
    const context = await this.ensureContext(workspace);
    this.authStorage.logout(providerId);
    await this.refreshModelRegistry();
    await context.resourceLoader.reload();
    return this.buildSnapshot(context);
  }

  async setProviderApiKey(
    workspace: WorkspaceRef,
    providerId: string,
    apiKey: string,
    baseUrl?: string,
  ): Promise<RuntimeSnapshot> {
    const context = await this.ensureContext(workspace);
    const normalized = apiKey.trim();
    const hasBaseUrlInput = baseUrl !== undefined;
    const normalizedBaseUrl = baseUrl?.trim() ?? "";
    if (!normalized) {
      throw new Error("API key is required.");
    }
    if (normalizedBaseUrl && !isLikelyHttpUrl(normalizedBaseUrl)) {
      throw new Error("Base URL must start with http:// or https://.");
    }
    const supportsApiKeySetup =
      providerSupportsDesktopApiKeySetup(providerId) ||
      Boolean(normalizedBaseUrl) ||
      (await readProviderBaseUrls(join(this.agentDir, "models.json"))).has(providerId);
    if (!supportsApiKeySetup) {
      throw new Error(`API key setup is not supported for ${providerId}.`);
    }
    if (hasBaseUrlInput && normalizedBaseUrl) {
      await this.discoverAndPersistProviderModels(providerId, normalizedBaseUrl, normalized);
      await updateModelsJsonProviderBaseUrl(join(this.agentDir, "models.json"), providerId, normalizedBaseUrl);
    } else if (hasBaseUrlInput) {
      await updateModelsJsonProviderBaseUrl(join(this.agentDir, "models.json"), providerId, undefined);
      await removePersistedProviderDiscovery(join(this.agentDir, "discovered-models.json"), providerId);
    } else {
      await this.discoverProviderModelsIfConfigured(providerId, normalized);
    }
    this.authStorage.set(providerId, { type: "api_key", key: normalized });
    await this.refreshModelRegistry();
    await context.resourceLoader.reload();
    await this.autoEnableModelsForAuthenticatedProviders(context, [providerId]);
    return this.buildSnapshot(context);
  }

  async setProviderBaseUrl(workspace: WorkspaceRef, providerId: string, baseUrl: string): Promise<RuntimeSnapshot> {
    const context = await this.ensureContext(workspace);
    const normalized = baseUrl.trim();
    if (normalized && !isLikelyHttpUrl(normalized)) {
      throw new Error("Base URL must start with http:// or https://.");
    }
    if (normalized) {
      const apiKey = await this.authStorage.getApiKey(providerId, { includeFallback: false });
      if (apiKey) {
        await this.discoverAndPersistProviderModels(providerId, normalized, apiKey);
      }
      await updateModelsJsonProviderBaseUrl(join(this.agentDir, "models.json"), providerId, normalized);
    } else {
      await updateModelsJsonProviderBaseUrl(join(this.agentDir, "models.json"), providerId, undefined);
      await removePersistedProviderDiscovery(join(this.agentDir, "discovered-models.json"), providerId);
    }
    await this.refreshModelRegistry();
    await context.resourceLoader.reload();
    await this.autoEnableModelsForAuthenticatedProviders(context, [providerId]);
    return this.buildSnapshot(context);
  }

  async setDefaultModel(
    workspace: WorkspaceRef,
    selection: {
      readonly provider: string;
      readonly modelId: string;
    },
  ): Promise<RuntimeSnapshot> {
    const context = await this.ensureContext(workspace);
    context.settingsManager.setDefaultModelAndProvider(selection.provider, selection.modelId);
    await context.settingsManager.flush();
    return this.buildSnapshot(context);
  }

  async setProjectDefaultModel(
    workspace: WorkspaceRef,
    selection: {
      readonly provider: string;
      readonly modelId: string;
    },
  ): Promise<RuntimeSnapshot> {
    const context = await this.ensureContext(workspace);
    const settingsManager = context.settingsManager as unknown as ProjectWritableSettingsManager;
    const projectSettings = context.settingsManager.getProjectSettings() as Record<string, unknown>;
    projectSettings.defaultProvider = selection.provider;
    projectSettings.defaultModel = selection.modelId;
    settingsManager.markProjectModified("defaultProvider");
    settingsManager.markProjectModified("defaultModel");
    settingsManager.saveProjectSettings(projectSettings);
    await context.settingsManager.flush();
    context.settingsManager.reload();
    return this.buildSnapshot(context);
  }

  async setDefaultThinkingLevel(
    workspace: WorkspaceRef,
    thinkingLevel: RuntimeSettingsSnapshot["defaultThinkingLevel"],
  ): Promise<RuntimeSnapshot> {
    const context = await this.ensureContext(workspace);
    if (!thinkingLevel) {
      throw new Error("Thinking level is required.");
    }
    context.settingsManager.setDefaultThinkingLevel(thinkingLevel);
    await context.settingsManager.flush();
    return this.buildSnapshot(context);
  }

  async setProjectDefaultThinkingLevel(
    workspace: WorkspaceRef,
    thinkingLevel: RuntimeSettingsSnapshot["defaultThinkingLevel"],
  ): Promise<RuntimeSnapshot> {
    const context = await this.ensureContext(workspace);
    if (!thinkingLevel) {
      throw new Error("Thinking level is required.");
    }
    const settingsManager = context.settingsManager as unknown as ProjectWritableSettingsManager;
    const projectSettings = context.settingsManager.getProjectSettings() as Record<string, unknown>;
    projectSettings.defaultThinkingLevel = thinkingLevel;
    settingsManager.markProjectModified("defaultThinkingLevel");
    settingsManager.saveProjectSettings(projectSettings);
    await context.settingsManager.flush();
    context.settingsManager.reload();
    return this.buildSnapshot(context);
  }

  async setEnableSkillCommands(workspace: WorkspaceRef, enabled: boolean): Promise<RuntimeSnapshot> {
    const context = await this.ensureContext(workspace);
    context.settingsManager.setEnableSkillCommands(enabled);
    await context.settingsManager.flush();
    await context.resourceLoader.reload();
    return this.buildSnapshot(context);
  }

  async setScopedModelPatterns(workspace: WorkspaceRef, patterns: readonly string[]): Promise<RuntimeSnapshot> {
    const context = await this.ensureContext(workspace);
    context.settingsManager.setEnabledModels(patterns.length > 0 ? [...patterns] : undefined);
    await context.settingsManager.flush();
    return this.buildSnapshot(context);
  }

  async setProjectScopedModelPatterns(workspace: WorkspaceRef, patterns: readonly string[]): Promise<RuntimeSnapshot> {
    const context = await this.ensureContext(workspace);
    const settingsManager = context.settingsManager as unknown as ProjectWritableSettingsManager;
    const projectSettings = context.settingsManager.getProjectSettings() as Record<string, unknown>;
    projectSettings.enabledModels = patterns.length > 0 ? [...patterns] : undefined;
    settingsManager.markProjectModified("enabledModels");
    settingsManager.saveProjectSettings(projectSettings);
    await context.settingsManager.flush();
    context.settingsManager.reload();
    return this.buildSnapshot(context);
  }

  async getGlobalModelSettings(workspace: WorkspaceRef): Promise<ModelSettingsSnapshot> {
    const context = await this.ensureContext(workspace);
    return toModelSettingsSnapshot(context.settingsManager.getGlobalSettings() as Record<string, unknown>);
  }

  async getCurrentModelSettings(workspace: WorkspaceRef): Promise<ModelSettingsSnapshot> {
    const globalSettings = await readJsonRecord(join(this.agentDir, "settings.json"));
    const projectSettings = await readJsonRecord(join(workspace.path, ".pi", "settings.json"));
    const globalModelSettings = toModelSettingsSnapshot(globalSettings);
    const projectModelSettings = toModelSettingsSnapshot(projectSettings);
    const snapshot: {
      defaultProvider?: string;
      defaultModelId?: string;
      defaultThinkingLevel?: ModelSettingsSnapshot["defaultThinkingLevel"];
      enabledModelPatterns: readonly string[];
    } = {
      enabledModelPatterns: Array.isArray(projectSettings.enabledModels)
        ? projectModelSettings.enabledModelPatterns
        : globalModelSettings.enabledModelPatterns,
    };

    if (Object.prototype.hasOwnProperty.call(projectSettings, "defaultProvider")) {
      if (projectModelSettings.defaultProvider) {
        snapshot.defaultProvider = projectModelSettings.defaultProvider;
      }
    } else if (globalModelSettings.defaultProvider) {
      snapshot.defaultProvider = globalModelSettings.defaultProvider;
    }

    if (Object.prototype.hasOwnProperty.call(projectSettings, "defaultModel")) {
      if (projectModelSettings.defaultModelId) {
        snapshot.defaultModelId = projectModelSettings.defaultModelId;
      }
    } else if (globalModelSettings.defaultModelId) {
      snapshot.defaultModelId = globalModelSettings.defaultModelId;
    }

    if (Object.prototype.hasOwnProperty.call(projectSettings, "defaultThinkingLevel")) {
      if (projectModelSettings.defaultThinkingLevel) {
        snapshot.defaultThinkingLevel = projectModelSettings.defaultThinkingLevel;
      }
    } else if (globalModelSettings.defaultThinkingLevel) {
      snapshot.defaultThinkingLevel = globalModelSettings.defaultThinkingLevel;
    }

    return snapshot;
  }

  async setSkillEnabled(workspace: WorkspaceRef, filePath: string, enabled: boolean): Promise<RuntimeSnapshot> {
    const context = await this.ensureContext(workspace);
    const resolvedPaths = await this.resolveRuntimePaths(context);
    const resource = resolvedPaths.skills.find((entry) => resolve(entry.path) === resolve(filePath));
    if (!resource) {
      throw new Error(`Unknown skill: ${filePath}`);
    }

    this.toggleResource(context, resource, enabled, "skill");
    await context.settingsManager.flush();
    await context.resourceLoader.reload();
    return this.buildSnapshot(context);
  }

  async setExtensionEnabled(workspace: WorkspaceRef, filePath: string, enabled: boolean): Promise<RuntimeSnapshot> {
    const context = await this.ensureContext(workspace);
    const resolvedPaths = await this.resolveRuntimePaths(context);
    const resource = resolvedPaths.extensions.find((entry) => resolve(entry.path) === resolve(filePath));
    if (!resource) {
      throw new Error(`Unknown extension: ${filePath}`);
    }

    this.toggleResource(context, resource, enabled, "extension");
    await context.settingsManager.flush();
    await context.resourceLoader.reload();
    return this.buildSnapshot(context);
  }

  private async ensureContext(workspace: WorkspaceRef): Promise<RuntimeContext> {
    const existing = this.contexts.get(workspace.workspaceId);
    if (existing) {
      return existing;
    }

    let settingsManager = SettingsManager.create(workspace.path, this.agentDir);
    let packageManager = new DefaultPackageManager({
      cwd: workspace.path,
      agentDir: this.agentDir,
      settingsManager,
    });
    let resourceLoader = new DefaultResourceLoader({
      cwd: workspace.path,
      agentDir: this.agentDir,
      settingsManager,
    });
    try {
      await resourceLoader.reload();
    } catch (error) {
      if (!isGlobalNpmLookupError(error)) {
        throw error;
      }

      const fallbackSettingsManager = createSettingsManagerWithoutNpmPackages(settingsManager);
      if (!fallbackSettingsManager) {
        throw error;
      }

      console.warn(
        `[pi-gui] Falling back to runtime resource loading without npm package sources for ${workspace.path}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );

      settingsManager = fallbackSettingsManager;
      packageManager = new DefaultPackageManager({
        cwd: workspace.path,
        agentDir: this.agentDir,
        settingsManager,
      });
      resourceLoader = new DefaultResourceLoader({
        cwd: workspace.path,
        agentDir: this.agentDir,
        settingsManager,
      });
      await resourceLoader.reload();
    }

    const context: RuntimeContext = {
      workspace,
      settingsManager,
      packageManager,
      resourceLoader,
    };
    this.contexts.set(workspace.workspaceId, context);
    return context;
  }

  private async buildSnapshot(context: RuntimeContext): Promise<RuntimeSnapshot> {
    await this.refreshModelRegistry();
    const resolvedPaths = await this.resolveRuntimePaths(context);
    const [skills, extensions, providers, models] = await Promise.all([
      this.buildSkillRecords(context, resolvedPaths.skills),
      this.buildExtensionRecords(context, resolvedPaths.extensions),
      this.buildProviderRecords(),
      this.buildModelRecords(),
    ]);

    const defaultProvider = context.settingsManager.getDefaultProvider();
    const defaultModelId = context.settingsManager.getDefaultModel();
    const defaultThinkingLevel = context.settingsManager.getDefaultThinkingLevel();
    const settings: RuntimeSettingsSnapshot = {
      ...(defaultProvider ? { defaultProvider } : {}),
      ...(defaultModelId ? { defaultModelId } : {}),
      ...(defaultThinkingLevel ? { defaultThinkingLevel } : {}),
      enableSkillCommands: context.settingsManager.getEnableSkillCommands(),
      enabledModelPatterns: context.settingsManager.getEnabledModels() ?? [],
    };

    return {
      workspace: context.workspace,
      providers,
      models,
      skills,
      extensions,
      settings,
    };
  }

  private async resolveRuntimePaths(context: RuntimeContext): Promise<ResolvedPaths> {
    try {
      return await context.packageManager.resolve();
    } catch (error) {
      if (!isGlobalNpmLookupError(error)) {
        throw error;
      }

      const fallbackSettingsManager = createSettingsManagerWithoutNpmPackages(context.settingsManager);
      if (!fallbackSettingsManager) {
        throw error;
      }

      console.warn(
        `[pi-gui] Falling back to runtime package resolution without npm package sources for ${context.workspace.path}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );

      const fallbackPackageManager = new DefaultPackageManager({
        cwd: context.workspace.path,
        agentDir: this.agentDir,
        settingsManager: fallbackSettingsManager,
      });
      return fallbackPackageManager.resolve();
    }
  }

  private async buildProviderRecords(): Promise<readonly RuntimeProviderRecord[]> {
    const oauthProviders = new Map(this.authStorage.getOAuthProviders().map((provider) => [provider.id, provider]));
    const providerBaseUrls = await readProviderBaseUrls(join(this.agentDir, "models.json"));
    const providerIds = new Set<string>([
      ...this.modelRegistry.getAll().map((model) => model.provider),
      ...oauthProviders.keys(),
      ...this.authStorage.list(),
      ...providerBaseUrls.keys(),
    ]);

    return [...providerIds]
      .sort((left, right) => left.localeCompare(right))
      .map((providerId) => {
        const auth = this.authStorage.get(providerId);
        const oauthProvider = oauthProviders.get(providerId);
        const apiKeySetupSupported = providerSupportsDesktopApiKeySetup(providerId) || providerBaseUrls.has(providerId);
        const providerAuthStatus = this.modelRegistry.getProviderAuthStatus(providerId);
        const hasAuth = providerAuthStatus.configured || this.authStorage.hasAuth(providerId);
        const baseUrl = providerBaseUrls.get(providerId);
        return {
          id: providerId,
          name: oauthProvider?.name ?? providerId,
          hasAuth,
          authType: auth?.type ?? "none",
          authSource: inferProviderAuthSource(auth, providerAuthStatus, apiKeySetupSupported),
          oauthSupported: Boolean(oauthProvider),
          apiKeySetupSupported,
          ...(baseUrl ? { baseUrl } : {}),
        };
      });
  }

  private async buildModelRecords(): Promise<readonly RuntimeModelRecord[]> {
    const availableKeys = new Set(
      (await this.modelRegistry.getAvailable()).map((model) => `${model.provider}:${model.id}`),
    );
    const providers = new Map((await this.buildProviderRecords()).map((provider) => [provider.id, provider]));

    return this.modelRegistry
      .getAll()
      .map<RuntimeModelRecord>((model) => {
        const provider = providers.get(model.provider);
        return {
          providerId: model.provider,
          providerName: provider?.name ?? model.provider,
          modelId: model.id,
          label: model.name,
          available: availableKeys.has(`${model.provider}:${model.id}`),
          authType: provider?.authType ?? "none",
          reasoning: Boolean(model.reasoning),
          supportsImages: model.input.includes("image"),
        };
      })
      .sort((left, right) =>
        left.providerId === right.providerId
          ? left.modelId.localeCompare(right.modelId)
          : left.providerId.localeCompare(right.providerId),
      );
  }

  private async refreshModelRegistry(): Promise<void> {
    this.modelRegistry.refresh();
    await this.applyPersistedDiscoveredModels();
  }

  private async discoverProviderModelsIfConfigured(providerId: string, apiKeyOverride?: string): Promise<void> {
    const baseUrl = (await readProviderBaseUrls(join(this.agentDir, "models.json"))).get(providerId);
    if (!baseUrl) {
      return;
    }
    const apiKey = apiKeyOverride ?? await this.authStorage.getApiKey(providerId, { includeFallback: false });
    if (!apiKey) {
      throw new Error(`API key is required before discovering models for ${providerId}.`);
    }

    await this.discoverAndPersistProviderModels(providerId, baseUrl, apiKey);
  }

  private async discoverAndPersistProviderModels(providerId: string, baseUrl: string, apiKey: string): Promise<void> {
    const existingModels = this.modelRegistry.getAll();
    const providerModels = existingModels.filter((model) => model.provider === providerId);
    const existingById = new Map(providerModels.map((model) => [model.id, model] as const));
    const discoveredModels = await fetchOpenAiCompatibleModels(baseUrl, apiKey);
    const models = discoveredModels.map<DiscoveredModelConfig>((model) => {
      const existing = existingById.get(model.id);
      return {
        id: model.id,
        name: existing?.name ?? model.name ?? model.id,
        api: OPENAI_COMPATIBLE_MODEL_API,
        reasoning: existing?.reasoning ?? inferReasoningSupport(model.id),
        input: existing?.input ?? ["text"],
        contextWindow: existing?.contextWindow ?? 128000,
        maxTokens: existing?.maxTokens ?? 16384,
      };
    });

    await writePersistedProviderDiscovery(join(this.agentDir, "discovered-models.json"), providerId, {
      baseUrl,
      discoveredAt: new Date().toISOString(),
      models,
    });
  }

  private async applyPersistedDiscoveredModels(): Promise<void> {
    const discoveredModelsPath = join(this.agentDir, "discovered-models.json");
    const [providerBaseUrls, discoveredConfig] = await Promise.all([
      readProviderBaseUrls(join(this.agentDir, "models.json")),
      readDiscoveredModelsConfig(discoveredModelsPath),
    ]);
    const discoveredProviders = Object.entries(discoveredConfig.providers ?? {}).filter(([providerId, provider]) =>
      provider.models.length > 0 && providerBaseUrls.get(providerId) === provider.baseUrl,
    );
    if (discoveredProviders.length === 0) {
      return;
    }

    const normalizedDiscoveredProviders = discoveredProviders.map(([providerId, provider]) => {
      const normalizedProvider = normalizeOpenAiCompatibleDiscoveredProvider(provider);
      return {
        providerId,
        provider: normalizedProvider,
        changed: normalizedProvider !== provider,
      };
    });
    await Promise.all(
      normalizedDiscoveredProviders
        .filter(({ changed }) => changed)
        .map(({ providerId, provider }) =>
          writePersistedProviderDiscovery(discoveredModelsPath, providerId, provider),
        ),
    );

    const registry = this.modelRegistry as unknown as { models?: ReturnType<ModelRegistry["getAll"]> };
    const currentModels = this.modelRegistry.getAll();
    const replacedProviderIds = new Set(normalizedDiscoveredProviders.map(({ providerId }) => providerId));
    const baseModels = currentModels.filter((model) => !replacedProviderIds.has(model.provider));

    registry.models = [
      ...baseModels,
      ...normalizedDiscoveredProviders.flatMap(({ providerId, provider }) =>
        provider.models.map((model) => ({
          id: model.id,
          name: model.name ?? model.id,
          api: model.api ?? OPENAI_COMPATIBLE_MODEL_API,
          provider: providerId,
          baseUrl: provider.baseUrl,
          reasoning: model.reasoning ?? false,
          input: [...(model.input ?? ["text"])],
          cost: {
            input: 0,
            output: 0,
            cacheRead: 0,
            cacheWrite: 0,
          },
          contextWindow: model.contextWindow ?? 128000,
          maxTokens: model.maxTokens ?? 16384,
        })),
      ),
    ];
  }

  private async autoEnableModelsForAuthenticatedProviders(
    context: RuntimeContext,
    providerIds?: readonly string[],
  ): Promise<void> {
    const currentPatterns = context.settingsManager.getEnabledModels() ?? [];
    if (currentPatterns.length === 0) {
      return;
    }

    const providers = await this.buildProviderRecords();
    const models = await this.buildModelRecords();
    const hasSelectableModels = models.some((model) =>
      model.available && currentPatterns.includes(`${model.providerId}/${model.modelId}`),
    );
    const candidateProviderIds =
      providerIds && providerIds.length > 0
        ? providerIds
        : hasSelectableModels
          ? []
          : providers
              .filter((provider) => provider.hasAuth)
              .map((provider) => provider.id);
    if (candidateProviderIds.length === 0) {
      return;
    }

    const candidateProviderSet = new Set(candidateProviderIds);
    const nextPatterns = mergeEnabledModelPatterns(
      currentPatterns,
      models
        .filter((model) => model.available && candidateProviderSet.has(model.providerId))
        .map((model) => `${model.providerId}/${model.modelId}`),
    );
    if (nextPatterns.length === currentPatterns.length) {
      return;
    }

    context.settingsManager.setEnabledModels([...nextPatterns]);
    await context.settingsManager.flush();
  }

  private async buildSkillRecords(
    context: RuntimeContext,
    resolvedSkills: readonly ResolvedResource[],
  ): Promise<readonly RuntimeSkillRecord[]> {
    const loadedSkills = new Map(
      context.resourceLoader
        .getSkills()
        .skills.map((skill) => [resolve(skill.filePath), skill] as const),
    );

    const records = await Promise.all(
      resolvedSkills.map(async (resource) => {
        const filePath = resolve(resource.path);
        const loaded = loadedSkills.get(filePath);
        const fallback = loaded ? undefined : await readSkillMetadata(filePath);
        const name = loaded?.name ?? fallback?.name ?? inferSkillName(filePath);
        const description = loaded?.description ?? fallback?.description ?? "No description provided.";
        const disableModelInvocation = loaded?.disableModelInvocation ?? fallback?.disableModelInvocation ?? false;

        return {
          name,
          description,
          filePath,
          baseDir: loaded?.baseDir ?? dirname(filePath),
          source: resource.metadata.source,
          enabled: resource.enabled,
          disableModelInvocation,
          slashCommand: skillSlashCommand(name),
        } satisfies RuntimeSkillRecord;
      }),
    );

    return records.sort((left: RuntimeSkillRecord, right: RuntimeSkillRecord) => left.name.localeCompare(right.name));
  }

  private async buildExtensionRecords(
    context: RuntimeContext,
    resolvedExtensions: readonly ResolvedResource[],
  ): Promise<readonly RuntimeExtensionRecord[]> {
    const loadedResult = context.resourceLoader.getExtensions();
    const packageDisplayNameCache = new Map<string, Promise<string | undefined>>();
    const loadedByPath = new Map(
      loadedResult.extensions.map((extension) => [resolve(extension.resolvedPath || extension.path), extension] as const),
    );
    const diagnosticsByPath = new Map<string, RuntimeExtensionDiagnostic[]>();

    for (const error of loadedResult.errors) {
      const diagnostics = diagnosticsByPath.get(resolve(error.path)) ?? [];
      diagnostics.push({
        type: "error",
        message: error.error,
        path: error.path,
      });
      diagnosticsByPath.set(resolve(error.path), diagnostics);
    }

    const records = await Promise.all(
      resolvedExtensions.map<Promise<RuntimeExtensionRecord>>(async (resource) => {
        const path = resolve(resource.path);
        const loaded = loadedByPath.get(path);
        return {
          path,
          displayName: await inferExtensionDisplayName(path, resource.metadata, packageDisplayNameCache),
          enabled: resource.enabled,
          sourceInfo: toRuntimeSourceInfo(path, resource.metadata),
          commands: loaded ? [...loaded.commands.keys()].sort((left, right) => left.localeCompare(right)) : [],
          tools: loaded
            ? [...loaded.tools.values()]
                .map((tool) => tool.definition.name)
                .sort((left, right) => left.localeCompare(right))
            : [],
          flags: loaded ? [...loaded.flags.keys()].sort((left, right) => left.localeCompare(right)) : [],
          shortcuts: loaded ? [...loaded.shortcuts.keys()].sort((left, right) => left.localeCompare(right)) : [],
          diagnostics: diagnosticsByPath.get(path) ?? [],
        };
      }),
    );

    return records.sort((left, right) =>
      left.displayName === right.displayName
        ? left.path.localeCompare(right.path)
        : left.displayName.localeCompare(right.displayName),
    );
  }

  private toggleResource(
    context: RuntimeContext,
    resource: ResolvedResource,
    enabled: boolean,
    kind: ToggleableResourceKind,
  ): void {
    const { settingsManager } = context;
    const scope = resource.metadata.scope;
    if (scope !== "project" && scope !== "user") {
      throw new Error(`Cannot update ${kind} at scope ${scope}`);
    }
    const origin = resource.metadata.origin;
    const settings = scope === "project" ? settingsManager.getProjectSettings() : settingsManager.getGlobalSettings();
    const pattern = this.relativeResourcePattern(resource.path, resource.metadata, scope, origin);

    if (origin === "top-level") {
      const currentPaths = kind === "skill" ? [...(settings.skills ?? [])] : [...(settings.extensions ?? [])];
      const updated = replaceResourcePattern(currentPaths, pattern, enabled);
      this.setTopLevelResourcePaths(settingsManager, scope, kind, updated);
      return;
    }

    const packages = [...(settings.packages ?? [])];
    const source = resource.metadata.source;
    const packageIndex = packages.findIndex((entry) => (typeof entry === "string" ? entry : entry.source) === source);
    if (packageIndex < 0) {
      throw new Error(`${titleForResourceKind(kind)} package source not found for ${resource.path}`);
    }

    const currentPackage = packages[packageIndex];
    const nextPackage = typeof currentPackage === "string" ? { source: currentPackage } : { ...currentPackage };
    const currentPatterns = kind === "skill" ? [...(nextPackage.skills ?? [])] : [...(nextPackage.extensions ?? [])];
    const updatedPatterns = replaceResourcePattern(currentPatterns, pattern, enabled);
    if (updatedPatterns.length > 0) {
      if (kind === "skill") {
        nextPackage.skills = updatedPatterns;
      } else {
        nextPackage.extensions = updatedPatterns;
      }
    } else {
      if (kind === "skill") {
        delete nextPackage.skills;
      } else {
        delete nextPackage.extensions;
      }
    }

    const hasFilters = ["skills", "extensions", "prompts", "themes"].some((key) =>
      Object.prototype.hasOwnProperty.call(nextPackage, key),
    );
    packages[packageIndex] = (hasFilters ? nextPackage : nextPackage.source) as PackageSource;

    if (scope === "project") {
      settingsManager.setProjectPackages(packages);
    } else {
      settingsManager.setPackages(packages);
    }
  }

  private setTopLevelResourcePaths(
    settingsManager: SettingsManager,
    scope: ResourceScope,
    kind: ToggleableResourceKind,
    paths: string[],
  ): void {
    if (kind === "skill") {
      if (scope === "project") {
        settingsManager.setProjectSkillPaths(paths);
      } else {
        settingsManager.setSkillPaths(paths);
      }
      return;
    }

    if (scope === "project") {
      settingsManager.setProjectExtensionPaths(paths);
    } else {
      settingsManager.setExtensionPaths(paths);
    }
  }

  private relativeResourcePattern(
    filePath: string,
    metadata: PathMetadata,
    scope: ResourceScope,
    origin: PathMetadata["origin"],
  ): string {
    if (origin === "package") {
      const baseDir = metadata.baseDir ?? dirname(filePath);
      return relative(baseDir, filePath);
    }

    const baseDir = metadata.baseDir ?? (scope === "project" ? dirname(filePath) : this.agentDir);
    return relative(baseDir, filePath);
  }
}

async function readJsonRecord(filePath: string): Promise<Record<string, unknown>> {
  try {
    const raw = await readFile(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function writeJsonRecord(filePath: string, record: Record<string, unknown>): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
}

async function readDiscoveredModelsConfig(filePath: string): Promise<DiscoveredModelsConfig> {
  const record = await readJsonRecord(filePath);
  const providers = isObjectRecord(record.providers) ? record.providers : {};
  const parsedProviders: Record<string, DiscoveredProviderConfig> = {};
  for (const [providerId, providerConfig] of Object.entries(providers)) {
    if (!isObjectRecord(providerConfig)) {
      continue;
    }
    const baseUrl = providerConfig.baseUrl;
    const discoveredAt = providerConfig.discoveredAt;
    const models = providerConfig.models;
    if (typeof baseUrl !== "string" || typeof discoveredAt !== "string" || !Array.isArray(models)) {
      continue;
    }
    const parsedModels = models.flatMap((model): DiscoveredModelConfig[] => {
      if (!isObjectRecord(model) || typeof model.id !== "string" || !model.id.trim()) {
        return [];
      }
      const input = Array.isArray(model.input)
        ? model.input.filter((value): value is "text" | "image" => value === "text" || value === "image")
        : undefined;
      return [{
        id: model.id.trim(),
        ...(typeof model.name === "string" && model.name.trim() ? { name: model.name.trim() } : {}),
        ...(typeof model.api === "string" && model.api.trim() ? { api: model.api.trim() } : {}),
        ...(typeof model.reasoning === "boolean" ? { reasoning: model.reasoning } : {}),
        ...(input && input.length > 0 ? { input } : {}),
        ...(typeof model.contextWindow === "number" && model.contextWindow > 0
          ? { contextWindow: model.contextWindow }
          : {}),
        ...(typeof model.maxTokens === "number" && model.maxTokens > 0 ? { maxTokens: model.maxTokens } : {}),
      }];
    });
    if (parsedModels.length === 0) {
      continue;
    }
    parsedProviders[providerId] = {
      baseUrl,
      discoveredAt,
      models: parsedModels,
    };
  }
  return Object.keys(parsedProviders).length > 0 ? { providers: parsedProviders } : {};
}

async function writePersistedProviderDiscovery(
  filePath: string,
  providerId: string,
  provider: DiscoveredProviderConfig,
): Promise<void> {
  const current = await readDiscoveredModelsConfig(filePath);
  await writeJsonRecord(filePath, {
    providers: {
      ...(current.providers ?? {}),
      [providerId]: provider,
    },
  });
}

async function removePersistedProviderDiscovery(filePath: string, providerId: string): Promise<void> {
  const current = await readDiscoveredModelsConfig(filePath);
  const providers = { ...(current.providers ?? {}) };
  delete providers[providerId];
  await writeJsonRecord(filePath, Object.keys(providers).length > 0 ? { providers } : {});
}

function normalizeOpenAiCompatibleDiscoveredProvider(provider: DiscoveredProviderConfig): DiscoveredProviderConfig {
  let changed = false;
  const models = provider.models.map((model) => {
    if (model.api === OPENAI_COMPATIBLE_MODEL_API) {
      return model;
    }
    if (model.api && model.api !== OPENAI_RESPONSES_MODEL_API) {
      return model;
    }
    changed = true;
    return {
      ...model,
      api: OPENAI_COMPATIBLE_MODEL_API,
    };
  });
  return changed ? { ...provider, models } : provider;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLikelyHttpUrl(value: string): boolean {
  return value.startsWith("http://") || value.startsWith("https://");
}

async function readProviderBaseUrls(filePath: string): Promise<Map<string, string>> {
  const config = await readJsonRecord(filePath);
  const providers = isObjectRecord(config.providers) ? config.providers : {};
  const baseUrls = new Map<string, string>();
  for (const [providerId, providerConfig] of Object.entries(providers)) {
    if (!isObjectRecord(providerConfig)) {
      continue;
    }
    const baseUrl = providerConfig.baseUrl;
    if (typeof baseUrl === "string" && baseUrl.trim()) {
      baseUrls.set(providerId, baseUrl.trim());
    }
  }
  return baseUrls;
}

async function updateModelsJsonProviderBaseUrl(
  filePath: string,
  providerId: string,
  baseUrl: string | undefined,
): Promise<void> {
  const config = await readJsonRecord(filePath);
  const providers = isObjectRecord(config.providers) ? { ...config.providers } : {};
  const existingProvider = isObjectRecord(providers[providerId]) ? providers[providerId] as ModelsJsonProviderConfig : {};
  const nextProvider: Record<string, unknown> = { ...existingProvider };

  if (baseUrl) {
    nextProvider.baseUrl = baseUrl;
  } else {
    delete nextProvider.baseUrl;
  }

  if (Object.keys(nextProvider).length > 0) {
    providers[providerId] = nextProvider;
  } else {
    delete providers[providerId];
  }

  if (Object.keys(providers).length > 0) {
    config.providers = providers;
  } else {
    delete config.providers;
  }

  await writeJsonRecord(filePath, config);
}

async function fetchOpenAiCompatibleModels(
  baseUrl: string,
  apiKey: string,
): Promise<readonly OpenAiModelEntry[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(modelsEndpointForBaseUrl(baseUrl), {
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Model discovery failed with HTTP ${response.status}.`);
    }
    const payload = await response.json() as OpenAiModelsResponse;
    const models = (payload.data ?? []).flatMap((entry): OpenAiModelEntry[] => {
      if (!isObjectRecord(entry) || typeof entry.id !== "string" || !entry.id.trim()) {
        return [];
      }
      const id = entry.id.trim();
      return [{
        id,
        ...(typeof entry.name === "string" && entry.name.trim() ? { name: entry.name.trim() } : {}),
      }];
    });
    if (models.length === 0) {
      throw new Error("Model discovery returned no models.");
    }
    return dedupeModelEntries(models);
  } finally {
    clearTimeout(timeout);
  }
}

function modelsEndpointForBaseUrl(baseUrl: string): string {
  const normalized = baseUrl.replace(/\/+$/, "");
  return `${normalized}/models`;
}

function dedupeModelEntries(models: readonly OpenAiModelEntry[]): readonly OpenAiModelEntry[] {
  const byId = new Map<string, OpenAiModelEntry>();
  for (const model of models) {
    if (byId.has(model.id)) {
      continue;
    }
    byId.set(model.id, model);
  }
  return [...byId.values()];
}

function inferReasoningSupport(modelId: string): boolean {
  return /(^|[-_/])(o[1345]|gpt-5|reasoning|think|thinking)([-_/]|$)/i.test(modelId);
}

function replaceResourcePattern(patterns: readonly string[], resourcePattern: string, enabled: boolean): string[] {
  const next = patterns.filter((pattern) => stripPrefix(pattern) !== resourcePattern);
  next.push(`${enabled ? "+" : "-"}${resourcePattern}`);
  return next;
}

function stripPrefix(pattern: string): string {
  return pattern.startsWith("+") || pattern.startsWith("-") || pattern.startsWith("!") ? pattern.slice(1) : pattern;
}

async function readSkillMetadata(
  filePath: string,
): Promise<{ name?: string; description?: string; disableModelInvocation?: boolean } | undefined> {
  try {
    const raw = await readFile(filePath, "utf8");
    const frontmatter = parseFrontmatter(raw) as
      | {
          name?: string;
          description?: string;
          "disable-model-invocation"?: boolean;
        }
      | undefined;
    const body = stripFrontmatter(raw);
    const metadata: { name?: string; description?: string; disableModelInvocation?: boolean } = {};
    if (frontmatter?.name) {
      metadata.name = frontmatter.name;
    }
    const description = frontmatter?.description ?? firstNonEmptyLine(body);
    if (description) {
      metadata.description = description;
    }
    if (frontmatter?.["disable-model-invocation"] !== undefined) {
      metadata.disableModelInvocation = frontmatter["disable-model-invocation"];
    }
    return metadata;
  } catch {
    return undefined;
  }
}

function inferSkillName(filePath: string): string {
  const parent = basename(dirname(filePath));
  if (basename(filePath).toLowerCase() === "skill.md" && parent) {
    return parent;
  }
  return basename(filePath).replace(/\.md$/i, "");
}

async function inferExtensionDisplayName(
  filePath: string,
  metadata: PathMetadata,
  packageDisplayNameCache: Map<string, Promise<string | undefined>>,
): Promise<string> {
  if (metadata.origin === "package" && metadata.baseDir) {
    const packageDisplayName = await inferPackageDisplayName(metadata.baseDir, packageDisplayNameCache);
    if (packageDisplayName) {
      return packageDisplayName;
    }
  }

  return inferExtensionEntryName(filePath);
}

function inferExtensionEntryName(filePath: string): string {
  return basename(filePath).replace(/\.(c|m)?(t|j)sx?$/i, "");
}

async function inferPackageDisplayName(
  packageRoot: string,
  packageDisplayNameCache: Map<string, Promise<string | undefined>>,
): Promise<string | undefined> {
  const normalizedRoot = resolve(packageRoot);
  const cached = packageDisplayNameCache.get(normalizedRoot);
  if (cached) {
    return cached;
  }

  const pending = readPackageDisplayName(normalizedRoot);
  packageDisplayNameCache.set(normalizedRoot, pending);
  return pending;
}

async function readPackageDisplayName(packageRoot: string): Promise<string | undefined> {
  const folderName = basename(packageRoot).trim();
  const packageJson = await readJsonRecord(join(packageRoot, "package.json")) as {
    readonly displayName?: unknown;
  };
  if (typeof packageJson.displayName === "string" && packageJson.displayName.trim()) {
    return packageJson.displayName.trim();
  }

  return folderName || undefined;
}

const DESKTOP_API_KEY_PROVIDER_IDS = new Set([
  "azure-openai-responses",
  "cerebras",
  "google",
  "groq",
  "huggingface",
  "kimi-coding",
  "minimax",
  "minimax-cn",
  "mistral",
  "openai",
  "opencode",
  "opencode-go",
  "openrouter",
  "vercel-ai-gateway",
  "xai",
  "zai",
]);

function providerSupportsDesktopApiKeySetup(providerId: string): boolean {
  return DESKTOP_API_KEY_PROVIDER_IDS.has(providerId);
}

function inferProviderAuthSource(
  auth: { readonly type: "oauth" | "api_key" } | undefined,
  providerAuthStatus: AuthStatus,
  apiKeySetupSupported: boolean,
): "none" | "oauth" | "auth_file" | "env" | "external" {
  if (auth?.type === "oauth") {
    return "oauth";
  }
  if (auth?.type === "api_key") {
    return "auth_file";
  }
  switch (providerAuthStatus.source) {
    case "stored":
      return "auth_file";
    case "environment":
      return "env";
    case "fallback":
    case "models_json_command":
    case "models_json_key":
    case "runtime":
      return "external";
  }
  if (!providerAuthStatus.configured) {
    return "none";
  }
  return apiKeySetupSupported ? "env" : "external";
}

function toRuntimeSourceInfo(path: string, metadata: PathMetadata): RuntimeSourceInfo {
  return {
    path,
    source: metadata.source,
    scope: metadata.scope,
    origin: metadata.origin,
    ...(metadata.baseDir ? { baseDir: metadata.baseDir } : {}),
  };
}

function titleForResourceKind(kind: ToggleableResourceKind): string {
  return kind === "skill" ? "Skill" : "Extension";
}

function toModelSettingsSnapshot(settings: Record<string, unknown>): ModelSettingsSnapshot {
  return {
    enabledModelPatterns: Array.isArray(settings.enabledModels)
      ? settings.enabledModels.filter((value): value is string => typeof value === "string")
      : [],
    ...(typeof settings.defaultProvider === "string" ? { defaultProvider: settings.defaultProvider } : {}),
    ...(typeof settings.defaultModel === "string" ? { defaultModelId: settings.defaultModel } : {}),
    ...(typeof settings.defaultThinkingLevel === "string"
      ? { defaultThinkingLevel: settings.defaultThinkingLevel as ModelSettingsSnapshot["defaultThinkingLevel"] }
      : {}),
  } satisfies ModelSettingsSnapshot;
}

function mergeEnabledModelPatterns(
  existingPatterns: readonly string[],
  providerPatterns: readonly string[],
): readonly string[] {
  const merged = [...existingPatterns];
  const seen = new Set(existingPatterns);
  for (const pattern of providerPatterns) {
    if (seen.has(pattern)) {
      continue;
    }
    seen.add(pattern);
    merged.push(pattern);
  }
  return merged;
}

function firstNonEmptyLine(value: string): string | undefined {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
}
