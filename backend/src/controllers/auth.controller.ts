import type { Request, Response } from "express";
import { authService } from "../services/auth.service";
import { sendSuccess } from "../utils/api-response";
import { clearSessionCookie, readSessionToken, setSessionCookie } from "../utils/session";
import type { LoginInput } from "../validators/auth.validator";

export const authController = {
  async login(req: Request, res: Response) {
    const result = await authService.login(res.locals.body as LoginInput);
    setSessionCookie(res, result.token, result.expiresAt);
    sendSuccess(res, {
      ...result.identity,
      expiresAt: result.expiresAt.toISOString(),
    });
  },

  async logout(req: Request, res: Response) {
    const token = readSessionToken(req);
    if (token) await authService.logout(token);
    clearSessionCookie(res);
    sendSuccess(res, { loggedOut: true });
  },

  async me(_req: Request, res: Response) {
    sendSuccess(res, res.locals.admin);
  },
};
