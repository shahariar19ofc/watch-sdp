import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
const scrypt = promisify(scryptCallback);
export const token = () => randomBytes(30).toString("base64url");
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const key = (await scrypt(password, salt, 64)) as Buffer;
  return salt + "." + key.toString("hex");
}
export async function matches(password: string, stored: string | null) {
  if (!stored) return false;
  const [salt, key] = stored.split(".");
  const candidate = (await scrypt(password, salt, 64)) as Buffer;
  return timingSafeEqual(candidate, Buffer.from(key, "hex"));
}
export class ShopError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
export function requireThat(
  value: unknown,
  message: string,
  status = 400,
): asserts value {
  if (!value) throw new ShopError(message, status);
}
export const email = z
  .email()
  .max(254)
  .transform((v) => v.trim().toLowerCase());
export const password = z
  .string()
  .min(10, "Use at least 10 characters for your password.")
  .max(200);
export const str = (max = 200, min = 1) => z.string().trim().min(min).max(max);
export const id = z.uuid();
export const integer = (min = 0, max = 99999999) =>
  z.coerce.number().int().min(min).max(max);
export * from "./roles.ts";
