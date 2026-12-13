/* global io */

(() => {
  const SESSION_STORAGE_KEY = 'cipherchat_session_v1';
  const MAX_INLINE_FILE_BYTES = 4 * 1024 * 1024;  // 4 MB inline WebSocket E2EE
  const MAX_S3_FILE_BYTES = 25 * 1024 * 1024;     // 25 MB encrypted S3 blob

  const state = {
    socket: null,
    identity: null,      // { keyPair, publicKeyJwk, privateKeyJwk }
    roomId: null,
    displayName: null,
    peers: new Map(),    // socketId -> { id, name, publicKeyJwk, aesKey }
    safetyNumbers: new Map(),
    typingTimeout: null
  };

  function generateRandomRoomCode() {
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `cipher-${hex}`;
  }

  function generateMsgId() {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  
   function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
function connectSocket(){
  state.socket =io();
state.socket.on('connect', () => {
  CipherUI.setConnectionStatus(true, 'Connected (E2EE Active)');
      if (state.roomId && state.displayName) {
        state.socket.emit('join-room', {
          roomId: state.roomId,
          name: state.displayName,
          publicKeyJwk: state.identity.publicKeyJwk
        });
      }
    });

    state.socket.on('disconnect', () => {
      CipherUI.setConnectionStatus(false, 'Reconnecting...');
    });

    state.socket.on('room-joined', async ({ roomId, peers }) => {
      state.roomId = roomId;
      state.peers.clear();
      state.safetyNumbers.clear();
      saveSession();
      CipherUI.showWorkspace(roomId);

      for (const peer of peers) {
        await registerPeer(peer);
      }
      CipherUI.renderPeers(state.peers, state.safetyNumbers);
    });

    state.socket.on('peer-joined', async (peer) => {
      await registerPeer(peer);
      CipherUI.appendSystemNotice(`🔐 ${peer.name} joined and exchanged ECDH P-256 keys.`);
    });

    state.socket.on('peer-left', ({ id }) => {
      const peer = state.peers.get(id);
      if (peer) {
        CipherUI.appendSystemNotice(`👋 ${peer.name} left the room.`);
        state.peers.delete(id);
        state.safetyNumbers.delete(id);
        CipherUI.renderPeers(state.peers, state.safetyNumbers);
      }
    });

    state.socket.on('encrypted-payload', async (packet) => {
      const peer = state.peers.get(packet.from);
      if (!peer) return;

      CipherUI.logServerPacket({
        direction: 'IN',
        peerId: packet.from,
        iv: packet.iv,
        ciphertext: packet.ciphertext,
        kind: packet.kind
      });

      try {
        const decryptedJson = await CipherCrypto.decryptText(
          peer.aesKey,
          packet.iv,
          packet.ciphertext
        );
        const payload = JSON.parse(decryptedJson);

        let fileAttachment = null;

        if (packet.kind === 'file-inline' && payload.fileDataBase64) {
          const rawBuf = CipherCrypto.base64ToBuf(payload.fileDataBase64);
          const blob = new Blob([rawBuf], { type: payload.mimeType || 'application/octet-stream' });
          fileAttachment = {
            name: payload.fileName,
            sizeLabel: formatBytes(payload.fileSize),
            url: URL.createObjectURL(blob)
          };
        } else if (packet.kind === 'file-s3' && payload.objectKey) {
          fileAttachment = {
            name: payload.fileName,
            sizeLabel: formatBytes(payload.fileSize),
            onDownloadClick: async (btn) => {
              btn.disabled = true;
              btn.textContent = 'Downloading & Decrypting...';
              try {
                const res = await fetch('/api/s3/presign-download', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ objectKey: payload.objectKey })
                });
                const { downloadUrl, error } = await res.json();
                if (!res.ok) throw new Error(error || 'Failed to get S3 download URL');

                const s3Resp = await fetch(downloadUrl);
                const encryptedBuf = await s3Resp.arrayBuffer();
                const plainBlob = await CipherCrypto.decryptFileBlob(
                  encryptedBuf,
                  payload.fileKeyBase64,
                  payload.fileIvBase64,
                  payload.mimeType
                );

                const a = document.createElement('a');
                a.href = URL.createObjectURL(plainBlob);
                a.download = payload.fileName;
                a.click();
                btn.textContent = 'Downloaded ✓';
              } catch (err) {
                btn.disabled = false;
                btn.textContent = 'Retry Download';
                CipherUI.appendSystemNotice(`⚠️ S3 File Error: ${err.message}`);
              }
            }
          };
        }

        CipherUI.appendMessage({
          msgId: packet.msgId,
          senderName: peer.name,
          text: payload.text || '',
          isSelf: false,
          ttlSeconds: packet.ttlSeconds || 0,
          fileAttachment
        });

        state.socket.emit('delivery-ack', {
          to: packet.from,
          msgId: packet.msgId
        });
      } catch {
        CipherUI.appendSystemNotice('⚠️ Dropped packet that failed AES-GCM authentication tag.');
      }
    });

    state.socket.on('delivery-ack', ({ msgId }) => {
      CipherUI.markMessageDelivered(msgId);
    });

    state.socket.on('destruct-message', ({ msgId }) => {
      CipherUI.removeMessageElement(msgId);
    });

    state.socket.on('typing', ({ from, isTyping }) => {
      const peer = state.peers.get(from);
      if (!peer) return;
      CipherUI.els.typingIndicator.textContent = isTyping ? `${peer.name} is typing...` : '';
    });

    state.socket.on('webrtc-signal', (signal) => {
      CipherCalls.handleSignal(signal, (id) => state.peers.get(id)?.name || 'Peer');
    });

    state.socket.on('error-msg', (msg) => {
      CipherUI.appendSystemNotice(`⚠️ ${msg}`);
    });
  }

  async function sendEncryptedToAllPeers(payloadObj, kind, ttlSeconds) {
    const msgId = generateMsgId();
    const plaintextJson = JSON.stringify(payloadObj);

    for (const [peerId, peer] of state.peers.entries()) {
      const { iv, ciphertext } = await CipherCrypto.encryptText(peer.aesKey, plaintextJson);

      CipherUI.logServerPacket({
        direction: 'OUT',
        peerId,
        iv,
        ciphertext,
        kind
      });

      state.socket.emit('encrypted-payload', {
        to: peerId,
        msgId,
        iv,
        ciphertext,
        kind,
        ttlSeconds
      });
    }

    return msgId;
  }

  async function handleFileSelection(file) {
    if (!file || state.peers.size === 0) return;
    const ttlSeconds = Number(CipherUI.els.destructTimerSelect.value) || 0;

    if (file.size <= MAX_INLINE_FILE_BYTES) {
      const arrayBuf = await file.arrayBuffer();
      const fileDataBase64 = CipherCrypto.bufToBase64(arrayBuf);

      const payload = {
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type,
        fileDataBase64
      };

      const msgId = await sendEncryptedToAllPeers(payload, 'file-inline', ttlSeconds);
      CipherUI.appendMessage({
        msgId,
        senderName: 'You',
        text: '',
        isSelf: true,
        ttlSeconds,
        fileAttachment: {
          name: file.name,
          sizeLabel: formatBytes(file.size),
          url: URL.createObjectURL(file)
        },
        onExpire: (expiredId) => state.socket.emit('destruct-message', { msgId: expiredId })
      });
    } else if (file.size <= MAX_S3_FILE_BYTES) {
      CipherUI.appendSystemNotice(`🔐 Encrypting "${file.name}" locally before uploading to S3...`);
      try {
        const plainBuf = await file.arrayBuffer();
const { encryptedBlob, fileKeyBase64, fileIvBase64 } = await CipherCrypto.encryptFileBlob(plainBuf);
const presignRes = await fetch('/api/s3/presign-upload', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ size: encryptedBlob.size })
});
const { uploadUrl, objectKey, error } = await presignRes.json();
if (!presignRes.ok) throw new Error(error || 'S3 presign failed');
const putRes = await fetch(uploadUrl, {
method: 'PUT',
headers: { 'Content-Type': 'application/octet-stream' },
body: encryptedBlob
});
if (!putRes.ok) throw new Error('Direct S3 upload failed');
const payload = {
fileName: file.name,
fileSize: file.size,
mimeType: file.type,
objectKey,
fileKeyBase64,
fileIvBase64
};
const msgId = await sendEncryptedToAllPeers(payload, 'file-s3', ttlSeconds);
CipherUI.appendMessage({
msgId,
senderName: 'You',
text: '',
isSelf: true,
ttlSeconds,
fileAttachment: {
name: file.name,
sizeLabel: `${formatBytes(file.size)} (Encrypted S3)`,
},
onExpire: (expiredId) => state.socket.emit('destruct-message', { msgId: expiredId })
});
} catch (err) {
CipherUI.appendSystemNotice(⚠️ Large file upload failed: ${err.message});
}
} else {
CipherUI.appendSystemNotice('⚠️ File exceeds 25 MB maximum encrypted limit.');
}
}
function bindEvents() {
CipherUI.els.genRoomBtn.addEventListener('click', () => {
CipherUI.els.roomIdInput.value = generateRandomRoomCode();
});
CipherUI.els.joinForm.addEventListener('submit', (e) => {
e.preventDefault();
const name = CipherUI.els.displayNameInput.value.trim();
const room = CipherUI.els.roomIdInput.value.trim();
if (!name || !room) return;
state.displayName = name;
state.roomId = room;
saveSession();
state.socket.emit('join-room', {
roomId: room,
name,
publicKeyJwk: state.identity.publicKeyJwk
});
});
CipherUI.els.copyRoomBtn.addEventListener('click', async () => {
if (!state.roomId) return;
await navigator.clipboard.writeText(state.roomId);
CipherUI.els.copyRoomBtn.textContent = 'Copied!';
setTimeout(() => {
CipherUI.els.copyRoomBtn.textContent = 'Copy';
}, 1500);
});
CipherUI.els.messageForm.addEventListener('submit', async (e) => {
e.preventDefault();
const text = CipherUI.els.messageInput.value.trim();
if (!text || state.peers.size === 0) return;
const ttlSeconds = Number(CipherUI.els.destructTimerSelect.value) || 0;
CipherUI.els.messageInput.value = '';
state.socket.emit('typing', { isTyping: false });
const msgId = await sendEncryptedToAllPeers({ text }, 'text', ttlSeconds);
CipherUI.appendMessage({
msgId,
senderName: 'You',
text,
isSelf: true,
ttlSeconds,
onExpire: (expiredId) => state.socket.emit('destruct-message', { msgId: expiredId })
});
});
CipherUI.els.messageInput.addEventListener('input', () => {
if (!state.socket || state.peers.size === 0) return;
state.socket.emit('typing', { isTyping: true });
clearTimeout(state.typingTimeout);
state.typingTimeout = setTimeout(() => {
state.socket.emit('typing', { isTyping: false });
}, 1200);
});
CipherUI.els.fileInput.addEventListener('change', async (e) => {
const file = e.target.files[0];
e.target.value = '';
await handleFileSelection(file);
});
CipherUI.els.toggleServerViewBtn.addEventListener('click', () => {
const isHidden = CipherUI.els.workspaceView.classList.toggle('hide-server-view');
CipherUI.els.toggleServerViewBtn.setAttribute('aria-expanded', String(!isHidden));
});
CipherUI.els.clearServerLogBtn.addEventListener('click', () => {
CipherUI.els.serverLogFeed.textContent = '';
});
CipherUI.els.startAudioCallBtn.addEventListener('click', () => {
const peerId = Array.from(state.peers.keys())[0];
CipherCalls.startCall(peerId, false);
});
CipherUI.els.startVideoCallBtn.addEventListener('click', () => {
const peerId = Array.from(state.peers.keys())[0];
CipherCalls.startCall(peerId, true);
});
CipherUI.els.acceptCallBtn.addEventListener('click', () => CipherCalls.acceptIncomingCall());
CipherUI.els.rejectCallBtn.addEventListener('click', () => CipherCalls.rejectIncomingCall());
CipherUI.els.toggleMicBtn.addEventListener('click', () => CipherCalls.toggleMic());
CipherUI.els.toggleCamBtn.addEventListener('click', () => CipherCalls.toggleCam());
CipherUI.els.endCallBtn.addEventListener('click', () => CipherCalls.endCall(true));
CipherUI.els.leaveRoomBtn.addEventListener('click', () => {
CipherCalls.endCall(true);
state.socket.emit('leave-room');
state.roomId = null;
state.peers.clear();
state.safetyNumbers.clear();
sessionStorage.removeItem(SESSION_STORAGE_KEY);
CipherUI.showLanding();
});
// PANIC WIPE: Instantly clears keys, storage, DOM history, and reloads clean session
CipherUI.els.panicWipeBtn.addEventListener('click', () => {
CipherCalls.endCall(true);
if (state.socket) {
state.socket.emit('leave-room');
state.socket.disconnect();
}
sessionStorage.clear();
localStorage.clear();
state.identity = null;
state.peers.clear();
CipherUI.els.messagesContainer.textContent = '';
CipherUI.els.serverLogFeed.textContent = '';
window.location.reload();
});
}
async function bootstrap() {
CipherUI.startLandingAnimation();
await initIdentity();
if (state.displayName) CipherUI.els.displayNameInput.value = state.displayName;
if (state.roomId) CipherUI.els.roomIdInput.value = state.roomId;
bindEvents();
connectSocket();
}
bootstrap();
})();
