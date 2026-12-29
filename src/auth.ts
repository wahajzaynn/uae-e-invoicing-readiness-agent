/**
 * Password hashing (scrypt + random per-user salt) and timing-safe verification.
 * Session tokens are cryptographically random 32-byte server-side Bearer tokens.
 */
import crypto from "node:crypto";

export type UserRole = "admin" | "reviewer" | "uploader";

export interface PublicUser {
  id: number;
  company_id: number;
  email: string;
  full_name: string;
  role: UserRole;
  active: boolean;
  created_at: string;
}

export interface StoredUser extends PublicUser {
  password_hash: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    company_id: user.company_id,
    email: user.email,
    full_name: user.full_name,
    role: user.role,
    active: user.active,
    created_at: user.created_at,
  };
}

export function isValidPasswordStrength(password: string): string | null {
  if (password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  return null;
}
