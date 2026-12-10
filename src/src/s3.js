const crypto = require('crypto');
const { S3Client, PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const config = require('./config');

let s3Client = null;

function getS3Client() {
  if (!config.aws.bucketName) {
    return null;
  }
  if (!s3Client) {
    const clientConfig = { region: config.aws.region };
    // Use explicit keys only if provided (local dev); on EC2, IAM Role is used automatically
    if (config.aws.accessKeyId && config.aws.secretAccessKey) {
      clientConfig.credentials = {
        accessKeyId: config.aws.accessKeyId,
        secretAccessKey: config.aws.secretAccessKey
      };
    }
    s3Client = new S3Client(clientConfig);
  }
  return s3Client;
}

function isS3Configured() {
  return Boolean(config.aws.bucketName);
}

/**
 * Generates a presigned PUT URL so the browser uploads an encrypted blob directly to S3.
 * S3 never sees the original file name, MIME type, or plaintext bytes.
 */
async function createPresignedUpload(fileSizeBytes) {
  const client = getS3Client();
  if (!client) {
    throw new Error('S3 storage is not configured on this server.');
  }

  if (typeof fileSizeBytes !== 'number' || fileSizeBytes <= 0 || fileSizeBytes > config.limits.maxS3FileBytes) {
    throw new Error(`Encrypted file size must be between 1 byte and ${config.limits.maxS3FileBytes} bytes.`);
  }

  const objectKey = `encrypted/${Date.now()}-${crypto.randomBytes(16).toString('hex')}.bin`;

  const command = new PutObjectCommand({
    Bucket: config.aws.bucketName,
    Key: objectKey,
    ContentType: 'application/octet-stream',
    ContentLength: fileSizeBytes
  });

  const uploadUrl = await getSignedUrl(client, command, { expiresIn: 300 }); // 5 minutes
  return { uploadUrl, objectKey };
}

/**
 * Generates a short-lived presigned GET URL so the recipient browser can download the encrypted blob.
 */
async function createPresignedDownload(objectKey) {
  const client = getS3Client();
  if (!client) {
    throw new Error('S3 storage is not configured on this server.');
  }

  // Strictly validate objectKey format to prevent path traversal or arbitrary object access
  if (typeof objectKey !== 'string' || !/^encrypted\/\d+-[a-f0-9]{32}\.bin$/.test(objectKey)) {
    throw new Error('Invalid encrypted object key.');
  }

  const command = new GetObjectCommand({
    Bucket: config.aws.bucketName,
    Key: objectKey
  });

  const downloadUrl = await getSignedUrl(client, command, { expiresIn: 900 }); // 15 minutes
  return { downloadUrl };
}

module.exports = {
  isS3Configured,
  createPresignedUpload,
  createPresignedDownload
};
