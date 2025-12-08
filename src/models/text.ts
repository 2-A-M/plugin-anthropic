import type { GenerateTextParams, IAgentRuntime, TextStreamResult } from '@elizaos/core';
import { logger, ModelType } from '@elizaos/core';
import { generateText, streamText, type LanguageModelUsage } from 'ai';
import { createAnthropicClient } from '../providers';
import { getSmallModel, getLargeModel, getExperimentalTelemetry } from '../utils/config';
import { emitModelUsageEvent } from '../utils/events';

/**
 * TEXT_SMALL model handler
 */
export async function handleTextSmall(
  runtime: IAgentRuntime,
  params: GenerateTextParams
): Promise<string | TextStreamResult> {
  const anthropic = createAnthropicClient(runtime);
  const modelName = getSmallModel(runtime);

  // Use provided maxTokens or default based on model
  const maxTokens = params.maxTokens ?? (modelName.includes('-3-') ? 4096 : 8192);

  logger.debug(`[Anthropic] TEXT_SMALL model: ${modelName}`);

  const generateParams = {
    model: anthropic(modelName),
    prompt: params.prompt,
    system: runtime.character.system ?? undefined,
    temperature: params.temperature ?? 0.7,
    maxOutputTokens: maxTokens,
    stopSequences: params.stopSequences ?? [],
    frequencyPenalty: params.frequencyPenalty ?? 0.7,
    presencePenalty: params.presencePenalty ?? 0.7,
    experimental_telemetry: { isEnabled: getExperimentalTelemetry(runtime) },
  };

  if (params.stream) {
    const result = streamText(generateParams);
    return {
      textStream: result.textStream,
      text: result.text,
      usage: result.usage.then((u: LanguageModelUsage | undefined) => u ? {
        promptTokens: u.inputTokens ?? 0,
        completionTokens: u.outputTokens ?? 0,
        totalTokens: (u.inputTokens ?? 0) + (u.outputTokens ?? 0),
      } : undefined),
      finishReason: result.finishReason,
    };
  }

  const { text, usage } = await generateText(generateParams);
  if (usage) emitModelUsageEvent(runtime, ModelType.TEXT_SMALL, params.prompt, usage);
  return text;
}

/**
 * TEXT_LARGE model handler
 */
export async function handleTextLarge(
  runtime: IAgentRuntime,
  params: GenerateTextParams
): Promise<string | TextStreamResult> {
  const anthropic = createAnthropicClient(runtime);
  const modelName = getLargeModel(runtime);

  logger.debug(`[Anthropic] TEXT_LARGE model: ${modelName}`);

  const generateParams = {
    model: anthropic(modelName),
    prompt: params.prompt,
    system: runtime.character.system ?? undefined,
    temperature: params.temperature ?? 0.7,
    maxOutputTokens: params.maxTokens ?? 8192,
    stopSequences: params.stopSequences ?? [],
    frequencyPenalty: params.frequencyPenalty ?? 0.7,
    presencePenalty: params.presencePenalty ?? 0.7,
    experimental_telemetry: { isEnabled: getExperimentalTelemetry(runtime) },
  };

  if (params.stream) {
    const result = streamText(generateParams);
    return {
      textStream: result.textStream,
      text: result.text,
      usage: result.usage.then((u: LanguageModelUsage | undefined) => u ? {
        promptTokens: u.inputTokens ?? 0,
        completionTokens: u.outputTokens ?? 0,
        totalTokens: (u.inputTokens ?? 0) + (u.outputTokens ?? 0),
      } : undefined),
      finishReason: result.finishReason,
    };
  }

  const { text, usage } = await generateText(generateParams);
  if (usage) emitModelUsageEvent(runtime, ModelType.TEXT_LARGE, params.prompt, usage);
  return text;
}
