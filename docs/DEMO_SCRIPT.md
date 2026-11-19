# 3-Minute Demo Video Script — Veil (#BuildHybridAI 2026)

**Duration:** 2 minutes 50 seconds  
**Voiceover Tone:** Direct, confident, calm noir narrator  
**Visual Style:** High resolution Chrome desktop recording, DevTools open, zero third-party branding  

---

### [0:00 - 0:15] The Hook
- **Visual:** Open a generic cloud chatbot prompt. Hover cursor over a clinical blood test result with patient name, glucose, and address.
- **Narrator:**  
  *"You just pasted your blood test, an employment contract, or a bank debt letter into a cloud chatbot. Where did it go? Into a remote data center, permanently retained. Millions of people want AI assistance on their most important documents, but workplace policies and basic common sense forbid it. What if the cloud could think, while your device kept the secrets?"*

---

### [0:15 - 0:35] Intake & The On-Device Vault
- **Visual:** Switch to Veil running in Chrome. Chrome DevTools Network tab visible on the right. Select the "Medical Lab Translator" Case File.
- **Narrator:**  
  *"This is Veil, a privacy-first hybrid inference architecture built on Firebase AI Logic. On the left is The Vault, running strictly on your local device. Notice the Network tab: it remains completely silent as our on-device model and deterministic scanner parse the medical report."*

---

### [0:35 - 1:05] The Redaction Press & Sensitivity Dial
- **Visual:** The Redaction Press highlights sensitive spans and stamps them with wax-seal chips (`PERSON_A`, `HEALTH_1`, `PHONE_1`). Switch the dial from Strict to Balanced to demonstrate real-time risk assessment.
- **Narrator:**  
  *"The Redaction Press stamps black bars across every identifier, converting them into typed, stable codenames. The patient becomes PERSON_A; the clinic becomes ORG_A. The mapping stays in local device memory. The relational graph is preserved, but the secrets never cross."*

---

### [1:05 - 1:35] The Customs Gate & Hold-to-Release
- **Visual:** Point to the middle slot: The Customs Gate. Show the Outbound Bytes preview. Click and hold the brass wax stamp; the red wax ring fills, the thunk sound plays, and the sealed envelope slides through to the Oracle.
- **Narrator:**  
  *"Between your device and the cloud sits The Customs Gate. It runs an independent automated leak audit. If even one secret escaped masking, the Gate blocks egress immediately. To release the document, the user must physically press and hold the stamp. A compile-time branded token authorizes the transmission."*

---

### [1:35 - 1:55] The Cloud Oracle & Local Unsealing
- **Visual:** The right room (The Oracle) receives the sanitized text and streams the clinical analysis using `PERSON_A`. As the answer lands back in the Vault, the wax seals crack open one by one, restoring 'Eleanor Vance'.
- **Narrator:**  
  *"In the cloud, Firebase AI Logic reasons deeply over the blind structure. The model streams its findings: explaining glucose indicators and generating questions for the doctor. But notice what happens when the answer returns: on the device, the wax seals crack open. The real values are unsealed locally, and our on-device verifier confirms zero hallucinated tokens."*

---

### [1:55 - 2:10] The Border Receipt & Brain Meter
- **Visual:** The thermal printer animation runs. The Border Receipt drops down with perforated edges, displaying step timings and 75% on-device compute.
- **Narrator:**  
  *"Every run prints an immutable Border Receipt. It details which brain handled each step, the exact bytes saved, and our guarantee: Your secrets stayed home."*

---

### [2:10 - 2:30] Airplane Mode & Pouch Queue
- **Visual:** Turn on Simulated Airplane Mode. The Vault desk lamp stays brightly lit, while the Oracle room dims to sleep. Drop a heavy document; observe it routing to the Pouch Queue.
- **Narrator:**  
  *"What happens offline? The Vault desk lamp stays lit, small-brain local inference handles quick summaries, and complex tasks route safely into the Pouch Queue to await your confirmation upon reconnection."*

---

### [2:30 - 2:50] Remote Config Kill Switch & Judge Diagnostics
- **Visual:** Open the Judge Diagnostics drawer. Toggle the `cloud_enabled` Remote Config kill switch live. Show the 120-document benchmark numbers.
- **Narrator:**  
  *"In Judge Mode, you can inspect Chrome's on-device Prompt API status, flip the Remote Config kill switch without a redeploy, and review our published 120-document benchmark proving 0.0% PII leakage across 690 ground-truth entities."*

---

### [2:50 - 3:00] Closing
- **Visual:** Zoom out to the full Two Rooms interface with the live Brain Meter.
- **Narrator:**  
  *"Veil proves hybrid AI isn't just a fallback—it's the future of privacy. The cloud thinks. Your device keeps the secrets."*
