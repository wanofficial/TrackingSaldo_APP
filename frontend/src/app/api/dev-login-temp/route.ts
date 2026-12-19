import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { env } from "../../../../../backend/src/config/env";
import { prisma } from "../../../../../backend/src/config/prisma";

export async function GET(request: Request) {
  // Temporary local login helper: never expose it outside development, since
  // it signs in as the first admin without any credentials.
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const url = new URL(request.url);
  if (url.searchParams.get("logout") === "1") {
    const cookieHeader = request.headers.get("cookie") ?? "";
    const escapedName = env.SESSION_COOKIE_NAME.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = cookieHeader.match(new RegExp(`(?:^|; )${escapedName}=([^;]+)`));
    if (match) {
      const tokenHash = crypto
        .createHmac("sha256", env.JWT_SECRET)
        .update(decodeURIComponent(match[1]))
        .digest("hex");
      await prisma.session.deleteMany({ where: { tokenHash } });
    }
    const response = NextResponse.json({ success: true });
    response.cookies.set(env.SESSION_COOKIE_NAME, "", { httpOnly: true, path: "/", maxAge: 0 });
    return response;
  }

  const admin = await prisma.admin.findFirst({ select: { id: true } });
  if (!admin) return NextResponse.json({ error: "no admin" }, { status: 404 });

  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHmac("sha256", env.JWT_SECRET).update(token).digest("hex");
  await prisma.session.create({
    data: {
      adminId: admin.id,
      tokenHash,
      expiresAt: new Date(Date.now() + 10 * 60_000),
    },
  });

  const response = NextResponse.redirect(new URL("/dashboard", request.url));
  response.cookies.set(env.SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: 10 * 60,
  });
  return response;
}
