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

// Module-level cache
let cachedToken: OAuthToken | null = null;

/**
 * Get Claude OAuth token from the best available source.
 *
 * Resolution order:
 * 1. ANTHROPIC_OAUTH_TOKEN env var (works everywhere, ideal for CI)
 * 2. OS credential store (macOS Keychain / Linux libsecret / Windows Credential Manager)
 */
export function getClaudeOAuthToken(): OAuthToken {
  // Check cache validity
  if (cachedToken && Date.now() < cachedToken.expiresAt - 60_000) {
    return cachedToken;
  }

  // Priority 1: explicit env var
  const envToken = process.env.ANTHROPIC_OAUTH_TOKEN;
  if (envToken) {
    cachedToken = { accessToken: envToken, expiresAt: Infinity };
    return cachedToken;
  }

  // Priority 2: OS credential store
  const credentials = readFromCredentialStore();
  if (!credentials?.claudeAiOauth?.accessToken) {
    throw new Error(
      "[Anthropic] Could not read Claude OAuth token. " +
        "Either set ANTHROPIC_OAUTH_TOKEN env var, or ensure Claude Code is authenticated (run `claude auth login`).",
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
  const envToken = process.env.ANTHROPIC_OAUTH_TOKEN;
  if (envToken) return null; // No metadata available from env var

  const credentials = readFromCredentialStore();
  return credentials?.claudeAiOauth ?? null;
}

/**
 * Clear the cached token (called on 401 to force re-read from credential store).
 */
export function clearTokenCache(): void {
  cachedToken = null;
}

/**
 * Read credentials from the OS credential store based on platform.
 */
function readFromCredentialStore(): ClaudeCredentials | null {
  switch (process.platform) {
    case "darwin":
      return readFromMacKeychain();
    case "linux":
      return readFromLinux();
    case "win32":
      return readFromWindows();
    default:
      throw new Error(
        `[Anthropic] Unsupported platform "${process.platform}" for credential store. ` +
          "Use ANTHROPIC_OAUTH_TOKEN env var instead.",
      );
  }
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

function readFromLinux(): ClaudeCredentials | null {
  // Try libsecret first
  try {
    const raw = execSync(
      'secret-tool lookup service "Claude Code-credentials"',
      { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] },
    ).trim();
    if (raw) return JSON.parse(raw);
  } catch {
    // libsecret not available or entry not found
  }

  // Fallback: config file
  return readFromConfigFile(
    join(homedir(), ".config", "claude-code", "credentials.json"),
  );
}

function readFromWindows(): ClaudeCredentials | null {
  // Try PowerShell credential manager
  try {
    const raw = execSync(
      "powershell -NoProfile -Command \"(Get-StoredCredential -Target 'Claude Code-credentials' -AsCredentialObject).Password\"",
      { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] },
    ).trim();
    if (raw) return JSON.parse(raw);
  } catch {
    // PowerShell not available or entry not found
  }

  // Fallback: config file
  const appData = process.env.APPDATA || join(homedir(), "AppData", "Roaming");
  return readFromConfigFile(join(appData, "claude-code", "credentials.json"));
}

function readFromConfigFile(path: string): ClaudeCredentials | null {
  try {
    const raw = readFileSync(path, "utf-8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
