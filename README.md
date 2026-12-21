<p align="center">
  <a href="https://rivoagent.sanketpadhyal.in">
    <img src="src/assets/rivo.png" alt="Rivo Agent v4 logo" width="180" />
  </a>
</p>

<h1 align="center">Rivo Agent</h1>

<p align="center">
  A private, offline-first AI assistant that runs compact LLMs, vision, image generation, and voice calls directly on your Android device.
</p>

<p align="center">
  <a href="https://github.com/sanketpadhyal/Rivo-Agent-Application/releases/download/v4.0.0/rivo-agent-v4.apk"><strong>Download Android APK (v4.0.0)</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="../../releases">All Releases</a>
  &nbsp;&middot;&nbsp;
  <a href="../../issues">Report a Problem</a>
</p>

<p align="center">
  <a href="../../releases/latest">
    <img src="https://img.shields.io/badge/Rivo_Agent-v4.0.0-111111?style=for-the-badge" alt="Rivo Agent v4.0.0" />
  </a>
  <img src="https://img.shields.io/badge/APK-~96_MB_(arm64--v8a)-00A86B?style=for-the-badge" alt="APK size ~96 MB" />
  <img src="https://img.shields.io/badge/AI-100%25_On_Device-7C5CFC?style=for-the-badge" alt="On-device AI" />
  <img src="https://img.shields.io/badge/Platform-Android-F59E0B?style=for-the-badge" alt="Android platform" />
  <a href="../../actions/workflows/ci.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/sanketpadhyal/rivoagent-v4/ci.yml?branch=main&style=for-the-badge&label=CI" alt="CI Status" />
  </a>
</p>

> [!IMPORTANT]
> Rivo Agent targets **Android (`arm64-v8a`)**. Internet access is only required for Google Sign-In, model catalog metadata, and first-time model downloads. After setup, chat, vision, image generation, voice dictation, and live Voice Call all run locally on your device.

> [!IMPORTANT]
> Read how on-device LLMs work inside Rivo: https://rivoagent.sanketpadhyal.in/blog

---

## v3.0.0 vs v4.0.0 Comparison

| Feature | Rivo Agent v3.0.0 | Rivo Agent v4.0.0 |
| --- | --- | --- |
| **Voice Call** | Not available | Live offline Voice Call with Android Telecom + `CallStyle` ongoing notification + background mode |
| **Speech-to-Text (STT)** | Not available | Offline Whisper (`ggml-base-q5_1.bin`, 57 MB) via `AudioRecord` + PCM normalization (**zero Google mic beep**) |
| **Voice Controls** | Not available | Hold to speak, instant red **Interrupt (`■`)**, live equalizer, and **Speaker / Earpiece toggle** |
| **Composer Dictation** | Not available | Offline Whisper dictation bar with timer, equalizer, spinner, and empty-speech feedback |
| **Image Generation** | Not available | On-device **Realistic Vision V6 Q8** (1.64 GB) via `sd.cpp` with step progress & live preview |
| **Vision Model** | `SmolVLM 256M Instruct` (~365 MB) | Upgraded to **`Qwen3-VL 2B Instruct`** + projector (1.45 GB) for sharper OCR & photo Q&A |
| **Tool Downloads** | Fullscreen setup flow only | Drag-down `BottomSheet` install panels with Pause / Resume / Cancel + automatic `Model required` popups |
| **Rich Replies** | Markdown & code blocks | Added LaTeX math rendering, formatted tables, and interactive 4-option MCQ quiz decks |
| **Missing Model Safety** | Generic/fallback behavior | Clear `"No model found to use. Please download a chat model from Models first."` in chat & Voice Call |
| **Brand Icon** | Legacy v3 mark | Redesigned gradient **R** mark |
| **Release APK Size** | Larger bundled footprint | Lean **`~96 MB` (`arm64-v8a`)** — all heavy AI models download after install |
| **Platform Stack** | React Native `0.85.3` | React Native `0.86.3` · Expo `57` · `llama.rn 0.13.0` · `whisper.rn 0.7.4` |
| **CI & Tests** | Jest setup | GitHub Actions CI + Node `24` test runner (`__tests__/`, `__mocks__/`) + strict TypeScript |

---

## Brand Icon Evolution (v3 vs v4)

| Old Icon (v3) | New Icon (v4) |
| :---: | :---: |
| <img src="https://raw.githubusercontent.com/sanketpadhyal/Rivo-Agent-Application/main/rivo%20website/frontend/public/logo.png" alt="Rivo Agent v3 logo" width="108" /> | <img src="src/assets/rivo.png" alt="Rivo Agent v4 logo" width="136" /> |
| Legacy mark | Redesigned gradient **R** mark (used across launcher, chat, & thinking states) |

