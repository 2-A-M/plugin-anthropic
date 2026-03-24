import { describe, expect, it } from "vitest";
import { executeWithRetry, formatModelError, isRetryableModelError } from "../../utils/retry";

describe("retry utilities", () => {
  it("retries retryable errors and returns the eventual result", async () => {
    let attempts = 0;

    const result = await executeWithRetry(
      "test operation",
      async () => {
        attempts += 1;
        if (attempts < 3) {
          const error = new Error("temporary overload") as Error & { statusCode: number };
          error.statusCode = 529;
          throw error;
        }

        return "ok";
      },
      {
        maxRetries: 3,
        initialDelayMs: 0,
        maxDelayMs: 0,
        backoffFactor: 2,
      }
    );

    expect(result).toBe("ok");
    expect(attempts).toBe(3);
  });

  it("does not retry non-retryable errors", async () => {
    let attempts = 0;

    await expect(
      executeWithRetry(
        "test operation",
        async () => {
          attempts += 1;
          const error = new Error("bad request") as Error & { statusCode: number };
          error.statusCode = 400;
          throw error;
        },
        {
          maxRetries: 3,
          initialDelayMs: 0,
          maxDelayMs: 0,
          backoffFactor: 2,
        }
      )
    ).rejects.toThrow("bad request");

    expect(attempts).toBe(1);
  });

  it("formats timeout errors before generic 5xx errors", () => {
    const error = new Error("gateway timeout") as Error & { statusCode: number };
    error.statusCode = 504;

    expect(formatModelError("TEXT_LARGE request", error).message).toContain("timed out");
  });

  it("detects overload and rate limit errors as retryable", () => {
    const overloadError = new Error("service overloaded") as Error & { statusCode: number };
    overloadError.statusCode = 529;

    const rateLimitError = new Error("rate limited") as Error & { statusCode: number };
    rateLimitError.statusCode = 429;

    expect(isRetryableModelError(overloadError)).toBe(true);
    expect(isRetryableModelError(rateLimitError)).toBe(true);
  });
});
