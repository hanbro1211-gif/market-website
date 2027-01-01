import "server-only";
import {
  AbortMultipartUploadCommand, CompleteMultipartUploadCommand, CreateMultipartUploadCommand,
  DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client, UploadPartCommand,
} from "@aws-sdk/client-s3";
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { supabaseStorageMode, supabaseStorageConfigured, privateBucket, privateSignedUrl } from "./supabase-private";
import { TEST_ORIGINALS_BUCKET, TEST_PREVIEWS_BUCKET } from "@/lib/uploads/private-test";

/**
 * Storage adapter for Cloudflare R2 (preferred) or any S3-compatible service.
 *  R2:  R2_ACCOUNT_ID + R2_ACCESS_KEY_ID + R2_SECRET_ACCESS_KEY
 *  S3:  S3_ENDPOINT (optional for AWS) + S3_REGION + the same key variables
 * Buckets: originals (private), staging previews (private; signed URLs). Public previews use authorized, short-lived signed staging URLs.
 */
export const BUCKETS = {
  get originals() { return supabaseStorageMode() ? TEST_ORIGINALS_BUCKET : process.env.S3_BUCKET_ORIGINALS ?? process.env.R2_BUCKET_ORIGINALS ?? ""; },
  get staging() { return supabaseStorageMode() ? TEST_PREVIEWS_BUCKET : process.env.S3_BUCKET_STAGING ?? process.env.R2_BUCKET_STAGING ?? ""; },
};

export function storageConfigured(): boolean {
  if (supabaseStorageMode()) return supabaseStorageConfigured();
  const e = process.env;
  const endpoint = e.S3_ENDPOINT || (e.R2_ACCOUNT_ID ? `https://${e.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : "");
  const accessKey = e.S3_ACCESS_KEY_ID || e.AWS_ACCESS_KEY_ID || e.R2_ACCESS_KEY_ID;
  const secretKey = e.S3_SECRET_ACCESS_KEY || e.AWS_SECRET_ACCESS_KEY || e.R2_SECRET_ACCESS_KEY;
  const originals = e.S3_BUCKET_ORIGINALS || e.R2_BUCKET_ORIGINALS;
  const staging = e.S3_BUCKET_STAGING || e.R2_BUCKET_STAGING;
  return Boolean(endpoint && accessKey && secretKey && originals && staging && originals !== staging);
}

let client: S3Client | null = null;
function s3() {
  if (supabaseStorageMode() || !storageConfigured()) throw new Error("S3 storage is not configured");
  client ??= new S3Client({
    region: process.env.S3_REGION ?? "us-west-004",
    endpoint: process.env.S3_ENDPOINT || (process.env.R2_ACCOUNT_ID ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : undefined),
    credentials: {
      accessKeyId: (process.env.S3_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID || process.env.R2_ACCESS_KEY_ID)!,
      secretAccessKey: (process.env.S3_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY || process.env.R2_SECRET_ACCESS_KEY)!,
    },
    forcePathStyle: Boolean(process.env.S3_ENDPOINT),
    // Newer SDK versions add CRC32 checksums to presigned URLs, which browsers/R2 reject.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return client;
}

export async function createMultipart(bucket: string, key: string, contentType: string): Promise<string> {
  const r = await s3().send(new CreateMultipartUploadCommand({ Bucket: bucket, Key: key, ContentType: contentType }));
  if (!r.UploadId) throw new Error("No upload id returned");
  return r.UploadId;
}

export function presignPart(bucket: string, key: string, uploadId: string, partNumber: number) {
  return getSignedUrl(s3(), new UploadPartCommand({ Bucket: bucket, Key: key, UploadId: uploadId, PartNumber: partNumber }), { expiresIn: 3600 });
}

export async function completeMultipart(bucket: string, key: string, uploadId: string, parts: { PartNumber: number; ETag: string }[]) {
  await s3().send(new CompleteMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: uploadId, MultipartUpload: { Parts: parts } }));
}

export async function abortMultipart(bucket: string, key: string, uploadId: string) {
  await s3().send(new AbortMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: uploadId }));
}

export async function headObject(bucket: string, key: string) {
  const r = await s3().send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  return { size: Number(r.ContentLength ?? 0) };
}

export async function getRange(bucket: string, key: string, bytes = 4096): Promise<Uint8Array> {
  const r = await s3().send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: `bytes=0-${bytes - 1}` }));
  return r.Body!.transformToByteArray();
}

export async function getObjectBuffer(bucket: string, key: string): Promise<Buffer> {
  if (supabaseStorageMode()) {
    const { data, error } = await privateBucket(bucket).download(key);
    if (error || !data) throw new Error("Private media unavailable");
    return Buffer.from(await data.arrayBuffer());
  }
  const r = await s3().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  return Buffer.from(await r.Body!.transformToByteArray());
}

export async function downloadObject(bucket: string, key: string, destination: string) {
  const r = await s3().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!r.Body) throw new Error("Missing storage object");
  await pipeline(r.Body as Readable, createWriteStream(destination, { flags: "wx", mode: 0o600 }));
}

export async function putObject(bucket: string, key: string, body: Buffer, contentType: string) {
  await s3().send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType, CacheControl: "private, max-age=3600" }));
}

export async function deleteObject(bucket: string, key: string) {
  await s3().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

export function signedGetUrl(bucket: string, key: string, expiresIn = 600, downloadName?: string) {
  const safe = downloadName?.replace(/[^\w.\- ]+/g, "_").slice(0, 120);
  if (supabaseStorageMode()) return privateSignedUrl(bucket, key, expiresIn, safe);
  return getSignedUrl(
    s3(),
    new GetObjectCommand({ Bucket: bucket, Key: key, ...(safe ? { ResponseContentDisposition: `attachment; filename="${safe}"` } : {}) }),
    { expiresIn },
  );
}

