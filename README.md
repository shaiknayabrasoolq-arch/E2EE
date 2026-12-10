# 🛡️ CipherChat — Zero-Knowledge End-to-End Encrypted Chat, Files & Calls

**CipherChat** is a full-stack cybersecurity project demonstrating true **Zero-Knowledge End-to-End Encryption (E2EE)** in the browser. Every text message, file attachment (up to 25 MB), and 1-to-1 voice/video call is encrypted client-side before leaving your device.

> **Honest Security & Academic Scope Note:**
> - This is an educational Project Expo prototype and has **not** undergone a formal third-party cryptographic audit.
> - **Group Chat:** Rooms support up to 8 peers using pairwise encryption (encrypting individually for each peer).
> - **Forward Secrecy:** Ephemeral ECDH P-256 keys provide session-level forward secrecy (keys are wiped on tab close or Panic Wipe), but CipherChat does not implement a per-message Signal Double Ratchet.

---

## ✨ Key Features
- **Zero-Knowledge Relay:** Node.js + Socket.IO server relays only public keys and base64 ciphertext—never plaintext, files, or private keys.
- **Live "What the Server Sees" Panel:** Real-time wire inspector proving that only random IVs and AES-256-GCM ciphertext cross the server.
- **Safety Number Verification:** SHA-256 fingerprint comparison across devices to detect Man-in-the-Middle (MITM) tampering.
- **Self-Destruct Messages & Panic Wipe:** Sender-selectable burn timers (`10s` to `5m`) synchronized across screens, plus a one-click **Panic Wipe** button that destroys keys, storage, and DOM history.
- **Encrypted File Sharing (Inline + Amazon S3):** Files up to `4 MB` travel inside E2EE WebSocket frames; files up to `25 MB` are encrypted locally in the browser and uploaded to a private S3 bucket (with 1-day auto-deletion) via presigned URLs.
- **1-to-1 Encrypted Voice & Video Calls:** WebRTC (`DTLS-SRTP`) with self-hosted `coturn` STUN/TURN relay so calls connect reliably between Wi-Fi and mobile 4G/5G networks.

---