---

## What's New in Rivo Agent v4.0.0

Rivo Agent v4.0.0 is a full ground-up upgrade focused on **live offline Voice Calls**, **multimodal local AI (Vision + Image Gen)**, **lean APK packaging (`~96 MB`)**, and a redesigned **Apple-smooth dark/light UI**.

### Major Highlights

- **Offline Live Voice Call (Zero Google Mic Beep):** Built on `AudioRecord` + offline **Whisper (`ggml-base-q5_1.bin`, 57 MB)** via `whisper.rn`, with peak PCM auto-normalization, live equalizer bars, and **zero Google `SpeechRecognizer` chime**.
- **Real Android Call Experience:** Self-managed Telecom connection (`RivoConnectionService`) + `CallStyle` ongoing notification (`RivoVoiceCallService`) with live call timer, red **Hang Up**, **Speaker / Earpiece toggle** (`[ ⌨  🎤/■  🔊 ]` ↔ `[ ⌨  🎤/■  📞 ]`), and background support.
- **Hold to Speak & Instant Interrupt:** Hold the mic button to talk cleanly, interrupt Rivo mid-speech with the red **`■`** button, and keep replying smoothly with zero TTS deadlock.
- **Offline Composer Dictation:** Tap the mic in the chat composer for private Whisper transcription with a live timer, equalizer, transcribing spinner, and clear empty-speech feedback.
- **Multimodal Tools with Drag-Down Install Sheets:** On-device **Vision (`Qwen3-VL 2B Instruct` + projector, 1.45 GB)** and **Image Generation (`Realistic Vision V6 Q8`, 1.64 GB)** download inside smooth, no-blur drag-down `BottomSheet` panels with Pause / Resume / Cancel and background download persistence. Sending an image command or photo without the tool installed pops the matching **`Vision Model required`** or **`Image Model required`** sheet automatically.
- **Interactive Rich Replies:** Streaming Markdown, highlighted code blocks, LaTeX math rendering, formatted tables, and interactive 4-option MCQ quiz decks with completion summary.
- **Smart Missing-Model Safeguards:** Both chat and Voice Call clearly report **`"No model found to use. Please download a chat model from Models first."`** when no chat model is installed.
- **Lean `~96 MB` Release APK:** All heavy AI models (chat LLMs, Vision, Image Gen, Whisper STT) download after install, keeping the APK compact on `arm64-v8a`.
- **Automated CI & Test Suite:** GitHub Actions CI (`.github/workflows/ci.yml`) runs TypeScript typechecking and unit tests under `__tests__/` and `__mocks__/` on every push and pull request.

---

## Key Capabilities

| Area | Details |
| --- | --- |
| **Offline Chat** | Local GGUF inference via `llama.rn` (`Qwen 3.5`, `Llama 3.2`, `DeepSeek R1 Distill`, `Gemma`, `Phi`, `SmolLM`, and custom imported `.gguf` files) |
| **Voice Call & Dictation** | Offline Whisper STT (`ggml-base-q5_1.bin`), system female TTS (`en-IN` prioritized), Telecom `CallStyle` ongoing call, Speaker / Earpiece toggle |
| **Offline Vision** | Analyze photos, screenshots, and image text locally with `Qwen3-VL 2B Instruct` + `mmproj` |
| **Offline Image Gen** | Generate images on-device via `sd.cpp` + `Realistic Vision V6 Q8` with step progress & live preview |
| **Threads & Memory** | Local chat history, pin/rename/delete threads, context window ring & auto-compaction, profile/interest personalization |
| **Download Manager** | Foreground Android service (`ModelDownloadService`) with progress, speed, pause/resume/cancel, and disk verification |
| **Settings & Privacy** | Accent themes, voice speed, dynamic local notifications, haptics, and drag-down confirmation sheets for destructive actions |

---

## Technical Stack

| Layer | Technology |
| --- | --- |
| Mobile framework | React Native `0.86.3` · Expo `57` |
| UI library | React `19.2.3` · `react-native-svg` · `react-native-safe-area-context` |
| Language | TypeScript (strict, `0` `any` usages) & Kotlin |
| Local LLM & Vision | `llama.rn` (`^0.13.0`) |
| Offline STT | `whisper.rn` (`0.7.4`) · `AudioRecord` + peak normalization |
| Offline Image Gen | Native `sd.cpp` bridge (`RivoImageGenModule.kt`) |
| Auth | Firebase Auth (`@react-native-firebase/auth`) · Google Sign-In |
| Persistence | `@react-native-async-storage/async-storage` |
| CI & Testing | GitHub Actions · Node `24` test runner (`__tests__/`, `__mocks__/`) |

