import { randomUUID } from "node:crypto";
import path from "node:path";
import { del, get, put } from "@vercel/blob";

export interface AttachmentFile {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  size: number;
}

export interface StoredAttachment {
  url: string;
  fileName: string;
  contentType: string;
  size: number;
}

export const attachmentService = {
  async upload(files: AttachmentFile[]): Promise<StoredAttachment[]> {
    return Promise.all(
      files.map(async (file) => {
        const extension = path.extname(file.originalName).toLowerCase();
        const result = await put(
          `transactions/${randomUUID()}${extension}`,
          file.buffer,
          {
            access: "private",
            addRandomSuffix: true,
            contentType: file.mimeType,
          },
        );
        return {
          url: result.url,
          fileName: file.originalName,
          contentType: file.mimeType,
          size: file.size,
        };
      }),
    );
  },

  async remove(urls: string[]): Promise<void> {
    if (urls.length) await del(urls);
  },

  async get(url: string) {
    return get(url, { access: "private" });
  },
};
