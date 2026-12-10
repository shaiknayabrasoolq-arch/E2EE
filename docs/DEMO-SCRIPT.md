# CipherChat — 3-Minute Live Project Expo Demo Script

## Preparation Before Examiners Arrive (30 Seconds)
1. Open `https://duckdns.org` on **Device A (Laptop)** and **Device B (Mobile Phone on 4G/5G)**.
2. Make sure **"👁️ Server View"** is toggled **ON** on the laptop screen so examiners can see live wire packets.
3. Have a small sample PDF/image (`< 4 MB`) and a larger PDF/video (`5–15 MB`) ready on your laptop.

---

## Minute 0:00 – 0:45 | Hook & Key Generation
- **Show the Landing Page:** Point to the headline *"Private chat that even our server can't read"* and the live plaintext-to-ciphertext animation.
- **Enter Room:** Type alias `Laptop-Host` and click **🎲 Random** (e.g., `cipher-8a2f`), then click **Enter Encrypted Room**.
- **Join from Phone:** Enter alias `Mobile-Peer` and the same room code `cipher-8a2f`.
- **Say:** *"The moment both devices join, each browser generates an ECDH P-256 key pair using the native Web Crypto API and derives an identical AES-256-GCM key locally—without ever sending a secret to our AWS server."*

---

## Minute 0:45 – 1:30 | Zero-Knowledge Proof & Safety Numbers
- **Point to the Safety Number Box (Left Sidebar):** Show that the 12 five-digit blocks match identically on both the laptop and phone.
- **Say:** *"This is a SHA-256 fingerprint of both public keys. If anyone tried a Man-in-the-Middle attack on the network, these numbers wouldn't match."*
- **Send a Message:** Type `"Hello Expo Examiners! Secret code 2026"` and hit **Send**.
- **Point to "What the Server Sees" (Right Panel):**
  - Show that the server intercepted `{ iv: "...", ciphertext: "U2FsdGVk..." }`.
  - **Say:** *"Even though I own the AWS server, all my backend sees is a random 96-bit IV and AES-GCM ciphertext."*

---

## Minute 1:30 – 2:15 | Self-Destruct Timer & Encrypted S3 File Transfer
- **Self-Destruct Demo:** Select **🔥 10s** from the timer dropdown, send `"This disappears in 10 seconds"`, and watch the countdown delete the message simultaneously from both screens.
- **Encrypted File Demo:** Click **📎**, upload a file (`> 4 MB` if S3 is configured, or `< 4 MB` inline), and download/decrypt it on the phone.
- **Say:** *"Files up to 25 MB are encrypted in the browser first, uploaded as raw binary ciphertext to an Amazon S3 bucket that auto-deletes objects after 24 hours, and only the decryption key travels inside the encrypted chat."*

---

## Minute 2:15 – 3:00 | WebRTC Voice/Video Call & Panic Wipe
- **Start Call:** Click **📹 Video Call** (or **📞 Voice Call**) between the laptop (Wi-Fi) and phone (mobile data).
- **Point to the Green Badge:** Show **`🔒 Media Encrypted via DTLS-SRTP`** and explain that `coturn` on EC2 relays the encrypted stream across different networks.
- **Grand Finale — Panic Wipe:** End the call and click **🚨 Panic Wipe** in the top bar.
- **Say:** *"With one tap, CipherChat wipes all cryptographic keys from sessionStorage, clears the DOM history, disconnects the socket, and resets the session cleanly."*
-
