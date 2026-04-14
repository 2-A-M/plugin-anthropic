import { createAnthropic } from "@ai-sdk/anthropic";
import type { IAgentRuntime } from "@elizaos/core";
import { logger } from "@elizaos/core";
import {
  getApiKeyOptional,
  getAuthMode,
  getBaseURL,
  isBrowser,
} from "../utils/config";
import {
  getClaudeOAuthToken,
  clearTokenCache,
} from "../utils/credential-store";

/**
 * Create a fetch wrapper that injects OAuth Bearer auth headers
 * and retries once on 401 (re-reading token from credential store).
 */
function createOAuthFetch(innerFetch?: typeof fetch): typeof fetch {
  const baseFetch = innerFetch ?? fetch;

  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const token = getClaudeOAuthToken();
    const headers = new Headers(init?.headers);
    headers.delete("x-api-key");
    headers.set("Authorization", `Bearer ${token.accessToken}`);
    const existingBeta = headers.get("anthropic-beta");
    headers.set(
      "anthropic-beta",
      [existingBeta, "oauth-2025-04-20"].filter(Boolean).join(", "),
    );

    const response = await baseFetch(input, { ...init, headers });

    const util5h = response.headers.get(
      "anthropic-ratelimit-unified-5h-utilization",
    );
    const util7d = response.headers.get(
      "anthropic-ratelimit-unified-7d-utilization",
    );
    const status5h = response.headers.get(
      "anthropic-ratelimit-unified-5h-status",
    );
    if (util5h) {
      const pct5h = (parseFloat(util5h) * 100).toFixed(1);
      const pct7d = util7d ? (parseFloat(util7d) * 100).toFixed(1) : "?";
      const emoji = response.status === 429 ? "🚫" : "📊";
      logger.debug(
        `[Anthropic OAuth] ${emoji} Quota: 5h=${pct5h}% (${status5h}) | 7d=${pct7d}%`,
      );
    }

    if (response.status === 429) {
      const resetTs = response.headers.get(
        "anthropic-ratelimit-unified-5h-reset",
      );
      const resetIn = resetTs
        ? Math.ceil((parseInt(resetTs) * 1000 - Date.now()) / 60000)
        : "?";
      logger.warn(
        `[Anthropic OAuth] Rate limited! Reset in ~${resetIn} minutes.`,
      );
    }

    if (response.status === 401) {
      await response.body?.cancel();
      clearTokenCache();
      const freshToken = getClaudeOAuthToken();
      headers.set("Authorization", `Bearer ${freshToken.accessToken}`);
      return baseFetch(input, { ...init, headers });
    }

    return response;
  };
}

function getApiKeyOrPlaceholder(
  runtime: IAgentRuntime,
  useOAuth: boolean,
): string | undefined {
  if (useOAuth) return "oauth-placeholder";
  return isBrowser() ? undefined : (getApiKeyOptional(runtime) ?? undefined);
}

export function createAnthropicClient(runtime: IAgentRuntime) {
  const useOAuth = getAuthMode(runtime) === "oauth";

  return createAnthropic({
    apiKey: getApiKeyOrPlaceholder(runtime, useOAuth),
    baseURL: getBaseURL(runtime),
    ...(useOAuth ? { fetch: createOAuthFetch() } : {}),
  });
}

export function createAnthropicClientWithTopPSupport(runtime: IAgentRuntime) {
  const useOAuth = getAuthMode(runtime) === "oauth";

  const topPFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init && typeof init.body === "string") {
      const body: Record<string, unknown> = JSON.parse(init.body);

      const hasTopP = Object.hasOwn(body, "top_p") && body.top_p != null;
      const hasZeroTemp =
        Object.hasOwn(body, "temperature") && body.temperature === 0;

      if (hasTopP && hasZeroTemp) {
        delete body.temperature;
        init.body = JSON.stringify(body);
      }
    }

    return fetch(input, init);
  };

  const finalFetch = useOAuth ? createOAuthFetch(topPFetch) : topPFetch;

  return createAnthropic({
    apiKey: getApiKeyOrPlaceholder(runtime, useOAuth),
    baseURL: getBaseURL(runtime),
    fetch: finalFetch as typeof fetch,
  });
}
