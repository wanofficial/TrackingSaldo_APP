import type { RequestHandler } from "express";
import { authService } from "../services/auth.service";
import { unauthorized } from "../utils/errors";
import { readSessionToken } from "../utils/session";

export const requireAuth: RequestHandler = async (req, res, next) => {
  const token = readSessionToken(req);
  if (!token) {
    next(unauthorized());
    return;
  }
  try {
    res.locals.admin = await authService.validateSession(token);
    next();
  } catch (error) {
    next(error);
  }
};
