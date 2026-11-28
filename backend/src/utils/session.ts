import { createHmac } from "node:crypto";
import type { Request, Response } from "express";
import { env } from "../config/env";

export function hashSessionToken(token: string): string {
  return createHmac("sha256", env.JWT_SECRET).update(token).digest("hex");
}

const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: env.NODE_ENV === "production" || env.COOKIE_SAME_SITE === "none",
  sameSite: env.COOKIE_SAME_SITE,
  path: "/",
  maxAge,
});

export function readSessionToken(req: Request): string | null {
  const value = req.cookies?.[env.SESSION_COOKIE_NAME];
  return typeof value === "string" && value ? value : null;
}

export function setSessionCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(
    env.SESSION_COOKIE_NAME,
    token,
    cookieOptions(Math.max(0, expiresAt.getTime() - Date.now())),
  );
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(env.SESSION_COOKIE_NAME, cookieOptions(0));
}
