const rateLimit = require('express-rate-limit');

// HTTP API Rate Limiter (protects S3 presign and ICE credential endpoints)
const apiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30,             // Max 30 requests per minute per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many requests from this IP. Please wait a minute and try again.'
  }
});

// Simple per-socket token bucket rate limiter to prevent spam/flooding
function createSocketRateLimiter(maxEventsPerSecond = 20) {
  const buckets = new Map();

  return function allowEvent(socketId) {
    const now = Date.now();
    let bucket = buckets.get(socketId);

    if (!bucket) {
      bucket = { count: 1, windowStart: now };
      buckets.set(socketId, bucket);
      return true;
    }

    if (now - bucket.windowStart > 1000) {
      bucket.count = 1;
      bucket.windowStart = now;
      return true;
    }

    bucket.count += 1;
    return bucket.count <= maxEventsPerSecond;
  };
}

module.exports = {
  apiLimiter,
  createSocketRateLimiter
};
