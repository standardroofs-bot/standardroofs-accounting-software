import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

function getR2Config() {
  const accountId = (process.env.R2_ACCOUNT_ID || "").trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || "").trim();
  const bucket = (
    process.env.R2_BUCKET ||
    process.env.R2_BUCKET_NAME ||
    "srbooks-vault"
  ).trim();
  return { accountId, accessKeyId, secretAccessKey, bucket };
}

export function isR2Configured(): boolean {
  const { accountId, accessKeyId, secretAccessKey, bucket } = getR2Config();
  return Boolean(accountId && accessKeyId && secretAccessKey && bucket);
}

let cachedClient: S3Client | null = null;
let cachedAccountId = "";

function getR2Client(): S3Client {
  const { accountId, accessKeyId, secretAccessKey } = getR2Config();
  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error("Cloudflare R2 credentials are not configured.");
  }
  if (!cachedClient || cachedAccountId !== accountId) {
    cachedAccountId = accountId;
    cachedClient = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    });
  }
  return cachedClient;
}

export async function uploadToR2(
  key: string,
  buffer: Buffer,
  contentType: string = "application/octet-stream"
): Promise<{ key: string; bucket: string }> {
  const { bucket } = getR2Config();
  const client = getR2Client();
  const normalizedKey = key.replace(/^\/+/, "");
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: normalizedKey,
      Body: buffer,
      ContentType: contentType,
    })
  );
  return { key: normalizedKey, bucket };
}

export async function getFromR2(key: string): Promise<Buffer> {
  const { bucket } = getR2Config();
  const client = getR2Client();
  const normalizedKey = key.replace(/^\/+/, "");
  const res = await client.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: normalizedKey,
    })
  );
  if (!res.Body) {
    throw new Error(`R2 object body missing for key: ${normalizedKey}`);
  }
  const bytes = await res.Body.transformToByteArray();
  return Buffer.from(bytes);
}

export async function getSignedReadUrl(
  key: string,
  expiresInSeconds: number = 120
): Promise<string> {
  const { bucket } = getR2Config();
  const client = getR2Client();
  const normalizedKey = key.replace(/^\/+/, "");
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: normalizedKey,
  });
  return await getSignedUrl(client, command, {
    expiresIn: Math.min(Math.max(expiresInSeconds, 30), 600),
  });
}

export async function deleteFromR2(key: string): Promise<void> {
  const { bucket } = getR2Config();
  const client = getR2Client();
  const normalizedKey = key.replace(/^\/+/, "");
  await client.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: normalizedKey,
    })
  );
}
