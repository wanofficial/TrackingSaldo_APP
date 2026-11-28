import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { unauthorized } from "../utils/errors";
import { hashSessionToken } from "../utils/session";
import type { LoginInput } from "../validators/auth.validator";

export interface AuthIdentity {
  id: string;
  email: string;
}

export interface LoginResult {
  identity: AuthIdentity;
  token: string;
  expiresAt: Date;
}

export const authService = {
  async login(input: LoginInput): Promise<LoginResult> {
    const admin = await prisma.admin.findUnique({ where: { email: input.email } });
    if (!admin || !(await bcrypt.compare(input.password, admin.passwordHash))) {
      throw unauthorized("Email atau password salah.");
    }

    await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });

    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 3_600_000);
    await prisma.session.create({
      data: {
        adminId: admin.id,
        tokenHash: hashSessionToken(token),
        expiresAt,
      },
    });

    return { identity: { id: admin.id, email: admin.email }, token, expiresAt };
  },

  async validateSession(token: string): Promise<AuthIdentity> {
    const session = await prisma.session.findUnique({
      where: { tokenHash: hashSessionToken(token) },
      include: { admin: { select: { id: true, email: true } } },
    });
    if (!session || session.expiresAt <= new Date()) {
      if (session) {
        await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
      }
      throw unauthorized("Sesi tidak valid atau sudah kedaluwarsa.");
    }
    return session.admin;
  },

  async logout(token: string): Promise<void> {
    await prisma.session.deleteMany({ where: { tokenHash: hashSessionToken(token) } });
  },
};
