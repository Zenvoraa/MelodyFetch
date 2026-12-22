const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { S3Client, DeleteObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { Upload } = require('@aws-sdk/lib-storage');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

function getConfig() {
  return {
    accountId: process.env.R2_ACCOUNT_ID || '',
    bucket: process.env.R2_BUCKET || '',
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
    objectTtlHours: Math.max(1, Math.min(168, Number(process.env.R2_OBJECT_TTL_HOURS || 24))),
    urlTtl: Math.max(300, Math.min(604800, Number(process.env.R2_URL_TTL_SECONDS || 86400), Math.max(300, Number(process.env.R2_OBJECT_TTL_HOURS || 24) * 3600)))
  };
}
function isR2Configured() {
  const c = getConfig();
  return Boolean(c.accountId && c.bucket && c.accessKeyId && c.secretAccessKey);
}
let client;
function getClient() {
  if (!isR2Configured()) throw new Error('Cloudflare R2 is not configured.');
  if (!client) {
    const c = getConfig();
    client = new S3Client({
      region: 'auto',
      endpoint: 'https://' + c.accountId + '.r2.cloudflarestorage.com',
      credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
    });
  }
  return client;
}
function safeName(name) {
  return path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_').slice(-150) || 'download.bin';
}
async function uploadFileToR2(filePath, originalName) {
  const c = getConfig();
  const s3 = getClient();
  const key = 'melodyfetch/' + new Date().toISOString().slice(0,10) + '/' + crypto.randomUUID() + '-' + safeName(originalName);
  const uploader = new Upload({
    client: s3,
    params: {
      Bucket: c.bucket,
      Key: key,
      Body: fs.createReadStream(filePath),
      ContentType: 'application/octet-stream'
    },
    queueSize: 2,
    partSize: 16 * 1024 * 1024,
    leavePartsOnError: false
  });
  await uploader.done();
  const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: c.bucket, Key: key, ResponseContentDisposition: 'attachment; filename="' + safeName(originalName) + '"' }), { expiresIn: c.urlTtl });
  const now = Date.now();
  return {
    objectKey: key,
    url,
    urlExpiresAt: new Date(now + c.urlTtl * 1000).toISOString(),
    expiresAt: new Date(now + c.objectTtlHours * 3600 * 1000).toISOString()
  };
}
async function deleteObjectFromR2(key) {
  if (!key || !isR2Configured()) return;
  const c = getConfig();
  await getClient().send(new DeleteObjectCommand({ Bucket: c.bucket, Key: key }));
}
module.exports = { isR2Configured, uploadFileToR2, deleteObjectFromR2 };
