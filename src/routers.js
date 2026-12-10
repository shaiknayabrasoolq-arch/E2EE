const express = require('express');
const crypto = require('crypto');
const config = require('./config');
const { apiLimiter } = require('./rateLimit');
const { isS3Configured, createPresignedUpload, createPresignedDownload } = require('./s3');

const router = express.Router();

// Health check for monitoring / load balancers
router.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    s3Enabled: isS3Configured(),
    timestamp: new Date().toISOString()
  });
});

// Generate time-limited HMAC credentials for coturn TURN/STUN server (RFC 5389 / coturn use-auth-secret)
router.get('/ice-servers', apiLimiter, (req, res) => {
  const iceServers = [
    { urls: 'stun:stun.l.google.com:19302' }
  ];

  if (config.turn.domain && config.turn.domain !== 'localhost') {
    const unixExpiry = Math.floor(Date.now() / 1000) + config.turn.ttlSeconds;
    const username = `${unixExpiry}:cipherchat`;
    const hmac = crypto.createHmac('sha1', config.turn.staticSecret);
    hmac.update(username);
    const credential = hmac.digest('base64');

    iceServers.push(
      {
        urls: [
          `stun:${config.turn.domain}:3478`,
          `turn:${config.turn.domain}:3478?transport=udp`,
          `turn:${config.turn.domain}:3478?transport=tcp`
        ],
        username,
        credential
      }
    );
  }

  res.json({ iceServers });
});

// Request presigned S3 PUT URL for large encrypted files (up to 25 MB)
router.post('/s3/presign-upload', apiLimiter, async (req, res) => {
  try {
    if (!isS3Configured()) {
      return res.status(503).json({ error: 'Large file S3 storage is not enabled on this server.' });
    }
    const { size } = req.body || {};
    const result = await createPresignedUpload(Number(size));
    return res.json(result);
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Failed to generate upload URL.' });
  }
});

// Request presigned S3 GET URL to download an encrypted blob
router.post('/s3/presign-download', apiLimiter, async (req, res) => {
  try {
    if (!isS3Configured()) {
      return res.status(503).json({ error: 'Large file S3 storage is not enabled on this server.' });
    }
    const { objectKey } = req.body || {};
    const result = await createPresignedDownload(objectKey);
    return res.json(result);
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Failed to generate download URL.' });
  }
});

module.exports = router;
