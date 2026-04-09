import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateTextMock } = vi.hoisted(() => ({
  generateTextMock: vi.fn(async (params: unknown) => ({
    text: "ok",
    usage: undefined,
    params,
  })),
}));

vi.mock("ai", () => ({
  generateText: generateTextMock,
  streamText: vi.fn(),
}));

vi.mock("../../providers", () => ({
  createAnthropicClientWithTopPSupport: () => (modelName: string) => modelName,
}));

import { handleTextLarge } from "../../models/text";

function createRuntime(modelName: string) {
  return {
    character: {},
    getSetting: (key: string) => {
      if (key === "ANTHROPIC_LARGE_MODEL") {
        return modelName;
      }
      return undefined;
    },
  };
}

describe("Anthropic opus 4 handling", () => {
  beforeEach(() => {
    generateTextMock.mockClear();
  });

  it("forces temperature=1 and caps maxOutputTokens for opus 4 models", async () => {
    await handleTextLarge(
      createRuntime("claude-opus-4-1-20250805") as never,
      {
        prompt: "hi",
        temperature: 0.2,
        maxTokens: 128_000,
      } as never
    );

    expect(generateTextMock).toHaveBeenCalledTimes(1);
    const params = generateTextMock.mock.calls[0]?.[0] as {
      temperature?: number;
      maxOutputTokens?: number;
    };
    expect(params.temperature).toBe(1);
    expect(params.maxOutputTokens).toBe(32_000);
  });

  it("does not apply opus 4 overrides to claude-3-opus", async () => {
    await handleTextLarge(
      createRuntime("claude-3-opus-20240229") as never,
      {
        prompt: "hi",
        temperature: 0.2,
        maxTokens: 128_000,
      } as never
    );

    expect(generateTextMock).toHaveBeenCalledTimes(1);
    const params = generateTextMock.mock.calls[0]?.[0] as {
      temperature?: number;
      maxOutputTokens?: number;
    };
    expect(params.temperature).toBe(0.2);
    expect(params.maxOutputTokens).toBe(64_000);
  });
});
