import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const base = "http://localhost:4000/api";
const email = process.env.SMOKE_ADMIN_EMAIL;
const password = process.env.SMOKE_ADMIN_PASSWORD;
const rateLimitMax = Number(process.env.LOGIN_RATE_LIMIT_MAX ?? 5);

if (!email || !password) {
  console.error("Set SMOKE_ADMIN_EMAIL and SMOKE_ADMIN_PASSWORD before running smoke:auth.");
  await prisma.$disconnect();
  process.exit(1);
}

let cookie = "";

function expect(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${expected}, received ${actual}`);
  }
}

async function request(method, path, body, useCookie = false) {
  const headers = {};
  if (body) headers["Content-Type"] = "application/json";
  if (useCookie && cookie) headers.Cookie = cookie;
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => null);
  console.log(`${method} ${path} -> ${response.status}`);
  return { status: response.status, payload, headers: response.headers };
}

try {
  expect((await request("GET", "/health")).status, 200, "public health");
  expect((await request("GET", "/projects")).status, 401, "protected project without cookie");
  expect((await request("GET", "/reports/export")).status, 401, "protected export without cookie");

  const wrong = await request("POST", "/auth/login", {
    email,
    password: "wrong-password-for-smoke",
  });
  expect(wrong.status, 401, "wrong password");
  expect(wrong.payload?.error?.message, "Email atau password salah.", "generic auth message");
  expect(wrong.payload?.error?.message?.includes(email), false, "no email disclosure");

  const login = await request("POST", "/auth/login", { email, password });
  expect(login.status, 200, "valid login");
  const setCookie = login.headers.get("set-cookie") ?? "";
  expect(setCookie.includes("HttpOnly"), true, "httpOnly cookie");
  expect(setCookie.includes("SameSite="), true, "sameSite cookie");
  cookie = setCookie.split(";")[0];

  const me = await request("GET", "/auth/me", undefined, true);
  expect(me.status, 200, "me with cookie");
  expect(me.payload?.data?.email, email.toLowerCase(), "me email");

  expect((await request("GET", "/projects", undefined, true)).status, 200, "project with cookie");
  expect(
    (await request("GET", "/reports/summary", undefined, true)).status,
    200,
    "report with cookie",
  );

  const logout = await request("POST", "/auth/logout", undefined, true);
  expect(logout.status, 200, "logout");

  const afterLogout = await request("GET", "/auth/me", undefined, true);
  expect(afterLogout.status, 401, "session invalidated after logout");

  const bursts = [];
  for (let index = 0; index < rateLimitMax; index += 1) {
    bursts.push(
      (
        await request("POST", "/auth/login", {
          email,
          password: "wrong-password-for-smoke",
        })
      ).status,
    );
  }
  expect(bursts.includes(429), true, "login rate limit reached");

  console.log("Auth smoke test passed.");
} finally {
  if (email) {
    await prisma.session.deleteMany({ where: { admin: { email } } });
    await prisma.admin.deleteMany({ where: { email } });
  }
  await prisma.$disconnect();
}
