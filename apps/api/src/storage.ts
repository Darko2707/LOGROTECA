import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export const DEFAULT_UPLOADS_BUCKET = process.env.NEON_UPLOADS_BUCKET ?? 'uploads';

export interface StorageService {
  readonly enabled: boolean;
  readonly bucket: string;
  uploadObject(key: string, body: Buffer, contentType: string): Promise<void>;
  getPresignedUrl(key: string, expiresInSeconds?: number): Promise<string>;
  getPresignedUploadUrl(key: string, contentType: string, expiresInSeconds?: number): Promise<string>;
  downloadObject(key: string): Promise<{ body: Uint8Array; contentType?: string }>;
  deleteObject(key: string): Promise<void>;
}

export function createStorageService(): StorageService {
  const endpoint = process.env.AWS_ENDPOINT_URL_S3;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  const region = process.env.AWS_REGION ?? 'us-east-2';
  const bucket = DEFAULT_UPLOADS_BUCKET;

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    return {
      enabled: false,
      bucket,
      async uploadObject() {
        throw new Error('Neon Object Storage no está configurado en el entorno.');
      },
      async getPresignedUrl() {
        throw new Error('Neon Object Storage no está configurado en el entorno.');
      },
      async getPresignedUploadUrl() {
        throw new Error('Neon Object Storage no está configurado en el entorno.');
      },
      async downloadObject() {
        throw new Error('Neon Object Storage no está configurado en el entorno.');
      },
      async deleteObject() {
        throw new Error('Neon Object Storage no está configurado en el entorno.');
      },
    };
  }

  const client = new S3Client({
    region,
    endpoint,
    forcePathStyle: true, // Requerido por Neon Object Storage
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });

  return {
    enabled: true,
    bucket,
    async uploadObject(key: string, body: Buffer, contentType: string) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
        })
      );
    },
    async getPresignedUrl(key: string, expiresInSeconds = 3600) {
      return getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
        }),
        { expiresIn: expiresInSeconds }
      );
    },
    async getPresignedUploadUrl(key: string, contentType: string, expiresInSeconds = 900) {
      return getSignedUrl(
        client,
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          ContentType: contentType,
        }),
        { expiresIn: expiresInSeconds }
      );
    },
    async downloadObject(key: string) {
      const res = await client.send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
        })
      );
      const bytes = (await res.Body?.transformToByteArray()) ?? new Uint8Array();
      return { body: bytes, contentType: res.ContentType };
    },
    async deleteObject(key: string) {
      await client.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: key,
        })
      );
    },
  };
}