## 📱 Step 1: Upload Project to GitHub from a Phone
1. Open [github.com](https://github.com) in your mobile browser and sign in.
2. Tap **`+`** (top right) → **New repository**, name it `E2EE`, set visibility to **Public**, turn **Add a README file** **ON**, and tap **Create repository**.
3. Tap **Add file** → **Create new file** to add each file from this project one by one:
   - Typing `src/config.js` automatically creates the `src/` folder.
   - Typing `public/css/style.css` automatically creates `public/css/`.
   - Typing `deploy/setup.sh` automatically creates `deploy/`.
4. Tap **Commit changes** after pasting each file.

---

## 🌐 Step 2: Set Up a Free DuckDNS Subdomain (For HTTPS)
Browsers require HTTPS (`Secure Context`) to run the Web Crypto API and access your microphone/camera.
1. Go to [duckdns.org](https://duckdns.org) and sign in with GitHub or Google.
2. Type a unique subdomain (e.g., `cipherchat-expo`) and click **add domain**.
3. Keep this tab open—you will paste your AWS EC2 Public IP here in Step 3.

---

## ☁️ Step 3: Launch AWS EC2 Instance (Ubuntu 24.04)
1. Log into the **AWS Management Console** and switch your region (top right) to **Asia Pacific (Mumbai) `ap-south-1`** (or your closest region).
2. Open **EC2** → **Instances** → **Launch instances**:
   - **Name:** `cipherchat-server`
   - **OS Image (AMI):** `Ubuntu Server 24.04 LTS (HVM)`
   - **Instance Type:** `t3.small` (2 GB RAM recommended for Node + Caddy + coturn; covered by your AWS free credits)
   - **Key Pair:** Create a new `.pem` key pair (or use **EC2 Instance Connect** directly in your browser without needing SSH apps).
3. **Configure Security Group (Firewall Rules):**
   Allow these inbound ports:
   - `22` (TCP) — **My IP** (SSH access)
   - `80` (TCP) — **Anywhere `0.0.0.0/0`** (HTTP / Let's Encrypt verification)
   - `443` (TCP) — **Anywhere `0.0.0.0/0`** (HTTPS web app & WebSockets)
   - `3478` (TCP & UDP) — **Anywhere `0.0.0.0/0`** (`coturn` STUN/TURN)
   - `5349` (TCP & UDP) — **Anywhere `0.0.0.0/0`** (`coturn` TURNS)
   - `49152 - 65535` (UDP) — **Anywhere `0.0.0.0/0`** (`coturn` WebRTC media relay)
4. Click **Launch instance**, copy its **Public IPv4 address**, paste it into **DuckDNS**, and click **update ip**.

---

## 🪣 Step 4: Create Private S3 Bucket & IAM Role (For 25 MB Encrypted Files)
1. **Create S3 Bucket:**
   - Open **S3** → **Create bucket** → name it `cipherchat-encrypted-files-2026` (must be globally unique).
   - Keep **Block all public access** checked (**ON**). Click **Create bucket**.
   - Open the bucket → **Permissions** → **Cross-origin resource sharing (CORS)** → paste `deploy/s3-cors.json` (replacing `REPLACE_WITH_YOUR_DOMAIN` with your DuckDNS domain).
   - Go to **Management** → **Lifecycle rules** → **Create lifecycle rule** → filter prefix `encrypted/` → expire current versions after **1 day**.
2. **Create Least-Privilege IAM Role for EC2:**
   - Open **IAM** → **Roles** → **Create role** → **AWS service** → **EC2** → Next.
   - Click **Create policy** → JSON tab → paste `deploy/iam-policy.json` (replacing `REPLACE_WITH_YOUR_BUCKET_NAME`). Name it `CipherChatS3BlobPolicy`.
   - Attach `CipherChatS3BlobPolicy` to your new EC2 role (`CipherChatEC2Role`).
   - Go back to **EC2** → select `cipherchat-server` → **Actions** → **Security** → **Modify IAM role** → attach `CipherChatEC2Role`.

---

## 🚀 Step 5: Deploy CipherChat on EC2
1. In the EC2 Console, select `cipherchat-server` and click **Connect** → **EC2 Instance Connect** → **Connect** (opens a terminal right in your mobile/laptop browser).
2. Run these commands:
   ```bash
   git clone https://github.com cipherchat
   cd cipherchat
   cp .env.example .env
   nano .env
   ```
3. Fill in `.env`:
   - `DOMAIN=your-subdomain.duckdns.org`
   - `TURN_DOMAIN=your-subdomain.duckdns.org`
   - `S3_BUCKET_NAME=your-s3-bucket-name`
   - `TURN_STATIC_SECRET=` (generate one with `openssl rand -hex 32`)
   - Leave `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` blank (the EC2 IAM Role handles auth securely).
   - Save (`Ctrl+O`, `Enter`, `Ctrl+X`).
4. Run the automated installer:
   ```bash
   chmod +x deploy/setup.sh
   ./deploy/setup.sh
   ```
5. Open `https://duckdns.org` in your browser!

---

## 💰 Step 6: AWS Budget Alert & Stopping After the Expo
1. **Set a \$5 Billing Alert:** Open **AWS Billing and Cost Management** → **Budgets** → **Create a budget** → **Zero spend / Monthly cost budget** → set threshold to `5.00 USD` and enter your email.
2. **Stop Server When Not Presenting:**
   - Go to **EC2** → **Instances** → select `cipherchat-server` → **Instance state** → **Stop instance**.
   - While stopped, EC2 compute charges are **\$0.00/hour**, and all your code, Caddy HTTPS certificates, and `coturn` settings remain saved for Expo day. *(Remember to update DuckDNS if your dynamic public IP changes after restarting, or attach an Elastic IP while running).*

---

## ✅ Expo Test Checklist & Troubleshooting
- [ ] **Two-Device Join:** Open room on Laptop (Wi-Fi) and Phone (4G/5G); verify matching 12-block **Safety Number**.
- [ ] **Zero-Knowledge Check:** Send a message and confirm **What the Server Sees** shows only `iv` and `ciphertext`.
- [ ] **Self-Destruct:** Send a `10s` message and confirm it vanishes from both screens.
- [ ] **File Encryption:** Send a small file (`< 4 MB`) and a large file (`5–25 MB` via S3) and decrypt on the receiving device.
- [ ] **Voice/Video Call:** Start a video call between Wi-Fi and mobile data and verify **`🔒 Media Encrypted via DTLS-SRTP`**.
- [ ] **Panic Wipe:** Click **🚨 Panic Wipe** and confirm keys and chat history clear immediately.

### Common Troubleshooting
- **Camera/Mic or Crypto Error (`Cannot read properties of undefined (reading 'generateKey')`):** You opened `http://` instead of `https://`. Always use your `https://...duckdns.org` domain.
- **Video Call Stuck on `ICE: checking`:** Check your EC2 Security Group and verify UDP ports `3478` and `49152-65535` are open to `0.0.0.0/0`, and check `sudo systemctl status coturn`.
- **Large S3 Upload Fails:** Ensure your bucket CORS `AllowedOrigins` matches `https://duckdns.org` with no trailing slash.
-
