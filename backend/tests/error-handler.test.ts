import { Prisma } from "@prisma/client";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { errorHandler } from "../src/middlewares/error-handler";

function appWithError(error: unknown) {
  const app = express();
  app.get("/boom", () => {
    throw error;
  });
  app.use(errorHandler);
  return app;
}

function duplicateError(target: unknown) {
  return new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "test",
    meta: { target },
  });
}

describe("P2002 error handling", () => {
  it.each([
    ["code", "Nilai code sudah digunakan."],
    [["code", "name"], "Nilai code, name sudah digunakan."],
  ])("returns JSON 409 when meta.target is %j", async (target, message) => {
    const response = await request(appWithError(duplicateError(target))).get("/boom");
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({
      success: false,
      error: { code: "DUPLICATE", message },
    });
  });

  it("falls back to a generic target when meta is missing", async () => {
    const response = await request(appWithError(duplicateError(undefined))).get("/boom");
    expect(response.status).toBe(409);
    expect(response.body.error.message).toBe("Nilai data sudah digunakan.");
  });
});
