const config = require('./config');
const { createSocketRateLimiter } = require('./rateLimit');

// In-memory room registry: Map<roomId, Map<socketId, { id, name, publicKeyJwk }>>
// Zero-knowledge: No message history, private keys, or files are ever stored.
const rooms = new Map();

function sanitizeString(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/[^\w\s\-@.]/g, '').slice(0, maxLen);
}

function isValidJwk(jwk) {
  return (
    jwk &&
    typeof jwk === 'object' &&
    jwk.kty === 'EC' &&
    jwk.crv === 'P-256' &&
    typeof jwk.x === 'string' &&
    typeof jwk.y === 'string'
  );
}

function registerSignaling(io) {
  const allowEvent = createSocketRateLimiter(25);

  io.on('connection', (socket) => {
    let currentRoom = null;

    socket.use((packet, next) => {
      if (!allowEvent(socket.id)) {
        return next(new Error('Rate limit exceeded'));
      }
      next();
    });

    // 1. Join Room & Exchange ECDH Public Keys
    socket.on('join-room', ({ roomId, name, publicKeyJwk }) => {
      const cleanRoom = sanitizeString(roomId, config.limits.maxRoomIdLength);
      const cleanName = sanitizeString(name, config.limits.maxDisplayNameLength) || 'Anonymous';

      if (!cleanRoom || !isValidJwk(publicKeyJwk)) {
        socket.emit('error-msg', 'Invalid room ID or ECDH public key.');
        return;
      }

      if (currentRoom) {
        leaveCurrentRoom();
      }

      if (!rooms.has(cleanRoom)) {
        rooms.set(cleanRoom, new Map());
      }

      const roomMembers = rooms.get(cleanRoom);
      if (roomMembers.size >= config.limits.maxRoomUsers) {
        socket.emit('error-msg', `Room is full (max ${config.limits.maxRoomUsers} participants).`);
        return;
      }

      currentRoom = cleanRoom;
      socket.join(cleanRoom);

      const userRecord = {
        id: socket.id,
        name: cleanName,
        publicKeyJwk
      };

      // Send existing peers to the newly joined user
      const existingPeers = Array.from(roomMembers.values());
      roomMembers.set(socket.id, userRecord);

      socket.emit('room-joined', {
        roomId: cleanRoom,
        selfId: socket.id,
        peers: existingPeers
      });

      // Notify existing peers about the new user's public key
      socket.to(cleanRoom).emit('peer-joined', userRecord);
    });

    // 2. Relay Pairwise Encrypted Message or Encrypted File Metadata
    // Server ONLY sees recipient socket ID, IV, and base64 ciphertext.
    socket.on('encrypted-payload', (packet) => {
      if (!currentRoom || !packet || typeof packet !== 'object') return;
      const { to, msgId, iv, ciphertext, kind, ttlSeconds } = packet;

      if (typeof to !== 'string' || typeof iv !== 'string' || typeof ciphertext !== 'string') {
        return;
      }

      if (Buffer.byteLength(ciphertext, 'utf8') > config.limits.maxCiphertextBytes) {
        socket.emit('error-msg', 'Encrypted payload exceeds maximum allowed size.');
        return;
      }

      const roomMembers = rooms.get(currentRoom);
      if (!roomMembers || !roomMembers.has(to)) return;

      io.to(to).emit('encrypted-payload', {
        from: socket.id,
        msgId: sanitizeString(msgId, 64),
        iv: iv.slice(0, 64),
        ciphertext,
        kind: kind === 'file-inline' || kind === 'file-s3' ? kind : 'text',
        ttlSeconds: Number.isFinite(ttlSeconds) ? Math.min(Math.max(0, ttlSeconds), 86400) : 0,
        serverTimestamp: Date.now()
      });
    });

    // 3. Delivery Acknowledgment (Double-Tick)
    socket.on('delivery-ack', ({ to, msgId }) => {
      if (!currentRoom || typeof to !== 'string' || typeof msgId !== 'string') return;
      io.to(to).emit('delivery-ack', {
        from: socket.id,
        msgId: sanitizeString(msgId, 64)
      });
    });

    // 4. Self-Destruct Sync Event (Ensures deletion across all screens)
    socket.on('destruct-message', ({ msgId }) => {
      if (!currentRoom || typeof msgId !== 'string') return;
      socket.to(currentRoom).emit('destruct-message', {
        from: socket.id,
        msgId: sanitizeString(msgId, 64)
      });
    });

    // 5. Typing Indicator (Metadata only, no content)
    socket.on('typing', ({ isTyping }) => {
      if (!currentRoom) return;
      socket.to(currentRoom).emit('typing', {
        from: socket.id,
        isTyping: Boolean(isTyping)
      });
    });

    // 6. WebRTC 1-to-1 Call Signaling (SDP Offer/Answer, ICE Candidates, Call Controls)
    socket.on('webrtc-signal', ({ to, signalType, data }) => {
      if (!currentRoom || typeof to !== 'string' || typeof signalType !== 'string') return;
      const allowedSignals = ['call-request', 'call-accept', 'call-reject', 'call-end', 'offer', 'answer', 'ice-candidate'];
      if (!allowedSignals.includes(signalType)) return;

      const roomMembers = rooms.get(currentRoom);
      if (!roomMembers || !roomMembers.has(to)) return;

      io.to(to).emit('webrtc-signal', {
        from: socket.id,
        signalType,
        data
      });
    });

    function leaveCurrentRoom() {
      if (!currentRoom) return;
      const roomMembers = rooms.get(currentRoom);
      if (roomMembers) {
        roomMembers.delete(socket.id);
        if (roomMembers.size === 0) {
          rooms.delete(currentRoom);
        } else {
          socket.to(currentRoom).emit('peer-left', { id: socket.id });
        }
      }
      socket.leave(currentRoom);
      currentRoom = null;
    }

    socket.on('leave-room', leaveCurrentRoom);
    socket.on('disconnect', leaveCurrentRoom);
  });
}

module.exports = { registerSignaling };
