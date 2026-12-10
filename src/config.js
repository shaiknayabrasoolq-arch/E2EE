require('dotenv').config();

const config = {
  port: parseInt(process.env.PORT, 10) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  domain: process.env.DOMAIN || 'localhost',
  aws: {
    region: process.env.AWS_REGION || 'ap-south-1',
    bucketName: process.env.S3_BUCKET_NAME || '',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || ''
  },
  turn: {
    domain: process.env.TURN_DOMAIN || process.env.DOMAIN || 'localhost',
    staticSecret: process.env.TURN_STATIC_SECRET || 'dev-insecure-turn-secret-change-me',
    ttlSeconds: 3600
  },
  limits: {
    maxRoomUsers: 8,
    maxDisplayNameLength: 24,
    maxRoomIdLength: 32,
    maxCiphertextBytes: 6 * 1024 * 1024, // 6 MB base64 overhead for 4 MB inline files
    maxS3FileBytes: 25 * 1024 * 1024     // 25 MB encrypted S3 blob limit
  }
};

module.exports = config;
