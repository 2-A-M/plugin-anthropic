import type { IAgentRuntime, ModelTypeName } from "@elizaos/core";
import { logger } from "@elizaos/core";

interface ClaudeCliResult {
  result: string;
  duration_ms: number;
  duration_api_ms: number;
  usage: {
    input_tokens: number;
    output_tokens: number;
  };
  modelUsage: Record<string, { inputTokens: number; outputTokens: number }>;
}

/**
 * Run a prompt through `claude -p` (Claude Code CLI headless mode).
 * Uses the user's Claude Max subscription — no API key needed.
 */
export async function generateViaCli(
  runtime: IAgentRuntime,
  prompt: string,
  modelName: string,
  modelType: ModelTypeName,
  maxTokens?: number,
): Promise<string> {
  const args = [
    "claude",
    "-p",
    prompt,
    "--model",
    modelName,
    "--output-format",
    "json",
  ];

  if (maxTokens) {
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

  const data: ClaudeCliResult = JSON.parse(output);

  logger.debug(
    `[Anthropic CLI] ${modelType} done in ${data.duration_ms}ms (API: ${data.duration_api_ms}ms)`,
  );

  return data.result;
}
