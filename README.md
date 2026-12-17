# FluentFlow

**Live Mobile & Web App:** https://pariveshkurmi.github.io/fluentflow/

**FluentFlow** is an offline-first, privacy-focused speech conditioning and real-world practice web app built to help people overcome speech blocks, mid-sentence freezes, physical tension, and word avoidance.

All audio recordings and progress logs stay **100% locally in your browser** (`IndexedDB` + `localStorage`)—no backend server, account login, or API keys are required.

---

## Features

### 1. Quick Help
* **Courage Metrics:** Tracks Courage Score, Real Words Faced (without swapping to easier words), Practice Time, and Sessions Done.
* **1-Minute Calm Before Speaking:** A quick 60-second pre-call / pre-meeting routine with an 18-second slow breathing guide followed by 3 soft practice tries on the exact line you are about to say.

### 2. Hard Words
* **Zero-Jargon Word Registry:** Type any word you get stuck on (supports English, Hindi/Devanagari, and mixed speech). FluentFlow automatically explains in plain words what your lips, tongue, or throat do on that word and suggests an easy physical tip.
* **Easy Practice Sentences:** Automatically generates natural, context-appropriate sentences around your saved words so you can jump straight into practice.

### 3. Practice Lab
Four interactive speaking tools powered by the Web Audio API:
* **Flow in Sentences (Continuation Flow):** Dynamically builds 2–3 word airflow bridges (e.g., `my name izzz ➔ Parivesh`, `finish theee ➔ Disposal`) and lets you tap any word in your own custom sentence to practice gliding smoothly without stopping breath mid-sentence.
* **Just Talk (Auto Check):** Talk naturally into your microphone while the app detects mid-sentence silent freezes and abrupt hard voice pushes, plotting them on a clickable timeline so you can replay those exact moments. Includes an optional browser Speech-to-Text word tagger.
* **Guided Word Practice:** Combines **Soft Start**, **Light 10% Touch**, and **Pause & Slide Out** with a live SVG voice onset curve and a **Hold Spacebar to Relax** reset button.
* **Easy Practice Stutter:** An interactive 3-step voluntary bounce pacer (e.g., `T...` → `t...` → `Tandoori`) to build comfort and reduce fear around blocks.

### 4. Real-Life Practice
* **Mock Video Meeting Simulator:** Practice speaking unscripted, multi-sentence answers in a simulated 4-person video call (Office Team Call, Client Call, Job Interview, or Phone/Counter Call) with:
  * Real spoken teammate prompts & surprise follow-up questions (`window.speechSynthesis`)
  * Optional live webcam preview on your call tile
  * Optional background room noise and mid-answer curveball interruptions
  * Bullet-point prompts (no full script to read) + post-call Freeze/Hard-Push replay timeline
* **Real Call Corner Helper:** A calm breathing circle + quick entry-bridge cheat sheet designed to stay open during real Zoom/Teams meetings.
* **Relax Where You Feel Tight:** Body-zone breathing resets for Throat, Chest/Breath, Jaw, and Lips/Tongue.
* **Slow Beat Reading:** Configurable `40–90 BPM` metronome with syllable-by-syllable highlighting.
* **Step-by-Step Courage List:** Personal `0–100` stress ladder to track progress from quiet-room reading up to live calls.

### 5. My Progress
* **Which Sounds Feel Hardest:** Per-sound practice counts, blocks, relaxed resets, and average tightness.
* **Your Saved Recordings:** Play back and compare earlier vs. recent practice recordings stored privately in `IndexedDB`.

---

## Tech Stack

* **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Lucide Icons
* **Audio & Speech:** Web Audio API (`AnalyserNode`, `MediaRecorder`, noise/tone synthesis), Browser `SpeechSynthesis` & optional `SpeechRecognition`
* **Local Persistence:** `IndexedDB` (audio blobs) and `localStorage` (words, sessions, ladder, settings)

---

## How to Run Locally

### Prerequisites
* [Node.js](https://nodejs.org/) **v18+** (includes `npm`)

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/pariveshkurmi/fluentflow.git
cd fluentflow
npm install
```

> **Windows PowerShell note:** If PowerShell blocks `npm` scripts with an `ExecutionPolicy` error, use `npm.cmd` instead (e.g., `npm.cmd install` and `npm.cmd run dev`).

### 2. Start the Development Server
```bash
npm run dev
```
Open the local URL printed in the terminal (usually `http://localhost:5173`).

### 3. Build for Production (Optional)
```bash
npm run build
npm run preview
```

---

## Browser & Permissions Notes
* **Microphone:** Required for **Live Voice Curve**, **Just Talk**, and **Mock Video Meeting** audio recording. (You can also preview the curve without a mic using **Demo Preview** in Practice Lab.)
* **Camera:** Optional—only used if you toggle **My Camera: ON** inside the Mock Video Meeting simulator.
* **Spoken-Word Auto-Tagging:** Optional; works best in **Chrome** or **Microsoft Edge** via browser `SpeechRecognition`. Acoustic freeze/hard-push detection works offline in modern browsers.
* **Privacy:** All recordings, words, and session logs live strictly in your own browser storage. Clearing browser site data will erase saved recordings and logs.
