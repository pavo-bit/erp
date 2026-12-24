import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getEnv } from "../config/env";

const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
]);

function matchesFileSignature(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === "application/pdf") {
    return buffer.subarray(0, 4).toString("ascii") === "%PDF";
  }
  if (mimeType === "image/png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  return false;
}

export class DocumentValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "DocumentValidationError";
    this.statusCode = statusCode;
  }
}

export interface StoredPrivateDocument {
  storageKey: string;
  checksumSha256: string;
  mimeType: string;
  fileSizeBytes: number;
  adapter: "S3" | "LOCAL_PRIVATE";
}

function getPrivateLocalRoot(): string {
  const configured = process.env.PRIVATE_DOCUMENTS_DIR?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  if (process.env.NODE_ENV === "test") {
    return path.resolve(os.tmpdir(), "ssvm-private-documents");
  }
  return path.resolve(process.cwd(), "var", "private-documents");
}

function hasS3Configured(): boolean {
  const env = getEnv();
  return Boolean(
    env.AWS_S3_BUCKET &&
      env.AWS_ACCESS_KEY_ID &&
      env.AWS_SECRET_ACCESS_KEY
  );
}

export async function storePrivateAdmissionDocument(params: {
  schoolId: string;
  originalName: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<StoredPrivateDocument> {
  if (!ALLOWED_MIME_TYPES.has(params.mimeType)) {
    throw new DocumentValidationError(
      "Unsupported document MIME type. Allowed: application/pdf, image/png, image/jpeg."
    );
  }
  if (params.buffer.length === 0 || params.buffer.length > MAX_DOCUMENT_BYTES) {
    throw new DocumentValidationError(
      "Document size must be between 1 byte and 10 MB."
    );
  }
  if (!matchesFileSignature(params.buffer, params.mimeType)) {
    throw new DocumentValidationError(
      "File signature does not match declared MIME type."
    );
  }

  const checksumSha256 = crypto
    .createHash("sha256")
    .update(params.buffer)
    .digest("hex");

  const safeName = path
    .basename(params.originalName || "document")
    .replace(/[^a-zA-Z0-9._-]/g, "_");
  const storageKey = `schools/${params.schoolId}/documents/${Date.now()}-${crypto.randomUUID()}-${safeName}`;

  if (hasS3Configured()) {
    const env = getEnv();
    const client = new S3Client({
      region: env.AWS_REGION || "ap-south-1",
      credentials: {
        accessKeyId: env.AWS_ACCESS_KEY_ID!,
        secretAccessKey: env.AWS_SECRET_ACCESS_KEY!,
      },
    });
    await client.send(
      new PutObjectCommand({
        Bucket: env.AWS_S3_BUCKET!,
        Key: storageKey,
        Body: params.buffer,
        ContentType: params.mimeType,
        Metadata: {
          schoolId: params.schoolId,
          checksumSha256,
        },
      })
    );
    return {
      storageKey,
      checksumSha256,
      mimeType: params.mimeType,
      fileSizeBytes: params.buffer.length,
      adapter: "S3",
    };
  }

  const root = getPrivateLocalRoot();
  const absPath = path.resolve(root, storageKey);
  if (!absPath.startsWith(root + path.sep)) {
    throw new DocumentValidationError("Invalid storage key path", 400);
  }
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, params.buffer, { flag: "wx" });

  return {
    storageKey,
    checksumSha256,
    mimeType: params.mimeType,
    fileSizeBytes: params.buffer.length,
    adapter: "LOCAL_PRIVATE",
  };
}

export async function readPrivateAdmissionDocument(storageKey: string): Promise<Buffer | null> {
  if (hasS3Configured()) {
    const env = getEnv();
    const client = new S3Client({
      region: env.AWS_REGION || "ap-south-1",
      credentials: {
        accessKeyId: env.AWS_ACCESS_KEY_ID!,
        secretAccessKey: env.AWS_SECRET_ACCESS_KEY!,
      },
    });
    const out = await client.send(
      new GetObjectCommand({
        Bucket: env.AWS_S3_BUCKET!,
        Key: storageKey,
      })
    );
    if (!out.Body) return null;
    const chunks: Uint8Array[] = [];
    for await (const chunk of out.Body as AsyncIterable<Uint8Array>) {
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }

  const root = getPrivateLocalRoot();
  const absPath = path.resolve(root, storageKey);
  if (!absPath.startsWith(root + path.sep) || !fs.existsSync(absPath)) {
    return null;
  }
  return fs.readFileSync(absPath);
}
