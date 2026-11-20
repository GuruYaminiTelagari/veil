# 🏆 2.5-Minute Grand Prize Winning Demo Video Script — Veil
**Target:** #BuildHybridAI 2026 Hackathon (Devpost)  
**Track:** Grand Prize ($10,000) + Best Web/Chrome App ($3,000)  
**Total Target Runtime:** 2 minutes 30 seconds (150 seconds)  
**Voiceover Tone:** Calm, authoritative, direct, high-conviction  
**Video Setup:** Chrome Desktop (1080p or 4K), DevTools Network tab visible in right-hand quarter, WebAudio sound enabled.

---

## ⏱️ Scene Breakdown & Teleprompter Timing

```
[0:00 - 0:20] ─── The Hook: The Cloud Privacy Paradox (20s)
[0:20 - 0:45] ─── The Vault & Inline Dossier View (25s)
[0:45 - 1:15] ─── The Hero Demo: Customs Gate Egress Block (30s)
[1:15 - 1:45] ─── The Stamp, Cloud Reasoning & On-Device Unseal (30s)
[1:45 - 2:10] ─── Firebase Ecosystem & Multiplatform (25s)
[2:10 - 2:30] ─── The Closing Punchline (20s)
```

---

### [0:00 - 0:20] The Hook: The Cloud Privacy Paradox
* **On Screen:** 
  Split-screen or quick cut: pasting a real clinical lab report (Eleanor Vance, Fasting Blood Glucose, MRN, DOB) into a generic chatbot prompt. Cursor hovers over "Send".
* **DevTools Network tab:** Flashing outgoing POST payload containing full patient name and raw PII.
* **Voiceover:**
  > *"Every single day, millions of patients, lawyers, and employees paste their most sensitive records into cloud chatbots. The moment you click Send, your raw identities are retained on remote servers forever.*  
  > *Small on-device models protect privacy, but lack deep reasoning power. Large cloud models have the intelligence, but destroy privacy.*  
  > *What if the cloud could do the thinking, while your device kept the secrets?"*

---

### [0:20 - 0:45] The Vault & The Inline Redacted Dossier
* **On Screen:** 
  Cut to **Veil** at `http://localhost:5173`. Show the clean Two-Rooms architecture.
  Left side: **THE VAULT (Your Device)** with `ONLY_ON_DEVICE` badge.
  Case File: "Medical Lab Translator".
* **Action:**
  Toggle to **`[ 🛡️ Dossier View ]`**.
  Point mouse to the document: it is rendered in editorial serif typography with authentic black redaction bars (`████`) and glowing wax seals (`[ • ████ PERSON_A ]`, `[ • ████ DATE_1 ]`, `[ • ████ ID_1 ]`).
* **DevTools Network tab:** Point out that Network traffic is **0 Bytes**.
* **Voiceover:**
  > *"This is Veil, built on Firebase AI Logic.*  
  > *On the left is The Vault, running strictly on-device. Notice our browser Network tab: completely silent.*  
  > *Our on-device model and deterministic rules scanner automatically sanitize the medical record into an authentic Redacted Dossier. Eleanor Vance becomes `PERSON_A`. Her birthdate becomes `DATE_1`. The clinic becomes `ORG_A`.*  
  > *The mapping is locked in local device memory. Graph topology is preserved, but raw PII never leaves the room."*

---

### [0:45 - 1:15] 🌟 THE SIGNATURE DEMO MOMENT: The Independent Customs Gate
* **On Screen:** 
  The presenter deliberately clicks on one wax seal in the dossier (e.g. `ORD-2026-88192` or `04/18/1982`) to unmask it.
  *Sound effect: crisp seal crack.*
* **Action:**
  Instantly pan to the center: **CUSTOMS GATE**.
  The status flips immediately to:
  **`⚠️ REVIEW NEEDED: 0 known secrets, 1 item(s) need review`**.
  The central Golden Wax Stamp flips to **`LOCKED / REVIEW`**.
  Show the flagged item: `[ID] ORD-2026-88192`.
* **Voiceover:**
  > *"Most privacy tools make blind promises. Veil enforces architectural defense-in-depth.*  
  > *Watch what happens if an identifier is unmasked. Between your device and the cloud sits The Customs Gate. It runs an independent egress leak audit.*  
  > *The Gate immediately flags the exposed Order ID, blocks transmission, and locks our release control.*  
  > *Instead of making false claims, Veil gives the user transparent human-in-the-loop control."*
