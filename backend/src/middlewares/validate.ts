import type { RequestHandler } from "express";
import type { z } from "zod";

/**
 * Validates a request part and stores the parsed value in res.locals so the
 * controllers always work with typed, coerced values.
 */
export function validate(
  schema: z.ZodTypeAny,
  source: "body" | "query" = "body",
): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      next(result.error);
      return;
    }
    res.locals[source] = result.data;
    next();
  };
}
