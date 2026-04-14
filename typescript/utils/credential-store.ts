interface OAuthToken {
  accessToken: string;
  expiresAt: number;
}

interface ClaudeCredentials {
  claudeAiOauth?: {
    accessToken: string;
    refreshToken: string;
    expiresAt: number;
    scopes: string[];
    subscriptionType: string;
    rateLimitTier: string;
  };
}

let cachedToken: OAuthToken | null = null;

/**
 * Ref: https://code.claude.com/docs/en/authentication
 */
export function getClaudeOAuthToken(): OAuthToken {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 60_000) {
    return cachedToken;
  }

  const envToken =
    getEnvVar("CLAUDE_CODE_OAUTH_TOKEN") ?? getEnvVar("ANTHROPIC_OAUTH_TOKEN");
  if (envToken) {
    cachedToken = { accessToken: envToken, expiresAt: Infinity };
    return cachedToken;
  }

  const credentials = readFromCredentialStore();
  if (!credentials?.claudeAiOauth?.accessToken) {
    throw new Error(
      "[Anthropic] Could not read Claude OAuth token. " +
        "Either set CLAUDE_CODE_OAUTH_TOKEN env var (via `claude setup-token`), " +
        "or ensure Claude Code is authenticated (run `claude auth login`).",
    );
  }

  cachedToken = {
    accessToken: credentials.claudeAiOauth.accessToken,
    expiresAt: credentials.claudeAiOauth.expiresAt,
  };
  return cachedToken;
}

export function getClaudeOAuthMeta():
  | ClaudeCredentials["claudeAiOauth"]
  | null {
  const envToken =
    getEnvVar("CLAUDE_CODE_OAUTH_TOKEN") ?? getEnvVar("ANTHROPIC_OAUTH_TOKEN");
  if (envToken) return null;

  const credentials = readFromCredentialStore();
  return credentials?.claudeAiOauth ?? null;
}

export function clearTokenCache(): void {
  cachedToken = null;
}

function getEnvVar(key: string): string | undefined {
  if (typeof process === "undefined") return undefined;
  return process.env[key];
}

function readFromCredentialStore(): ClaudeCredentials | null {
  if (typeof process === "undefined") return null;

  const { join } = require("node:path") as typeof import("node:path");
  const { homedir } = require("node:os") as typeof import("node:os");

  if (process.platform === "darwin") {
    const fromKeychain = readFromMacKeychain();
    if (fromKeychain) return fromKeychain;
  }

  const configDir =
    getEnvVar("CLAUDE_CONFIG_DIR") ?? join(homedir(), ".claude");
  const credPath = join(configDir, ".credentials.json");
  try {
    const { readFileSync } = require("node:fs") as typeof import("node:fs");
    const raw = readFileSync(credPath, "utf-8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function readFromMacKeychain(): ClaudeCredentials | null {
  try {
    const { execSync } =
      require("node:child_process") as typeof import("node:child_process");
    const raw = execSync(
      'security find-generic-password -s "Claude Code-credentials" -w',
      { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] },
    ).trim();
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
