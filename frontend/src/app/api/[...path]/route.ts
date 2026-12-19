import serverless from "serverless-http";
import { createApp } from "../../../../../backend/src/app";

const expressHandler = serverless(createApp(), {
  provider: "aws",
  // Base64-encode every response so Next.js receives arbitrary binary files
  // (attachments, PDF, Excel) byte-for-byte, not just the export content types.
  binary: true,
});

type LambdaResponse = {
  statusCode: number;
  headers?: Record<string, string>;
  multiValueHeaders?: Record<string, string[]>;
  cookies?: string[];
  body?: string;
  isBase64Encoded?: boolean;
};

async function dispatch(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const sourceIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "127.0.0.1";
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const body = hasBody ? Buffer.from(await request.arrayBuffer()).toString("base64") : "";

  const event = {
    version: "2.0",
    rawPath: url.pathname,
    rawQueryString: url.search.slice(1),
    headers: Object.fromEntries(request.headers.entries()),
    requestContext: {
      requestId: request.headers.get("x-vercel-id") ?? crypto.randomUUID(),
      http: {
        method: request.method,
        path: url.pathname,
        protocol: "HTTP/1.1",
        sourceIp,
        userAgent: request.headers.get("user-agent") ?? "",
      },
    },
    body,
    isBase64Encoded: hasBody,
  };

  const result = (await expressHandler(event, {})) as LambdaResponse;
  const headers = new Headers(result.headers);

  for (const [name, values] of Object.entries(result.multiValueHeaders ?? {})) {
    for (const value of values) headers.append(name, value);
  }
  for (const cookie of result.cookies ?? []) headers.append("set-cookie", cookie);

  const nullBodyStatus =
    result.statusCode === 204 || result.statusCode === 205 || result.statusCode === 304;
  const responseBody =
    nullBodyStatus || !result.body
      ? null
      : result.isBase64Encoded
        ? Uint8Array.from(Buffer.from(result.body, "base64"))
        : result.body;

  return new Response(responseBody, {
    status: result.statusCode,
    headers,
  });
}

export const GET = dispatch;
export const HEAD = dispatch;
export const POST = dispatch;
export const PUT = dispatch;
export const PATCH = dispatch;
export const DELETE = dispatch;
export const OPTIONS = dispatch;