* **Action:**
  Click **`[ 🛡️ Shield ]`** on the flagged item.
  The item is instantly vaulted into a typed codename.
  The Gate immediately updates: **`✓ CLEARANCE GRANTED: 0 known secrets, 0 items need review`**.
  The Golden Wax Stamp unlocks and glows!

---

### [1:15 - 1:45] The Stamp, Cloud Reasoning & On-Device Unseal
* **On Screen:** 
  Center panel.
* **Action:**
  Press and hold the Golden Wax Stamp button for 0.5s.
  The crimson progress ring fills, the heavy stamp *thunk* plays.
  Pan to **THE ORACLE (Cloud)** on the right.
* **DevTools Network tab:** 
  Show the actual outgoing payload: it contains **only** `PERSON_A`, `DATE_1`, `ORG_A`. Zero real names or IDs!
* **Voiceover:**
  > *"To authorize egress, the user stamps the central wax seal. This mints a compile-time branded token: the only key that unlocks the Oracle API.*  
  > *In the cloud, Firebase AI Logic runs in `PREFER_IN_CLOUD` mode, streaming clinical interpretation over the blind codenames.*  
  > *Now watch the real magic:*  
  > *As the cloud output reaches the device, our on-device unsealer cracks the seals locally. Real patient names and physician recommendations are restored in device memory—while our hallucination detector verifies token integrity."*
* **On Screen:**
  The thermal **Border Receipt** slides down with perforated edges, displaying step timings, 75% on-device compute, and the closing guarantee: *"Your secrets stayed home. Cloud reasoned over blind codenames."*

---

### [1:45 - 2:10] The Firebase Ecosystem & Multi-Platform
* **On Screen:**
  Click **`[ 📜 Ledger ]`** and then **`[ ☁️ Sync to Cloud Firestore ]`**.
  Show the toast: *"✓ Synced to Cloud Firestore (users/{uid}/receipts) | 0 Bytes of PII sent"*.
* **Action:**
  Open **`[ ⚖️ Judge Diagnostics ]`** drawer.
  Toggle Remote Config kill-switch (`cloud_enabled: false`) to show seamless fallback into small-brain vault quarantine and the Diplomatic Pouch queue.
* **Quick cut / overlay:**
  Show the **Veil Chrome Extension** side panel and the **Android Jetpack Compose** app running the exact same engine.
* **Voiceover:**
  > *"Veil leverages the full Firebase ecosystem: App Check with judge debug tokens, Firestore for metadata audit receipts, and Remote Config for live policy dials.*  
  > *If you go offline or flip the Remote Config kill-switch, tasks queue securely in our Diplomatic Pouch.*  
  > *And because Firebase AI Logic is cross-platform, Veil runs natively as a Web app, a Chrome Extension side panel, and an Android client."*

---

### [2:10 - 2:30] The Verdict & Closing Line
* **On Screen:**
  Full view of Veil dashboard showing the Vault, Customs Gate, Oracle, and the printed Border Receipt.
* **Voiceover:**
  > *"Regulatory fines and corporate data leaks happen because apps treat privacy as an afterthought.*  
  > *Veil proves that hybrid inference isn't just about latency or token cost—it is the foundational architecture of digital privacy.*  
  > *The cloud thinks. Your device keeps the secrets.*  
  > *Thank you."*

---

## 🎬 Recording Checklist & Pro Tips for Winning

1. **Audio Quality:** Use a clean USB microphone. Keep background noise to zero.
2. **Cursor Speed:** Move your mouse deliberately. Don't jitter. Hover over the inline seals and the Customs Gate inspection review items for 1 full second before clicking.
3. **Sound Effects:** Ensure system audio is captured during recording so the wax stamp *thunk*, seal *crack*, and thermal printer *buzz* are audible.
4. **Resolution:** Record in full 1920x1080 (16:9). Keep Chrome at 100% zoom.
5. **Network Tab:** Keep the Chrome DevTools Network tab docked to the right side (narrow width) showing only requests. Pointing out the 0 outbound bytes during local scanning is what makes judges smile.