---

## Project Structure

```text
.
|-- .github/workflows/ci.yml        GitHub Actions CI (typecheck + unit tests)
|-- __mocks__/                      React Native & AsyncStorage test mocks
|-- __tests__/                      Unit & mock tests
|-- App.js                          App entry, auth gate & navigation flow
|-- index.js                        React Native root registration
|-- src/
|   |-- assets/                     Rivo v4 logo, thinking GIF, model & setup icons
|   |-- auth/                       Google Sign-In & legal sheets
|   |-- components/                 Reusable BottomSheet
|   |-- dashboard/
|   |   |-- chatpage.tsx            Main chat workspace, threads & Voice Call controller
|   |   |-- voice-call-overlay.tsx  Full-screen Voice Call UI, intro & STT download sheets
|   |   |-- tool-model-sheet.tsx    Drag-down Vision & Image Gen install sheet
|   |   |-- models-sheet.tsx        Installed models & download menu
|   |   |-- local-llm.ts            Local llama.rn & Vision inference runtime
|   |   |-- local-imagegen.ts       Local image generation helpers
|   |   |-- local-stt.ts            Offline Whisper STT lifecycle
|   |   |-- message-format-utils.ts Pure Markdown, math, table & quiz parsers
|   |   |-- settings-page.tsx       App settings, accent colors & voice controls
|   |   |-- media-library-sheet.tsx Recent photos, files & generated gallery
|   |   |-- token-usage.ts          Local token usage tracking
|   |   `-- veena.ts                Speech formatting & native TTS bridge
|   |-- navigation/                 Smooth screen transitions
|   |-- notifications/              Dynamic local notifications
|   |-- setup-pages/                Onboarding, permissions & model setup flows
|   `-- utils/download-helpers.ts   Shared download formatting & error helpers
`-- android/app/src/main/java/com/rivoagent/v4/
    |-- RivoAudioRouter.kt          Speaker / Earpiece / Headset call routing
    |-- RivoAudioVadModule.kt       Beep-free AudioRecord capture & PCM normalization
    |-- RivoConnectionService.kt    Android Telecom self-managed voice call
    |-- RivoVoiceCallService.kt     CallStyle foreground notification & RN bridge
    |-- RivoSpeechModule.kt         Chunked low-latency system TTS playback
    |-- RivoImageGenModule.kt       Native image generation bridge
    |-- ModelDownloadService.kt     Background HTTP model downloader
    |-- ModelDownloaderModule.kt    Download state & file verification bridge
    |-- MediaLibraryModule.kt       Local media picker & indexing
    |-- RivoNotificationModule.kt   Local notifications bridge
    `-- GoogleCredentialModule.kt   Native Google Sign-In credentials
```

---

## Local Development Setup

### 1. Prerequisites

- Node.js `22.18+` (recommended: **Node `24`**)
- Java JDK `17`
- Android Studio with **SDK 36**, **Build Tools 36.0.0**, and **NDK 27.1.12297006**
- Physical Android device (`arm64-v8a`) or emulator

### 2. Clone & Install

```bash
git clone https://github.com/sanketpadhyal/Rivo-Agent-Application.git
cd Rivo-Agent-Application
npm install --legacy-peer-deps
```

### 3. Add Firebase Config

Place your Firebase Android config file at:

```text
android/app/google-services.json
```

Ensure the Android package name in Firebase matches `com.rivoapp`. Never commit private credentials or release keystores.

### 4. Run Checks & Tests

```bash
npm run typecheck
npm test
```

### 5. Run Dev Client

```bash
npm start
```

In a second terminal:

```bash
npm run android
```

### 6. Build Lean Release APK (`arm64-v8a`)

```bash
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Output: `android/app/build/outputs/apk/release/app-release.apk` (`~96 MB`).

---

## Developer

- **Developer:** Sanket Padhyal
- **Website:** https://www.sanketpadhyal.in
- **Support:** sanketpadhyal3@gmail.com
- **Repository:** https://github.com/sanketpadhyal/Rivo-Agent-Application

## Disclaimer

Rivo runs local AI models that can produce incorrect, incomplete, or unexpected responses. Verify critical information before relying on any output. All third-party model weights, names, and logos remain the property of their respective owners and licenses.
