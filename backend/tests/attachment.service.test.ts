import fs from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { uploadDirectory } from "../src/config/storage";
import { attachmentService } from "../src/services/attachment.service";

const originalToken = process.env.BLOB_READ_WRITE_TOKEN;
let createdUrls: string[] = [];

function localPath(url: string): string {
  return path.join(uploadDirectory, url.slice("local:".length));
}

beforeAll(() => {
  delete process.env.BLOB_READ_WRITE_TOKEN;
});

afterEach(async () => {
  await attachmentService.remove(createdUrls).catch(() => undefined);
  createdUrls = [];
});

afterAll(() => {
  if (originalToken !== undefined) process.env.BLOB_READ_WRITE_TOKEN = originalToken;
});

describe("attachment local storage fallback", () => {
  it("round-trips arbitrary binary bytes without corruption", async () => {
    const bytes = Buffer.alloc(512);
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = index % 256;
    }

    const stored = await attachmentService.upload([
      {
        buffer: bytes,
        originalName: "Lampiran Uji.PNG",
        mimeType: "image/png",
        size: bytes.length,
      },
    ]);
    expect(stored).toHaveLength(1);
    const attachment = stored[0]!;
    createdUrls.push(attachment.url);

    expect(attachment.url.startsWith("local:")).toBe(true);
    expect(attachment.fileName).toBe("Lampiran Uji.PNG");
    expect(attachment.contentType).toBe("image/png");
    expect(path.dirname(localPath(attachment.url))).toBe(path.resolve(uploadDirectory));
    expect(await fs.promises.readFile(localPath(attachment.url))).toEqual(bytes);

    const result = await attachmentService.get(attachment.url);
    expect(result).not.toBeNull();
    const reader = result!.stream.getReader();
    const chunks: Uint8Array[] = [];
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      chunks.push(chunk.value);
    }
    expect(Buffer.concat(chunks)).toEqual(bytes);
  });

  it("removes stored files and rejects unsafe or missing local paths", async () => {
    const bytes = Buffer.from("lampiran pdf sederhana", "utf8");
    const stored = await attachmentService.upload([
      {
        buffer: bytes,
        originalName: "bukti.pdf",
        mimeType: "application/pdf",
        size: bytes.length,
      },
    ]);
    const attachment = stored[0]!;
    createdUrls.push(attachment.url);
    const filePath = localPath(attachment.url);
    expect(fs.existsSync(filePath)).toBe(true);

    await attachmentService.remove([attachment.url]);
    expect(fs.existsSync(filePath)).toBe(false);
    expect(await attachmentService.get(attachment.url)).toBeNull();
    expect(await attachmentService.get("local:../outside.txt")).toBeNull();
    expect(await attachmentService.get("local:")).toBeNull();

    await expect(
      attachmentService.remove(["local:../outside.txt", attachment.url]),
    ).resolves.toBeUndefined();
  });
});
