import type { GenerateTextParams, IAgentRuntime } from "@elizaos/core";
import { logger, ModelType } from "@elizaos/core";
import { generateText } from "ai";
import { createAnthropicClientWithTopPSupport } from "../providers";
import {
  getReasoningSmallModel,
  getReasoningLargeModel,
  getExperimentalTelemetry,
  getCoTBudget,
} from "../utils/config";
import { emitModelUsageEvent } from "../utils/events";

/**
 * Shared handler for reasoning models (TEXT_REASONING_SMALL / TEXT_REASONING_LARGE).
 * Enables extended thinking by default with configurable budget.
 */
async function handleReasoning(
  runtime: IAgentRuntime,
  params: GenerateTextParams,
  modelSize: "small" | "large",
): Promise<string> {
  const { prompt, stopSequences = [], maxTokens = 16384 } = params;
  const providerOptions = (params as any).providerOptions;

  const anthropic = createAnthropicClientWithTopPSupport(runtime);
  const modelName =
    modelSize === "small"
      ? getReasoningSmallModel(runtime)
      : getReasoningLargeModel(runtime);
  const experimentalTelemetry = getExperimentalTelemetry(runtime);
  const modelType =
    modelSize === "small"
      ? ModelType.TEXT_REASONING_SMALL
      : ModelType.TEXT_REASONING_LARGE;

  logger.log(`[Anthropic] Using ${modelType} model: ${modelName}`);

  // Deep copy provider options to avoid mutation
  const resolvedProviderOptions = providerOptions
    ? JSON.parse(JSON.stringify(providerOptions))
    : {};
  const agentName = resolvedProviderOptions.agentName;

  // Enable extended thinking
  const cotBudget = getCoTBudget(runtime, modelSize);
  const defaultBudget = modelSize === "small" ? 10240 : 16384;
  const thinkingBudget = cotBudget > 0 ? cotBudget : defaultBudget;

  resolvedProviderOptions.anthropic = {
    ...(resolvedProviderOptions.anthropic || {}),
    thinking: { type: "enabled", budgetTokens: thinkingBudget },
  };

  // Temperature must be 1 when extended thinking is enabled (Anthropic API requirement)
  const { text, usage } = await generateText({
    model: anthropic(modelName),
    prompt,
    system: runtime.character.system ?? undefined,
    temperature: 1,
    stopSequences,
    maxTokens,
    providerOptions: resolvedProviderOptions,
    experimental_telemetry: {
      isEnabled: experimentalTelemetry,
      functionId: agentName ? `agent:${agentName}` : undefined,
      metadata: agentName ? { agentName } : undefined,
    },
  } as Parameters<typeof generateText>[0]);

  if (usage) {
    emitModelUsageEvent(runtime, modelType, prompt, usage);
  }

  return text;
}

/**
 * TEXT_REASONING_SMALL model handler
 */
export async function handleReasoningSmall(
  runtime: IAgentRuntime,
  params: GenerateTextParams,
): Promise<string> {
  return handleReasoning(runtime, params, "small");
}

/**
 * TEXT_REASONING_LARGE model handler
 */
export async function handleReasoningLarge(
  runtime: IAgentRuntime,
  params: GenerateTextParams,
): Promise<string> {
  return handleReasoning(runtime, params, "large");
}
