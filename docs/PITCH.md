# CipherChat — 30-Second Pitch & Examiner Q&A

## 30-Second Elevator Pitch
> "Hi, I'm presenting **CipherChat**, a zero-knowledge end-to-end encrypted communication platform deployed on AWS. Unlike standard chat apps where the server can read or log your messages, CipherChat performs all encryption directly inside the browser using the Web Crypto API—combining **ECDH P-256** key exchange, **AES-256-GCM** authenticated encryption, **DTLS-SRTP** encrypted WebRTC calls over a self-hosted **coturn** server, and client-side encrypted **Amazon S3** file sharing up to 25 MB. Our live *Server View* panel proves in real time that our AWS backend only ever sees random ciphertext."

---

## Top 8 Examiner Questions & Strong Answers

### 1. Why did you use AES-256-GCM instead of AES-CBC?
**Answer:** AES-GCM (Galois/Counter Mode) is an **Authenticated Encryption with Associated Data (AEAD)** cipher. Unlike AES-CBC, which only provides confidentiality and is vulnerable to padding-oracle or bit-flipping attacks unless paired with a separate HMAC, AES-GCM generates a 128-bit authentication tag that automatically rejects any tampered ciphertext during decryption.

### 2. Why do you generate a new random IV for every single message?
**Answer:** In AES-GCM, reusing the same 96-bit Initialization Vector (IV) with the same key is catastrophic—it allows an attacker to XOR two ciphertexts together and recover the plaintext or authentication key. Calling `crypto.getRandomValues(new Uint8Array(12))` on every message guarantees IV uniqueness.

### 3. How does ECDH P-256 work if the server relays the public keys?
**Answer:** Elliptic-Curve Diffie-Hellman (ECDH) relies on the Elliptic Curve Discrete Logarithm Problem. Alice sends public key $Q_A = d_A \cdot G$ and Bob sends $Q_B = d_B \cdot G$. Both compute the exact same shared point $S = d_A \cdot d_B \cdot G$, while an eavesdropper seeing $Q_A$, $Q_B$, and the generator point $G$ cannot feasibly compute $S$. We then pass $S$ through **HKDF-SHA-256** to derive a uniform 256-bit AES key.

### 4. What if a malicious server replaces Alice's public key with its own (MITM attack)?
**Answer:** That is why we implemented **Safety Numbers** (inspired by Signal). Both browsers compute `SHA-256(sort(publicKeyA, publicKeyB))` and display twelve 5-digit numbers. If a Man-in-the-Middle server swaps either public key, the SHA-256 digest changes completely, alerting both users when they compare digits.

### 5. Can Amazon S3 or an AWS administrator read the 25 MB uploaded files?
**Answer:** No. The browser generates a fresh random 256-bit AES-GCM file key, encrypts the file locally into an opaque `.bin` blob, and uploads only that ciphertext via a presigned S3 URL. The original filename, MIME type, and decryption key are sent inside the E2EE Socket.IO message—never to S3.

### 6. Why did you need a `coturn` TURN server for WebRTC calls?
**Answer:** WebRTC tries direct peer-to-peer connections first using STUN. However, mobile carrier networks (4G/5G CGNAT) and college Wi-Fi firewalls often use symmetric NATs that block direct peer-to-peer UDP packets. Our `coturn` server on EC2 acts as a TURN relay using time-limited HMAC credentials while keeping the media stream end-to-end encrypted via **DTLS-SRTP**.

### 7. Why is HTTPS mandatory for this project?
**Answer:** Browsers restrict `window.crypto.subtle` (Web Crypto API) and `navigator.mediaDevices.getUserMedia` (camera/microphone) to **Secure Contexts** (`https://` or `localhost`). Without valid TLS certificates from Caddy + Let's Encrypt, the browser blocks both encryption and WebRTC calls.

### 8. What are the known security limitations of your current prototype?
**Answer:** Being transparent about threat modeling:
1. **No long-term Double Ratchet forward secrecy:** Keys are rotated per session/room rather than per individual message.
2. **Pairwise group fan-out:** In rooms with $N$ peers, the sender encrypts the payload $N-1$ times (capped at 8 users for performance) rather than using Sender Keys or MLS.
3. **Browser trust boundary:** Like any web-based E2EE app, security depends on the server serving honest JavaScript (mitigated via strict Content-Security-Policy headers and zero third-party CDNs).
4.
