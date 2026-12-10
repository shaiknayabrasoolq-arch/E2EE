/* global crypto, TextEncoder, TextDecoder */

const CipherCrypto = (() => {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  function bufToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i  b.toString(16).padStart(2, '0'))
      .join(':')
      .toUpperCase();
    return hex;
  }

  // Order-independent 12-block Safety Number (SHA-256 of sorted public keys)
  async function computeSafetyNumber(jwkA, jwkB) {
    const keyA = `${jwkA.x}.${jwkA.y}`;
    const keyB = `${jwkB.x}.${jwkB.y}`;
    const sortedPair = [keyA, keyB].sort().join('|');
    const hash = await crypto.subtle.digest('SHA-256', encoder.encode(sortedPair));
    const bytes = new Uint8Array(hash);

    const blocks = [];
    for (let i = 0; i < 24; i += 2) {
      const num = ((bytes[i] << 8) | bytes[i + 1]) % 100000;
      blocks.push(String(num).padStart(5, '0'));
    }
    return blocks.join(' ');
  }

  return {
    bufToBase64,
    base64ToBuf,
    generateIdentityKeyPair,
    importIdentityKeyPair,
    deriveSharedAesKey,
    encryptText,
    decryptText,
    encryptFileBlob,
    decryptFileBlob,
    getKeyFingerprint,
    computeSafetyNumber
  };
})();
