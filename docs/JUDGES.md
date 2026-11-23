# Judge Evaluation Guide — Veil (#BuildHybridAI 2026)

Welcome, Judges! This guide details how to verify every technical claim, explore the Judge Diagnostics Drawer, test on-device Gemini Nano inference, and inspect the Customs Gate.

---

## 1. Quick Local Execution

You can run Veil locally with standard Node.js (v20+ or v22+):

```bash
# 1. Clone repository
git clone https://github.com/your-username/veil.git
cd veil

# 2. Run the 6 Property-Based Privacy Tests
node --test --experimental-strip-types packages/engine/test/property_runner.ts

# 3. Run the 120-Document Synthetic Leak Benchmark
node --experimental-strip-types packages/engine/bench/runBench.ts

# 4. Launch the Web Interface
# Open apps/web/index.html in any desktop browser (e.g. Chrome)
# Or serve with npx serve apps/web
```

---

## 2. Enabling Chrome Built-In On-Device AI (Gemini Nano)

Veil detects Chrome's native Prompt API / on-device model (`window.ai.languageModel` / `window.model`) and interfaces with Firebase AI Logic's `InferenceMode.ONLY_ON_DEVICE`.

To enable Chrome's built-in model on your desktop machine:
1. Open **Chrome Canary** or **Chrome Dev** (version 128+) or modern Chrome desktop.
2. In the URL bar, go to:  
   `chrome://flags/#prompt-api-for-gemini-nano` ➔ Select **Enabled**.
3. In the URL bar, go to:  
   `chrome://flags/#optimization-guide-on-device-model` ➔ Select **Enabled BypassPerfRequirement**.
4. Relaunch Chrome.
5. In the URL bar, go to `chrome://components` and find **Optimization Guide On Device Model**. Click **Check for update** until status displays "Up-to-date".
6. Open Veil and click **⚖️ Judge Diagnostics** in the top navigation bar. The status indicator will switch to **ACTIVE**!

*Note: If your Chrome does not have the on-device model downloaded, Veil’s design principle guarantees that it will seamlessly switch to the deterministic rules scanner rather than quietly leaking raw text to the cloud.*

---

## 3. The ⚖️ Judge Diagnostics Drawer

Click the **⚖️ Judge Diagnostics** button in the upper-right corner to open the real-time evaluation panel:
- **Chrome Version & Model Capabilities:** Probes `window.ai` and reports status (`readily`, `after-download`, or `no`).
- **Forced Mode Selector:**
  - `Hybrid Optimal`: Standard pipeline (on-device scan ➔ Customs Gate ➔ cloud Oracle ➔ on-device unseal).
  - `Force Device Only`: Verifies that processing completes locally without cloud calls.
  - `Force Cloud Only`: Demonstrates cloud reasoning behavior under fallback conditions.
- **Simulate Offline Mode:** Simulates turning on airplane mode. The Vault desk lamp stays lit, the Oracle room dims to sleep, and the task queues in the Pouch Queue.
- **Remote Config Kill Switch (`cloud_enabled`):** Live toggle proving that changing policy instantly stops cloud routing without code redeployments.

---

## 4. Verifying Zero Network Leaks (DevTools Inspection)

To prove that raw user secrets never leave your laptop:
1. Open Chrome DevTools (`F12` or `Cmd+Option+I`) and switch to the **Network** tab.
2. Select the **Medical Lab Translator** case file.
3. Observe that when the document is scanned and masked on-device, **zero network requests are fired**.
4. Press and hold the **Hold-to-Release** stamp at the Customs Gate.
5. Inspect the outbound request: Look at the request payload. Notice that:
   - Patient name `Eleanor Vance` ➔ is transmitted as `PERSON_A`.
   - Physician `Dr. Robert Sterling` ➔ is transmitted as `PERSON_B`.
   - MRN `9482-10492-X` ➔ is transmitted as `HEALTH_1`.
   - Phone `(555) 234-8901` ➔ is transmitted as `PHONE_1`.
6. Look at the response: The cloud Oracle returns recommendations using `PERSON_A`.
7. Back in the browser window, watch the wax seals break: `PERSON_A` is unsealed back to `Eleanor Vance` locally in memory!
8. Inspect the **Border Receipt**: Check the compute split and verify that secrets stayed home.

---

## 5. Firebase App Check & Debug Tokens for Judges

Veil integrates with **Firebase App Check** to ensure only authorized callers access Cloud AI Logic and Firestore:
- **Production Mode:** Protected via reCAPTCHA v3/Enterprise (`VITE_RECAPTCHA_SITE_KEY`).
- **Judge Evaluation Mode:** If you are testing from an unverified domain or clean profile where reCAPTCHA is not configured for your test origin:
  1. Click **⚖️ Judge Diagnostics** in the upper-right corner.
  2. Check **App Check Status**: If it displays `⚠️ FAILED` or `UNREGISTERED`, paste your debug token into the **App Check Debug Token for Judges** input field.
  3. Click **Save & Reload**.
  4. On page reload, the token is stored in `localStorage` and passed to `self.FIREBASE_APPCHECK_DEBUG_TOKEN` before Firebase initializes.
  5. The status indicator will turn green: `✓ TOKEN ACTIVE`.

---

## 6. Clean Chrome Profile Testing Checklist (Live Hosted URL)

Follow this short checklist to evaluate Veil on the live Firebase Hosting URL in a clean profile:
1. **Initial Page Load:** Open the live URL. Verify that the app fills the viewport with no page scroll, all 5 case files are present, and the hint reads *"Pick what you want the AI to do with your document."*
2. **App Check Status:** Open **⚖️ Judge Diagnostics**. Confirm App Check is active (or paste your debug token if evaluating a staging instance).
3. **Customs Gate Audit:** Select **Medical Lab Translator**. The document shows Eleanor Vance. Notice the middle column shows `1 item needs review` (Eleanor Vance). Click **Shield** or **Allow**. The release stamp unlocks to golden `PRESS & HOLD`.
4. **Egress Authorization & Cloud Streaming:** Press & hold the stamp (or double click). Observe the streaming cloud reasoning in Room 3. Notice that all transmitted text uses codenames (`PERSON_A`, `ORG_A`), which unseal into real text locally once received.
5. **Inspect Border Receipt:** The receipt modal shows the 3-way compute breakdown (Rules scan, Customs Gate Audit, Cloud Reasoning, On-Device Unseal).
6. **Force Device & Force Cloud:** In **⚖️ Judge Diagnostics**, switch to `Force Device Only`. Notice that processing runs 100% on-device. Switch to `Force Cloud Only` to test cloud priority.
7. **Simulate Offline Mode:** Toggle `Simulate Offline Mode`. The Vault desk lamp stays lit, the Oracle room dims to sleep, and the task queues into the Pouch Queue.
8. **Remote Config Kill Switch:** Toggle `Remote Config Kill Switch (cloud_enabled)`. Cloud inference is immediately quarantined and small-brain rules extraction activates without code redeployments.
