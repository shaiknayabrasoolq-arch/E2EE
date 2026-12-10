const path = require('path');
const http = require('http');
const express = require('express');
const helmet = require('helmet');
const { Server } = require('socket.io');

const config = require('./src/config');
const apiRoutes = require('./src/routes');
const { registerSignaling } = require('./src/signaling');

const app = express();
const server = http.createServer(app);

// Trust Caddy reverse proxy for accurate rate-limiting IP headers
app.set('trust proxy', 1);

// Strict Security Headers & Content Security Policy (No external CDNs allowed)
const connectSources = ["'self'", 'ws:', 'wss:'];
if (config.aws.bucketName) {
  connectSources.push(`https://${config.aws.bucketName}.s3.${config.aws.region}.amazonaws.com`);
  connectSources.push(`https://s3.${config.aws.region}.amazonaws.com`);
}

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        connectSrc: connectSources,
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'none'"]
      }
    },
    crossOriginEmbedderPolicy: false
  })
);

app.use(express.json({ limit: '100kb' }));

// Serve static frontend files
app.use(express.static(path.join(__dirname, 'public')));

// API routes (/api/health, /api/ice-servers, /api/s3/presign-upload, /api/s3/presign-download)
app.use('/api', apiRoutes);

// Socket.IO server (serves /socket.io/socket.io.js automatically)
const io = new Server(server, {
  maxHttpBufferSize: 8 * 1024 * 1024, // 8 MB socket frame cap for 4 MB base64 files
  pingTimeout: 20000,
  pingInterval: 10000
});

registerSignaling(io);

server.listen(config.port, () => {
  console.log(`CipherChat zero-knowledge relay running on port ${config.port} (${config.nodeEnv})`);
});
