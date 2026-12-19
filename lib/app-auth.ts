import { env } from "cloudflare:workers";

const COOKIE_NAME = "qc_session";
const encoder = new TextEncoder();

export type AppUser = { userId: string; email: string; displayName: string };

export async function hashPassword(password: string) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(password));
  return toBase64(new Uint8Array(digest));
}

function secret() {
  return env.APP_AUTH_SECRET || "development-only-change-me";
}

function toBase64(value: Uint8Array | string) {
  const bytes = typeof value === "string" ? encoder.encode(value) : value;
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function fromBase64(value: string) {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function sign(value: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toBase64(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value))));
}

export async function createSession(user: AppUser) {
  const payload = toBase64(JSON.stringify(user));
  return `${payload}.${await sign(payload)}`;
}

export async function getAppUser(request: Request): Promise<AppUser | null> {
  const trustedUserId = request.headers.get("oai-authenticated-user-id");
  if (trustedUserId) {
    const email = request.headers.get("oai-authenticated-user-email") ?? "";
    const displayName = request.headers.get("oai-authenticated-user-full-name") ?? email;
    return { userId: trustedUserId, email, displayName };
  }
  const cookie = request.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`))?.[1];
  if (!cookie) return null;
  const [payload, signature] = cookie.split(".");
  if (!payload || !signature || (await sign(payload)) !== signature) return null;
  try { return JSON.parse(new TextDecoder().decode(fromBase64(payload))) as AppUser; } catch { return null; }
}

export function sessionCookie(value: string) {
  return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=28800`;
}

export function adminCredentialsMatch(username: string, password: string) {
  return username === env.ADMIN_USERNAME && password === env.ADMIN_PASSWORD;
}
