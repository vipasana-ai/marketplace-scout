import crypto from "node:crypto";
import { execFileSync, execSync } from "node:child_process";
import path from "node:path";
import os from "node:os";
import type { FacebookCookie } from "./types.js";

const CHROME_SALT = "saltysalt";
const CHROME_ITERATIONS = 1003;
const CHROME_KEY_LENGTH = 16;
const CHROME_IV = Buffer.alloc(16, " ");

function getChromePassword(): string {
  try {
    return execSync(
      'security find-generic-password -w -s "Chrome Safe Storage" -a "Chrome"',
      { stdio: ["pipe", "pipe", "pipe"] }
    )
      .toString()
      .trim();
  } catch {
    throw new Error(
      "Failed to get Chrome password from Keychain. " +
        "Make sure Chrome is installed and you approve the Keychain prompt."
    );
  }
}

function deriveChromeKey(password: string): Buffer {
  return crypto.pbkdf2Sync(
    password,
    CHROME_SALT,
    CHROME_ITERATIONS,
    CHROME_KEY_LENGTH,
    "sha1"
  );
}

function decryptCookieValue(encrypted: Buffer, key: Buffer): string {
  if (encrypted.length === 0) return "";

  // Check for v10 prefix (macOS Chrome encryption)
  const prefix = encrypted.slice(0, 3).toString("ascii");
  if (prefix !== "v10") {
    // Not encrypted or unknown format
    return encrypted.toString("utf8");
  }

  const data = encrypted.slice(3);
  const decipher = crypto.createDecipheriv("aes-128-cbc", key, CHROME_IV);
  decipher.setAutoPadding(false);

  let decoded = Buffer.concat([decipher.update(data), decipher.final()]);

  // Remove PKCS7 padding
  const padding = decoded[decoded.length - 1];
  if (padding && padding > 0 && padding <= 16) {
    decoded = decoded.slice(0, decoded.length - padding);
  }

  // Chrome prepends a 32-byte header to cookie values before encrypting.
  // Skip it to get the actual value.
  if (decoded.length > 32) {
    decoded = decoded.slice(32);
  }

  return decoded.toString("utf8");
}

function getCookieDbPath(profile = "Default"): string {
  return path.join(
    os.homedir(),
    "Library/Application Support/Google/Chrome",
    profile,
    "Cookies"
  );
}

export function extractChromeCookies(
  domain: string,
  profile = "Default"
): FacebookCookie[] {
  const cookiePath = getCookieDbPath(profile);

  // Chrome locks the DB while running — copy it first
  const tmpPath = path.join(os.tmpdir(), `chrome_cookies_${Date.now()}`);
  try {
    execSync(`cp "${cookiePath}" "${tmpPath}"`, {
      stdio: ["pipe", "pipe", "pipe"],
    });
  } catch {
    throw new Error(
      `Failed to copy Chrome cookie DB from ${cookiePath}. ` +
        "Make sure Chrome is installed and the profile exists."
    );
  }

  const password = getChromePassword();
  const key = deriveChromeKey(password);

  // macOS ships /usr/bin/sqlite3; using it avoids a native Node module in
  // the Claude Desktop bundle. hex() keeps the encrypted BLOB intact.
  try {
    const out = execFileSync(
      "/usr/bin/sqlite3",
      [
        "-readonly",
        "-json",
        tmpPath,
        `SELECT host_key, name, value, hex(encrypted_value) AS encrypted_hex, path, expires_utc,
                is_secure, is_httponly
         FROM cookies
         WHERE host_key LIKE '%' || '${domain.replace(/'/g, "''")}'`,
      ],
      { stdio: ["pipe", "pipe", "pipe"], maxBuffer: 16 * 1024 * 1024 }
    ).toString();
    const rows = (out.trim() ? JSON.parse(out) : []) as Array<{
      host_key: string;
      name: string;
      value: string;
      encrypted_hex: string;
      path: string;
      expires_utc: number;
      is_secure: number;
      is_httponly: number;
    }>;

    return rows.map((row) => {
      let value = row.value;
      const encrypted = Buffer.from(row.encrypted_hex ?? "", "hex");
      if (!value && encrypted.length > 0) {
        value = decryptCookieValue(encrypted, key);
      }
      return {
        host: row.host_key,
        name: row.name,
        value,
        path: row.path,
        expires: row.expires_utc,
        secure: !!row.is_secure,
        httpOnly: !!row.is_httponly,
      };
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Failed")) throw error;
    throw new Error(`Failed to read cookie database at ${tmpPath}`);
  } finally {
    try {
      execSync(`rm -f "${tmpPath}"`, { stdio: ["pipe", "pipe", "pipe"] });
    } catch {
      // cleanup failure is non-fatal
    }
  }
}

export function cookiesToHeader(cookies: FacebookCookie[]): string {
  return cookies
    .map((c) => {
      // Strip non-Latin1 chars — fetch rejects them in Cookie headers
      const safe = c.value.replace(/[^\x00-\xFF]/g, "");
      return `${c.name}=${safe}`;
    })
    .join("; ");
}

export function getCookieValue(
  cookies: FacebookCookie[],
  name: string
): string | undefined {
  return cookies.find((c) => c.name === name)?.value;
}
