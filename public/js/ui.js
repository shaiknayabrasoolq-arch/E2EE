const CipherUI = (() => {
  const els = {
    connectionPill: document.getElementById('connection-pill'),
    connectionText: document.getElementById('connection-text'),
    toggleServerViewBtn: document.getElementById('toggle-server-view-btn'),
    panicWipeBtn: document.getElementById('panic-wipe-btn'),
    landingView: document.getElementById('landing-view'),
    workspaceView: document.getElementById('workspace-view'),
    demoPlaintext: document.getElementById('demo-plaintext'),
    demoCiphertext: document.getElementById('demo-ciphertext'),
    joinForm: document.getElementById('join-form'),
    displayNameInput: document.getElementById('display-name-input'),
    roomIdInput: document.getElementById('room-id-input'),
    genRoomBtn: document.getElementById('gen-room-btn'),
    localKeyFingerprint: document.getElementById('local-key-fingerprint'),
    activeRoomLabel: document.getElementById('active-room-label'),
    copyRoomBtn: document.getElementById('copy-room-btn'),
    peerCount: document.getElementById('peer-count'),
    peerList: document.getElementById('peer-list'),
    safetyNumberGrid: document.getElementById('safety-number-grid'),
    leaveRoomBtn: document.getElementById('leave-room-btn'),
    chatPeerTitle: document.getElementById('chat-peer-title'),
    typingIndicator: document.getElementById('typing-indicator'),
    startAudioCallBtn: document.getElementById('start-audio-call-btn'),
    startVideoCallBtn: document.getElementById('start-video-call-btn'),
    incomingCallBanner: document.getElementById('incoming-call-banner'),
    incomingCallText: document.getElementById('incoming-call-text'),
    acceptCallBtn: document.getElementById('accept-call-btn'),
    rejectCallBtn: document.getElementById('reject-call-btn'),
    activeCallPanel: document.getElementById('active-call-panel'),
    callIceState: document.getElementById('call-ice-state'),
    remoteVideo: document.getElementById('remote-video'),
    localVideo: document.getElementById('local-video'),
    toggleMicBtn: document.getElementById('toggle-mic-btn'),
    toggleCamBtn: document.getElementById('toggle-cam-btn'),
    endCallBtn: document.getElementById('end-call-btn'),
    messagesContainer: document.getElementById('messages-container'),
    messageForm: document.getElementById('message-form'),
    fileInput: document.getElementById('file-input'),
    destructTimerSelect: document.getElementById('destruct-timer-select'),
    messageInput: document.getElementById('message-input'),
    sendBtn: document.getElementById('send-btn'),
    serverLogFeed: document.getElementById('server-log-feed'),
    clearServerLogBtn: document.getElementById('clear-server-log-btn')
  };

  // Landing page live encryption animation
  function startLandingAnimation() {
    const samples = [
      'Meet at lab 3 at 4 PM',
      'Passcode: 8492-ALPHA',
      'Uploading project report PDF',
      'Zero-knowledge verified!'
    ];
    let idx = 0;

    setInterval(() => {
      if (els.landingView.classList.contains('hidden')) return;
      idx = (idx + 1) % samples.length;
      const sample = samples[idx];
      els.demoPlaintext.textContent = sample;

      const randomBytes = new Uint8Array(18);
      crypto.getRandomValues(randomBytes);
      const b64 = btoa(String.fromCharCode(...randomBytes));
      els.demoCiphertext.textContent = `iv:${b64.slice(0, 8)}... | ct:${b64}`;
    }, 2800);
  }

  function setConnectionStatus(online, label) {
    els.connectionPill.classList.toggle('status-online', online);
    els.connectionText.textContent = label;
  }

  function showWorkspace(roomId) {
    els.landingView.classList.add('hidden');
    els.workspaceView.classList.remove('hidden');
    els.activeRoomLabel.textContent = roomId;
  }

  function showLanding() {
    els.workspaceView.classList.add('hidden');
    els.landingView.classList.remove('hidden');
  }

  function renderPeers(peersMap, safetyNumbersMap) {
    const peers = Array.from(peersMap.values());
    els.peerCount.textContent = String(peers.length);
    els.peerList.textContent = '';

    if (peers.length === 0) {
      const li = document.createElement('li');
      li.className = 'empty-state';
      li.textContent = 'Waiting for peer to join...';
      els.peerList.appendChild(li);

      els.chatPeerTitle.textContent = 'Waiting for peer...';
      els.safetyNumberGrid.textContent = 'Waiting for peer key exchange...';
      els.messageInput.disabled = true;
      els.sendBtn.disabled = true;
      els.startAudioCallBtn.disabled = true;
      els.startVideoCallBtn.disabled = true;
      return;
    }

    peers.forEach((peer) => {
      const li = document.createElement('li');
      li.className = 'peer-item';

      const nameSpan = document.createElement('span');
      nameSpan.textContent = peer.name;

      const lockBadge = document.createElement('span');
      lockBadge.className = 'badge-mint';
      lockBadge.textContent = 'AES-256';

      li.appendChild(nameSpan);
      li.appendChild(lockBadge);
      els.peerList.appendChild(li);
    });

    const primaryPeer = peers[0];
    els.chatPeerTitle.textContent =
      peers.length === 1
        ? `Encrypted with ${primaryPeer.name}`
        : `Encrypted Group (${peers.length} peers)`;

    els.safetyNumberGrid.textContent =
      safetyNumbersMap.get(primaryPeer.id) || 'Computing SHA-256...';

    els.messageInput.disabled = false;
    els.sendBtn.disabled = false;
    els.startAudioCallBtn.disabled = peers.length !== 1;
    els.startVideoCallBtn.disabled = peers.length !== 1;
  }

  function appendSystemNotice(text) {
    const div = document.createElement('div');
    div.className = 'system-notice';
    div.textContent = text;
    els.messagesContainer.appendChild(div);
    els.messagesContainer.scrollTop = els.messagesContainer.scrollHeight;
  }

  // Safely render message using textContent only (XSS-proof)
  function appendMessage({ msgId, senderName, text, isSelf, ttlSeconds, fileAttachment, onExpire }) {
    const bubble = document.createElement('div');
    bubble.className = `msg-bubble ${isSelf ? 'msg-self' : ''}`;
    bubble.dataset.msgId = msgId;

    if (!isSelf) {
      const author = document.createElement('div');
      author.className = 'small-muted';
      author.textContent = senderName;
      bubble.appendChild(author);
    }

    if (text) {
      const body = document.createElement('div');
      body.textContent = text;
      bubble.appendChild(body);
    }

    if (fileAttachment) {
      const fileCard = document.createElement('div');
      fileCard.className = 'file-card';

      const title = document.createElement('strong');
      title.textContent = `📄 ${fileAttachment.name} (${fileAttachment.sizeLabel})`;
      fileCard.appendChild(title);

      if (fileAttachment.url) {
        const link = document.createElement('a');
        link.href = fileAttachment.url;
        link.download = fileAttachment.name;
        link.className = 'btn btn-mint btn-xs';
        link.textContent = 'Download Decrypted File';
        fileCard.appendChild(link);
      } else if (fileAttachment.onDownloadClick) {
        const dlBtn = document.createElement('button');
        dlBtn.type = 'button';
        dlBtn.className = 'btn btn-mint btn-xs';
        dlBtn.textContent = 'Decrypt & Download (S3)';
        dlBtn.addEventListener('click', () => fileAttachment.onDownloadClick(dlBtn));
        fileCard.appendChild(dlBtn);
      }

      bubble.appendChild(fileCard);
    }

    const meta = document.createElement('div');
    meta.className = 'msg-meta';

    const timeSpan = document.createElement('span');
    timeSpan.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    meta.appendChild(timeSpan);

    if (ttlSeconds > 0) {
      const timerBadge = document.createElement('span');
      timerBadge.className = 'msg-destruct-badge';
      let remaining = ttlSeconds;
      timerBadge.textContent = `🔥 ${remaining}s`;
      meta.appendChild(timerBadge);

      const interval = setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          clearInterval(interval);
          removeMessageElement(msgId);
          if (typeof onExpire === 'function') onExpire(msgId);
        } else {
          timerBadge.textContent = `🔥 ${remaining}s`;
        }
      }, 1000);
    }

    if (isSelf) {
      const tickSpan = document.createElement('span');
      tickSpan.className = 'msg-tick';
      tickSpan.textContent = '✓';
      meta.appendChild(tickSpan);
    }

    bubble.appendChild(meta);
    els.messagesContainer.appendChild(bubble);
    els.messagesContainer.scrollTop = els.messagesContainer.scrollHeight;
  }

  function markMessageDelivered(msgId) {
    const bubble = els.messagesContainer.querySelector(`[data-msg-id="${CSS.escape(msgId)}"]`);
    if (!bubble) return;
    const tick = bubble.querySelector('.msg-tick');
    if (tick) {
      tick.textContent = '✓✓ Delivered';
    }
  }

  function removeMessageElement(msgId) {
    const bubble = els.messagesContainer.querySelector(`[data-msg-id="${CSS.escape(msgId)}"]`);
    if (bubble) {
      bubble.remove();
    }
  }

  // Append live ciphertext packet to "What the Server Sees" panel
  function logServerPacket({ direction, peerId, iv, ciphertext, kind }) {
    const empty = els.serverLogFeed.querySelector('.empty-state');
    if (empty) empty.remove();

    const item = document.createElement('div');
    item.className = 'wire-packet';

    const head = document.createElement('div');
    head.className = 'wire-packet-head';
    head.textContent = `${direction} [${kind}] → ${peerId.slice(0, 6)}...`;

    const body = document.createElement('div');
    body.className = 'wire-packet-cipher';
    const preview = ciphertext.length > 96 ? `${ciphertext.slice(0, 96)}...` : ciphertext;
    body.textContent = `iv: ${iv} | ciphertext: ${preview}`;

    item.appendChild(head);
    item.appendChild(body);
els.serverLogFeed.prepend(item);
while (els.serverLogFeed.children.length > 25) {
els.serverLogFeed.lastElementChild.remove();
}
}
return {
els,
startLandingAnimation,
setConnectionStatus,
showWorkspace,
showLanding,
renderPeers,
appendSystemNotice,
appendMessage,
markMessageDelivered,
removeMessageElement,
logServerPacket
};
})();
