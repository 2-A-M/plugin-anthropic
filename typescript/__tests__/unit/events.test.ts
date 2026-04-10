import type { IAgentRuntime } from "@elizaos/core";
import { EventType } from "@elizaos/core";
import { describe, expect, it, vi } from "vitest";
import { emitModelUsageEvent } from "../../utils/events";

describe("emitModelUsageEvent", () => {
  it("emits MODEL_USED with normalized token counts", () => {
    const runtime = {
      emitEvent: vi.fn(),
    } as unknown as IAgentRuntime;

    emitModelUsageEvent(runtime, "TEXT_SMALL", "prompt", {
      inputTokens: 12,
      outputTokens: 5,
      cacheReadInputTokens: 3,
      cacheCreationInputTokens: 2,
    });

    expect(runtime.emitEvent).toHaveBeenCalledWith(EventType.MODEL_USED, {
      runtime,
      source: "anthropic",
      type: "TEXT_SMALL",
      tokens: {
        prompt: 12,
        completion: 5,
        total: 17,
        cacheRead: 3,
        cacheWrite: 2,
      },
    });
  });
});
