CipherChat System Architecture
1. Zero-Knowledge Security Model
CipherChat is engineered so that **all cryptographic keys, plaintext messages, files, and media streams exist exclusively on client devices**. The AWS EC2 relay server and Amazon S3 bucket act strictly as untrusted transport and temporary encrypted storage.
+-----------------------+                               +-----------------------+
|   Peer A (Browser)    |                               |   Peer B (Browser)    |
|                       |                               |                       |
| 1. ECDH P-256 KeyGen  |                               | 1. ECDH P-256 KeyGen  |
| 2. HKDF-SHA-256       |                               | 2. HKDF-SHA-256       |
|    -> AES-256-GCM Key |                               |    -> AES-256-GCM Key |
+-----------+-----------+                               +-----------+-----------+
|                                                       |
|  Public Key (JWK) + IV + AES-256-GCM Ciphertext       |
|  WebRTC SDP Offer/Answer + ICE Candidates             |
v                                                       v
+-------------------------------------------------------------------------------+
|               AWS EC2 Ubuntu 24.04 Server (Zero-Knowledge Relay)              |
|                                                                               |
|  [Caddy Reverse Proxy :443] ---> [Node.js + Express + Socket.IO :3000]        |
|        (Auto Let's Encrypt)            (In-memory routing only, zero DB)      |
|                                                                               |
|  [coturn STUN/TURN Server :3478 / :5349 / UDP 49152-65535]                    |
|        (Relays DTLS-SRTP encrypted WebRTC audio/video across NAT/4G/5G)       |
+-------------------------------------------------------------------------------+
|                                                       |
|  Encrypted Binary Blob (.bin) via Presigned URL       |
v                                                       v
+-------------------------------------------------------------------------------+
|                     Amazon S3 Private Bucket (encrypted/*)                    |
|  - Holds only AES-256-GCM encrypted bytes (random object key)                 |
|  - File decryption key & IV travel inside E2EE Socket.IO message              |
|  - Lifecycle policy auto-deletes all blobs after 24 hours                     |
+-------------------------------------------------------------------------------+## 2. Cryptographic Primitives & Flow
1. **Identity & Key Exchange (`ECDH P-256`):**
   - Each browser generates an ephemeral NIST P-256 elliptic-curve key pair via `window.crypto.subtle.generateKey`.
   - The private key is kept inside browser memory / `sessionStorage` (for refresh recovery) and is **never transmitted** over the network.
2. **Shared Secret Derivation (`HKDF-SHA-256`):**
   - Upon joining a room, peers exchange public keys in JWK format.
   - Each browser computes a 256-bit ECDH shared secret and derives a room-bound `AES-256-GCM` key using `HKDF` with `SHA-256` and salt `cipherchat-room:<roomId>`.
3. **Message & Inline File Encryption (`AES-256-GCM`):**
   - Every message generates a fresh 96-bit (`12-byte`) cryptographically random Initialization Vector (`crypto.getRandomValues`).
   - `AES-GCM` provides both confidentiality and a 128-bit authentication tag (preventing ciphertext tampering).
4. **Safety Numbers (`SHA-256`):**
   - Both browsers sort `[peerA.x.peerA.y, peerB.x.peerB.y]` lexicographically, hash with `SHA-256`, and format the first 24 bytes into twelve 5-digit blocks. Any Man-in-the-Middle (MITM) key substitution changes the Safety Number on both screens.
5. **Large File Offloading (`Amazon S3` + `AES-256-GCM`):**
   - Files between `4 MB` and `25 MB` are encrypted locally in the browser with a single-use random 256-bit AES key.
   - The browser uploads only the encrypted `.bin` blob directly to S3 via a short-lived presigned `PUT` URL, then sends `{ objectKey, fileKeyBase64, fileIvBase64 }` inside an E2EE chat packet.
6. **Voice & Video Calls (`WebRTC` + `DTLS-SRTP` + `coturn`):**
   - Signaling (`offer`, `answer`, `ice-candidate`) is relayed over Socket.IO.
   - Media streams are encrypted end-to-end by
