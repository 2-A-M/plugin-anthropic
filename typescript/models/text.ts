import type { GenerateTextParams, IAgentRuntime } from "@elizaos/core";
import { logger, ModelType } from "@elizaos/core";
import { generateText } from "ai";
import { createAnthropicClientWithTopPSupport } from "../providers";
import type { ModelName, ModelSize, ProviderOptions } from "../types";
import {
  getCoTBudget,
  getExperimentalTelemetry,
  getLargeModel,
  getSmallModel,
} from "../utils/config";
import { emitModelUsageEvent } from "../utils/events";

interface ResolvedTextParams {
  readonly prompt: string;
  readonly stopSequences: readonly string[];
  readonly maxTokens: number;
  readonly temperature: number | undefined;
  readonly topP: number | undefined;
  readonly frequencyPenalty: number;
  readonly presencePenalty: number;
  readonly providerOptions: ProviderOptions;
}

interface GenerateTextParamsWithProviderOptions extends GenerateTextParams {
  providerOptions?: ProviderOptions;
}

type AnthropicCacheControl = NonNullable<NonNullable<ProviderOptions["anthropic"]>["cacheControl"]>;

interface AnthropicUsageWithCache {
  promptTokens?: number;
  completionTokens?: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  cacheReadInputTokens?: number;
  cacheCreationInputTokens?: number;
}

function getRuntimeCacheControl(runtime: IAgentRuntime): AnthropicCacheControl | undefined {
  const ttlSetting = runtime.getSetting("ANTHROPIC_PROMPT_CACHE_TTL");
  if (typeof ttlSetting === "string") {
    const ttl = ttlSetting.trim().toLowerCase();
    if (ttl === "5m" || ttl === "1h") {
      return { type: "ephemeral", ttl };
    }
  }
  return undefined;
}

function resolveTextParams(
  params: GenerateTextParams,
  modelName: ModelName,
  cotBudget: number
): ResolvedTextParams {
  const prompt = params.prompt;
  const stopSequences = params.stopSequences ?? [];
  const frequencyPenalty = params.frequencyPenalty ?? 0.7;
  const presencePenalty = params.presencePenalty ?? 0.7;

  const hasTopP = params.topP !== undefined;
  const hasTemperature = params.temperature !== undefined;

  let temperature: number | undefined;
  let topP: number | undefined;

  if (hasTopP && hasTemperature) {
    // Anthropic only supports one at a time; prefer temperature, drop topP
    logger.warn(
      "[Anthropic] Both temperature and topP provided; using temperature only (Anthropic API limitation)."
    );
    temperature = params.temperature;
    topP = undefined;
  } else if (hasTopP) {
    topP = params.topP;
    temperature = undefined;
  } else {
    temperature = params.temperature ?? 0.7;
    topP = undefined;
  }

  const defaultMaxTokens = modelName.includes("-3-") ? 4096 : 8192;
  const maxTokens = params.maxTokens ?? defaultMaxTokens;

  const rawProviderOptions = (
    params as GenerateTextParamsWithProviderOptions
  ).providerOptions;
  const baseProviderOptions: ProviderOptions = rawProviderOptions
    ? {
        ...rawProviderOptions,
        anthropic: rawProviderOptions.anthropic
          ? { ...rawProviderOptions.anthropic }
          : undefined,
      }
    : {};

  const providerOptions: ProviderOptions =
    cotBudget > 0
      ? {
          ...baseProviderOptions,
          anthropic: {
            ...(baseProviderOptions.anthropic ?? {}),
            thinking: { type: "enabled", budgetTokens: cotBudget },
          },
        }
      : baseProviderOptions;

  return {
    prompt,
    stopSequences,
    maxTokens,
    temperature,
    topP,
    frequencyPenalty,
    presencePenalty,
    providerOptions,
  };
}

async function generateTextWithModel(
  runtime: IAgentRuntime,
  params: GenerateTextParams,
  modelName: ModelName,
  modelSize: ModelSize,
  modelType: typeof ModelType.TEXT_SMALL | typeof ModelType.TEXT_LARGE
): Promise<string> {
  const anthropic = createAnthropicClientWithTopPSupport(runtime);
  const experimentalTelemetry = getExperimentalTelemetry(runtime);
  const cotBudget = getCoTBudget(runtime, modelSize);

  logger.log(`[Anthropic] Using ${modelType} model: ${modelName}`);

  const resolved = resolveTextParams(params, modelName, cotBudget);
  const runtimeCacheControl = getRuntimeCacheControl(runtime);
  const providerOptions: ProviderOptions = {
    ...resolved.providerOptions,
    anthropic: {
      ...(resolved.providerOptions.anthropic ?? {}),
      ...(!resolved.providerOptions.anthropic?.cacheControl &&
      runtimeCacheControl
        ? { cacheControl: runtimeCacheControl }
        : {}),
    },
  };
  const anthropicProviderOptions = providerOptions.anthropic
    ? { anthropic: providerOptions.anthropic }
    : undefined;

  const agentName = resolved.providerOptions.agentName;
  const telemetryConfig = {
    isEnabled: experimentalTelemetry,
    functionId: agentName ? `agent:${agentName}` : undefined,
    metadata: agentName ? { agentName } : undefined,
  };

  const generateParams = {
    model: anthropic(modelName),
    messages: [{ role: "user" as const, content: resolved.prompt }],
    system: runtime.character.system ?? undefined,
    temperature: resolved.temperature,
    stopSequences: resolved.stopSequences as string[],
    frequencyPenalty: resolved.frequencyPenalty,
    presencePenalty: resolved.presencePenalty,
    experimental_telemetry: telemetryConfig,
    maxTokens: resolved.maxTokens,
    topP: resolved.topP,
    ...(anthropicProviderOptions
      ? { providerOptions: anthropicProviderOptions }
      : {}),
  };

  const { text, usage } = await generateText(generateParams);

  if (usage) {
    emitModelUsageEvent(
      runtime,
      modelType,
      resolved.prompt,
      usage as AnthropicUsageWithCache,
    );
  }

  return text;
}

export async function handleTextSmall(
  runtime: IAgentRuntime,
  params: GenerateTextParams
): Promise<string> {
  const modelName = getSmallModel(runtime);
  return generateTextWithModel(runtime, params, modelName, "small", ModelType.TEXT_SMALL);
}

export async function handleTextLarge(
  runtime: IAgentRuntime,
  params: GenerateTextParams
): Promise<string> {
  const modelName = getLargeModel(runtime);
  return generateTextWithModel(runtime, params, modelName, "large", ModelType.TEXT_LARGE);
}
