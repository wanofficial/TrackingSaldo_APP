import type { Request } from "express";

/** Express 5 types route params as string | string[]; normalize to a string. */
export function routeParam(req: Request, name: string): string {
  const value = req.params[name];
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}
