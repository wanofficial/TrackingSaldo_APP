import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { del, get, put } from "@vercel/blob";
import { uploadDirectory } from "../config/storage";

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

export interface AttachmentStream {
  stream: ReadableStream<Uint8Array>;
}

const LOCAL_PREFIX = "local:";

function usesBlobStorage(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function isLocalUrl(url: string): boolean {
  return url.startsWith(LOCAL_PREFIX);
}

function localFilePath(url: string): string {
  const fileName = url.slice(LOCAL_PREFIX.length);
  // Stored names are generated UUIDs; reject anything that looks like a path.
  if (!fileName || path.basename(fileName) !== fileName) {
    throw new Error("Path lampiran lokal tidak valid.");
  }
  return path.join(uploadDirectory, fileName);
}

async function removeStoredUrls(urls: string[]): Promise<void> {
  if (urls.length === 0) return;
  const remoteUrls: string[] = [];
  const localPaths: string[] = [];
  for (const url of urls) {
    if (isLocalUrl(url)) {
      try {
        localPaths.push(localFilePath(url));
      } catch {
        // Ignore malformed legacy entries instead of blocking deletion.
      }
    } else if (url) {
      remoteUrls.push(url);
    }
  }

  await Promise.all(
    localPaths.map(async (filePath) => {
      try {
        await fs.promises.unlink(filePath);
      } catch {
        // A missing file must never block a database operation.
      }
    }),
  );
  if (remoteUrls.length) await del(remoteUrls);
}

export const attachmentService = {
  async upload(files: AttachmentFile[]): Promise<StoredAttachment[]> {
    const stored: StoredAttachment[] = [];
    try {
      if (usesBlobStorage()) {
        for (const file of files) {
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
          stored.push({
            url: result.url,
            fileName: file.originalName,
            contentType: file.mimeType,
            size: file.size,
          });
        }
        return stored;
      }

      await fs.promises.mkdir(uploadDirectory, { recursive: true });
      for (const file of files) {
        const extension = path.extname(file.originalName).toLowerCase();
        const fileName = `${randomUUID()}${extension}`;
        await fs.promises.writeFile(path.join(uploadDirectory, fileName), file.buffer);
        stored.push({
          url: `${LOCAL_PREFIX}${fileName}`,
          fileName: file.originalName,
          contentType: file.mimeType,
          size: file.size,
        });
      }
      return stored;
    } catch (error) {
      // Roll back files from the same request if a later upload fails.
      await removeStoredUrls(stored.map((attachment) => attachment.url)).catch(() => undefined);
      throw error;
    }
  },

  remove: removeStoredUrls,

  async get(url: string): Promise<AttachmentStream | null> {
    if (isLocalUrl(url)) {
      try {
        const filePath = localFilePath(url);
        await fs.promises.access(filePath, fs.constants.R_OK);
        const nodeStream = fs.createReadStream(filePath);
        return {
          stream: Readable.toWeb(nodeStream) as unknown as ReadableStream<Uint8Array>,
        };
      } catch {
        return null;
      }
    }

    const result = await get(url, { access: "private" });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    return { stream: result.stream as ReadableStream<Uint8Array> };
  },
};
