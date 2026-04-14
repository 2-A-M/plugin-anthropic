import type { IAgentRuntime, ModelTypeName } from "@elizaos/core";
import { logger } from "@elizaos/core";
import { emitModelUsageEvent } from "./events";

interface ClaudeCliModelUsage {
  inputTokens: number;
  outputTokens: number;
}

interface ClaudeCliResult {
  result: string;
  duration_ms: number;
  duration_api_ms: number;
  modelUsage: Record<string, ClaudeCliModelUsage>;
}

export interface CliGenerateResult {
  text: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  } | null;
}

/**
 * Run a prompt through `claude -p` (Claude Code CLI headless mode).
 */
export async function generateViaCli(
  runtime: IAgentRuntime,
  prompt: string,
  modelName: string,
  modelType: ModelTypeName,
  maxTokens?: number,
): Promise<CliGenerateResult> {
  const args = [
    "claude",
    "-p",
    prompt,
    "--model",
    modelName,
    "--output-format",
    "json",
  ];

  if (maxTokens != null) {
    args.push("--max-tokens", String(maxTokens));
  }

  const systemPrompt = runtime.character.system;
  if (systemPrompt) {
    args.push("--system-prompt", systemPrompt);
  }

  logger.debug(`[Anthropic CLI] ${modelType} → ${modelName}`);

  const proc = Bun.spawn(args, {
    stdout: "pipe",
    stderr: "pipe",
  });

  const [output, stderr] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);

  const exitCode = await proc.exited;

  if (exitCode !== 0) {
    throw new Error(
      `[Anthropic CLI] claude -p failed (exit ${exitCode}): ${stderr.slice(0, 500)}`,
    );
  }

  let data: ClaudeCliResult;
  try {
    data = JSON.parse(output) as ClaudeCliResult;
  } catch {
    throw new Error(
      `[Anthropic CLI] Failed to parse JSON from claude -p. Raw output: ${output.slice(0, 500)}`,
    );
  }

  logger.debug(
    `[Anthropic CLI] ${modelType} done in ${data.duration_ms}ms (API: ${data.duration_api_ms}ms)`,
  );

  const modelUsage = Object.values(data.modelUsage)[0];
  const usage = modelUsage
    ? {
        inputTokens: modelUsage.inputTokens,
        outputTokens: modelUsage.outputTokens,
        totalTokens: modelUsage.inputTokens + modelUsage.outputTokens,
      }
    : null;

  if (usage) {
    emitModelUsageEvent(runtime, modelType, prompt, {
      promptTokens: usage.inputTokens,
      completionTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
    });
  }

  return { text: data.result, usage };
}
