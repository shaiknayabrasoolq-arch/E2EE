javascript
/* global RTCPeerConnection, RTCSessionDescription, RTCIceCandidate */

const CipherCalls = (() => {
  let socket = null;
  let peerConnection = null;
  let localStream = null;
  let activeCallPeerId = null;
  let pendingOfferData = null;
  let incomingCallType = 'video';
  let isMicMuted = false;
  let isCamOff = false;

  async function fetchIceServers() {
    try {
      const res = await fetch('/api/ice-servers');
      if (!res.ok) throw new Error('Failed to fetch ICE config');
      const data = await res.json();
      return data.iceServers || [{ urls: 'stun:stun.l.google.com:19302' }];
    } catch {
      return [{ urls: 'stun:stun.l.google.com:19302' }];
    }
  }

  async function createPeerConnection(targetPeerId) {
    const iceServers = await fetchIceServers();
    const pc = new RTCPeerConnection({ iceServers });

    pc.onicecandidate = (event) => {
      if (event.candidate && socket) {
        socket.emit('webrtc-signal', {
          to: targetPeerId,
          signalType: 'ice-candidate',
          data: event.candidate
        });
      }
    };

    pc.oniceconnectionstatechange = () => {
      CipherUI.els.callIceState.textContent = `ICE: ${pc.iceConnectionState}`;
      if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
        endCall(false);
      }
    };

    pc.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        CipherUI.els.remoteVideo.srcObject = event.streams[0];
      }
    };

    if (localStream) {
      localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
    }

    return pc;
  }

  async function startCall(targetPeerId, withVideo) {
    if (!targetPeerId || peerConnection) return;

    try {
      activeCallPeerId = targetPeerId;
      isMicMuted = false;
      isCamOff = !withVideo;

      localStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: withVideo
      });

      CipherUI.els.localVideo.srcObject = localStream;
      CipherUI.els.activeCallPanel.classList.remove('hidden');
      CipherUI.els.callIceState.textContent = 'Calling peer (DTLS-SRTP)...';
      updateMediaButtons();

      peerConnection = await createPeerConnection(targetPeerId);
      const offer = await peerConnection.createOffer();
      await peerConnection.setLocalDescription(offer);

      socket.emit('webrtc-signal', {
        to: targetPeerId,
        signalType: 'offer',
        data: { sdp: offer, withVideo }
      });
    } catch (err) {
      CipherUI.appendSystemNotice(`⚠️ Could not access microphone/camera: ${err.message}`);
      endCall(false);
    }
  }

  async function handleIncomingOffer(fromPeerId, peerName, data) {
    if (peerConnection) {
      socket.emit('webrtc-signal', { to: fromPeerId, signalType: 'call-reject', data: {} });
      return;
    }

    activeCallPeerId = fromPeerId;
    pendingOfferData = data.sdp;
    incomingCallType = data.withVideo ? 'video' : 'audio';

    CipherUI.els.incomingCallText.textContent = `Incoming Encrypted ${
      data.withVideo ? 'Video' : 'Voice'
    } Call from ${peerName}`;
    CipherUI.els.incomingCallBanner.classList.remove('hidden');
  }

  async function acceptIncomingCall() {
    if (!activeCallPeerId || !pendingOfferData) return;
    CipherUI.els.incomingCallBanner.classList.add('hidden');

    try {
      const withVideo = incomingCallType === 'video';
      isMicMuted = false;
      isCamOff = !withVideo;

      localStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: withVideo
      });

      CipherUI.els.localVideo.srcObject = localStream;
      CipherUI.els.activeCallPanel.classList.remove('hidden');
      CipherUI.els.callIceState.textContent = 'Establishing DTLS-SRTP handshake...';
      updateMediaButtons();

      peerConnection = await createPeerConnection(activeCallPeerId);
      await peerConnection.setRemoteDescription(new RTCSessionDescription(pendingOfferData));
      const answer = await peerConnection.createAnswer();
      await peerConnection.setLocalDescription(answer);

      socket.emit('webrtc-signal', {
        to: activeCallPeerId,
        signalType: 'answer',
        data: { sdp: answer }
      });

      pendingOfferData = null;
    } catch (err) {
      CipherUI.appendSystemNotice(`⚠️ Call failed: ${err.message}`);
      endCall(true);
    }
  }

  function rejectIncomingCall() {
    if (activeCallPeerId && socket) {
      socket.emit('webrtc-signal', {
        to: activeCallPeerId,
        signalType: 'call-reject',
        data: {}
      });
    }
    CipherUI.els.incomingCallBanner.classList.add('hidden');
    activeCallPeerId = null;
    pendingOfferData = null;
  }

  async function handleSignal({ from, signalType, data }, getPeerName) {
    if (signalType === 'offer') {
      await handleIncomingOffer(from, getPeerName(from), data);
    } else if (signalType === 'answer' && peerConnection) {
      await peerConnection.setRemoteDescription(new RTCSessionDescription(data.sdp));
    } else if (signalType === 'ice-candidate' && peerConnection && data) {
      try {
        await peerConnection.addIceCandidate(new RTCIceCandidate(data));
      } catch {
        // Ignore late candidates
      }
    } else if (signalType === 'call-reject') {
      CipherUI.appendSystemNotice('📵 Peer declined the encrypted call.');
      endCall(false);
    } else if (signalType === 'call-end') {
      CipherUI.appendSystemNotice('📵 Encrypted call ended.');
      endCall(false);
    }
  }

  function toggleMic() {
    if (!localStream) return;
    isMicMuted = !isMicMuted;
    localStream.getAudioTracks().forEach((t) => {
      t.enabled = !isMicMuted;
    });
    updateMediaButtons();
  }

  function toggleCam() {
    if (!localStream) return;
    isCamOff = !isCamOff;
    localStream.getVideoTracks().forEach((t) => {
      t.enabled = !isCamOff;
    });
    updateMediaButtons();
  }

  function updateMediaButtons() {
    CipherUI.els.toggleMicBtn.textContent = isMicMuted ? '🔇 Unmute' : '🎙️ Mute';
    CipherUI.els.toggleCamBtn.textContent = isCamOff ? '📷 Camera On' : '📷 Camera Off';
  }

  function endCall(notifyPeer = true) {
    if (notifyPeer && activeCallPeerId && socket) {
      socket.emit('webrtc-signal', {
        to: activeCallPeerId,
        signalType: 'call-end',
        data: {}
      });
    }

    if (peerConnection) {
      peerConnection.close();
      peerConnection = null;
    }

    if (localStream) {
      localStream.getTracks().forEach((track) => track.stop());
      localStream = null;
    }

    CipherUI.els.remoteVideo.srcObject = null;
    CipherUI.els.localVideo.srcObject = null;
    CipherUI.els.activeCallPanel.classList.add('hidden');
    CipherUI.els.incomingCallBanner.classList.add('hidden');
    activeCallPeerId = null;
    pendingOfferData = null;
  }

  function init(socketInstance) {
    socket = socketInstance;
  }

  return {
    init,
    startCall,
    acceptIncomingCall,
    rejectIncomingCall,
    handleSignal,
    toggleMic,
    toggleCam,
    endCall
  };
})();
