import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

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

/**
 * Get full credential metadata (subscription type, rate limit tier, etc.)
 */
export function getClaudeOAuthMeta():
  | ClaudeCredentials["claudeAiOauth"]
  | null {
  const envToken =
    getEnvVar("CLAUDE_CODE_OAUTH_TOKEN") ?? getEnvVar("ANTHROPIC_OAUTH_TOKEN");
  if (envToken) return null;

  const credentials = readFromCredentialStore();
  return credentials?.claudeAiOauth ?? null;
}

/**
 * Clear the cached token (called on 401 to force re-read from credential store).
 */
export function clearTokenCache(): void {
  cachedToken = null;
}

function getEnvVar(key: string): string | undefined {
  if (typeof process === "undefined") return undefined;
  return process.env[key];
}

function readFromCredentialStore(): ClaudeCredentials | null {
  if (typeof process === "undefined") return null;

  if (process.platform === "darwin") {
    // macOS: try Keychain first, fall back to credentials file
    const fromKeychain = readFromMacKeychain();
    if (fromKeychain) return fromKeychain;
  }

  // All platforms: ~/.claude/.credentials.json (or $CLAUDE_CONFIG_DIR/.credentials.json)
  return readCredentialsFile();
}

function readFromMacKeychain(): ClaudeCredentials | null {
  try {
    const raw = execSync(
      'security find-generic-password -s "Claude Code-credentials" -w',
      { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] },
    ).trim();
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function readCredentialsFile(): ClaudeCredentials | null {
  const configDir =
    getEnvVar("CLAUDE_CONFIG_DIR") ?? join(homedir(), ".claude");
  const credPath = join(configDir, ".credentials.json");
  try {
    const raw = readFileSync(credPath, "utf-8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
