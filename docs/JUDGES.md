# ⚖️ Judge Evaluation Guide — Veil (#BuildHybridAI 2026)

Welcome, Judges! This 5-minute evaluation guide walks you through verifying Veil's on-device privacy boundaries, testing Chrome's built-in Prompt API (Gemini Nano), inspecting the Customs Gate independent audit, and testing hybrid fallbacks.

---

## 1. Open the Live Application

Open the live URL in **Google Chrome desktop** (v139+ recommended for built-in Prompt API support):
- **Live URL:** `https://veil-hybrid-ai.web.app` (or your deployment URL)
- The application will fill the browser window without outer scroll.

---

## 2. Enabling & Downloading the On-Device Model (Gemini Nano)

Veil detects Chrome's native Prompt API (`window.ai.languageModel` / `window.ai`) and interfaces with Firebase AI Logic's `InferenceMode.ONLY_ON_DEVICE`.

### To Enable in Chrome:
1. Navigate to `chrome://flags/#prompt-api-for-gemini-nano` ➔ Select **Enabled**.
2. Navigate to `chrome://flags/#optimization-guide-on-device-model` ➔ Select **Enabled BypassPerfRequirement**.
3. Relaunch Chrome.
4. Navigate to `chrome://components` (or `chrome://on-device-internals`) and click **Check for update** under **Optimization Guide On Device Model** until the status shows "Up-to-date".

### How to Tell It Worked:
- Open Veil and click **⚖️ Judge Diagnostics** in the upper-right corner.
- **Status Indicator:** Shows <span style="color:#34d399"><b>ONLY_ON_DEVICE (Gemini Nano)</b></span>.
- **One-Click Download:** If the model is downloadable, click the **⬇️ Download on-device model** button inside Judge Diagnostics. A real-time progress monitor will display download percentage until finished.

### What to Expect if Nano is Unavailable:
If tested on a browser without Gemini Nano, Veil never breaks or leaks raw text. Instead, it activates the deterministic rules scanner. The receipt and diagnostics drawer will honestly display:
> `Rules scan (Nano unavailable)`  
No artificial "Nano" claims will ever be recorded in the receipt when the rules engine ran.

---

## 3. App Check Debug Token (If Needed)

Veil integrates with **Firebase App Check** to protect cloud AI calls. If evaluating from an unverified domain or clean test profile:
1. Click **⚖️ Judge Diagnostics**.
2. If App Check Status shows `⚠️ FAILED` or `UNREGISTERED`, paste your debug token into the **App Check Debug Token for Judges** input field.
3. Click **Save & Reload**.
4. The token is stored in `localStorage` and passed to `self.FIREBASE_APPCHECK_DEBUG_TOKEN` on startup before Firebase initializes.
5. Status changes to <span style="color:#34d399"><b>✓ TOKEN ACTIVE</b></span>.

---

## 4. 5-Minute Evaluation Script

### Step 1: Select "Medical Lab Translator"
- Click the **Medical Lab Translator** case button.
- In Room 1 (The Vault), notice that Eleanor Vance's clinical panel is loaded.
- In the middle column (Customs Gate), notice that Eleanor Vance is flagged for review (`1 item needs review`).

### Step 2: Resolve Findings & Release Egress
- Click **🛡️ Shield** next to Eleanor Vance.
- Notice that `Eleanor Vance` is immediately masked into `PERSON_A` in the outbound payload preview.
- The gate changes to **✓ CLEARED** (`All detected secrets masked. 0 items need review.`).
- The release button unlocks to golden **PRESS & HOLD**.
- Press and hold the release stamp for 0.5s (or double-click to stamp).

### Step 3: Inspect Room 3 (The Oracle) & Border Receipt
- In Room 3, watch the stream: the cloud model receives strictly `PERSON_A`, `PERSON_B`, and `ORG_A`.
- Watch the wax seals crack: `PERSON_A` is unsealed back to `Eleanor Vance` locally in memory!
- Inspect the **Border Clearance Receipt**: Notice the honest engine split (`Rules scan`, `Independent Gate`, `Cloud (Firebase AI Logic)`, `On-Device Unseal`).

### Step 4: Test Planted Scanner Miss
- Click **⚖️ Judge Diagnostics** and click **🎯 Demo: planted miss**.
- Conversational lines ("She turned forty-three", "Her husband Ramesh Kumar") are inserted into the document.
- Notice that although the regex scanner misses these conversational phrases, the **Customs Gate independently catches them** and locks release until shielded or approved!

### Step 5: Test Hybrid Fallbacks & Kill Switch
- **Force Device Only:** In Judge Diagnostics, click `Force Device Only`. Egress routes 100% on-device.
- **Force Cloud Only:** Click `Force Cloud Only` to test direct cloud reasoning priority.
- **Simulate Offline Mode:** Check `Simulate Offline Mode`. The Vault lamp stays on, the Oracle dims to sleep, and requests queue into the Pouch Queue.
- **Remote Config Kill Switch (`cloud_enabled`):** Check `Remote Config Kill Switch`. Cloud reasoning is immediately quarantined without redeploying code.
