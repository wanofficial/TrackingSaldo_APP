import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env";
import { authController } from "../controllers/auth.controller";
import { requireAuth } from "../middlewares/require-auth";
import { validate } from "../middlewares/validate";
import { loginSchema } from "../validators/auth.validator";

const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: env.LOGIN_RATE_LIMIT_MAX,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    error: {
      code: "RATE_LIMITED",
      message: "Terlalu banyak percobaan login. Coba lagi nanti.",
    },
  },
});

export const authRoutes = Router();

authRoutes.post("/login", loginLimiter, validate(loginSchema), authController.login);
authRoutes.post("/logout", authController.logout);
authRoutes.get("/me", requireAuth, authController.me);
