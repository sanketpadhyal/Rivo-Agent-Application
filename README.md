<p align="center">
  <a href="https://rivoagent.sanketpadhyal.in">
    <img src="https://raw.githubusercontent.com/sanketpadhyal/rivoagent-v4/main/src/assets/rivo.png" alt="Rivo Agent v4 logo" width="180" />
  </a>
</p>

<h1 align="center">Rivo Agent</h1>

<p align="center">
  A private, offline-first AI assistant that runs compact LLMs, vision, image generation, and live voice calls directly on your Android device.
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
  <a href="../../releases/latest">
    <img src="https://img.shields.io/badge/APK-~96_MB_(arm64--v8a)-00A86B?style=for-the-badge" alt="APK size ~96 MB" />
  </a>
  <img src="https://img.shields.io/badge/AI-100%25_On_Device-7C5CFC?style=for-the-badge" alt="On-device AI" />
  <img src="https://img.shields.io/badge/Platform-Android-F59E0B?style=for-the-badge" alt="Android platform" />
</p>

> [!IMPORTANT]
> Rivo Agent targets **Android (`arm64-v8a`)**. Internet access is only required for Google Sign-In, model catalog metadata, and first-time model downloads. After setup, normal chat, vision, image generation, dictation, and live Voice Call all run locally on your device.

> [!IMPORTANT]
> Read here how on-device LLMs work inside Rivo: https://rivoagent.sanketpadhyal.in/blog

---

## Brand Icon Evolution (v3 vs v4)

| Old Icon (v3) | New Icon (v4) |
| :---: | :---: |
| <img src="rivo%20website/frontend/public/logo.png" alt="Rivo Agent v3 logo" width="108" /> | <img src="https://raw.githubusercontent.com/sanketpadhyal/rivoagent-v4/main/src/assets/rivo.png" alt="Rivo Agent v4 logo" width="136" /> |
| Legacy mark | Redesigned gradient **R** mark |

---

## What's New in Rivo Agent v4.0.0

Rivo Agent v4.0.0 is a major release introducing **live offline Voice Calls** (zero Google mic beep), **offline Whisper STT**, **on-device Image Generation**, upgraded **Qwen3-VL 2B Vision**, **drag-down tool install sheets**, interactive **quizzes & LaTeX math**, and a lean **`~96 MB`** release APK.

### v3.0.0 vs v4.0.0 Comparison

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

### Major Highlights

- **Offline Live Voice Call (Zero Google Mic Beep):** Built on `AudioRecord` + offline **Whisper (`ggml-base-q5_1.bin`, 57 MB)** via `whisper.rn`, with peak PCM auto-normalization and live equalizer bars.
- **Real Android Call Experience:** Self-managed Telecom connection + `CallStyle` ongoing notification with live call timer, red **Hang Up**, **Speaker / Earpiece toggle**, and background execution.
- **Hold to Speak & Instant Interrupt:** Hold the mic button to talk cleanly, interrupt Rivo mid-speech with the red **`■`** button, and continue turns smoothly with zero TTS deadlock.
- **Multimodal Vision & Image Generation:** Drag-down install sheets for **Qwen3-VL 2B Instruct** (1.45 GB) and **Realistic Vision V6 Q8** (1.64 GB) with Pause / Resume / Cancel and automatic **`Vision Model required`** / **`Image Model required`** popups.
- **Interactive Rich Replies:** Highlighted code blocks, LaTeX math rendering, formatted tables, and interactive 4-option MCQ quiz decks.
- **Lean `~96 MB` APK:** All heavy AI models download after install (`arm64-v8a`).

---

## Download Rivo Agent

[Download Rivo Agent v4.0.0 APK](https://github.com/sanketpadhyal/Rivo-Agent-Application/releases/download/v4.0.0/rivo-agent-v4.apk)

1. Download `rivo-agent-v4.apk` on an Android (`arm64-v8a`) device.
2. Open the downloaded `.apk` file and allow installation if prompted.
3. Sign in with Google and download your preferred chat model (plus optional Vision, Image Gen, or Offline Voice models).
4. Start chatting, calling, analyzing photos, or generating images 100% offline.

Use the [Releases page](../../releases) for previous builds (`v1.0.0`, `v2.0.0`, `v2.1.0`, `v3.0.0`).

---

## App Preview

<p align="center">
  <img src="photos/1.jpg" alt="Rivo Agent app preview 1" width="30%" />
  <img src="photos/2.jpg" alt="Rivo Agent app preview 2" width="30%" />
  <img src="photos/3.jpg" alt="Rivo Agent app preview 3" width="30%" />
</p>

<p align="center">
  <img src="photos/4.jpg" alt="Rivo Agent app preview 4" width="30%" />
  <img src="photos/5.jpg" alt="Rivo Agent app preview 5" width="30%" />
  <img src="photos/6.jpg" alt="Rivo Agent app preview 6" width="30%" />
</p>

<p align="center">
  <img src="photos/7.jpg" alt="Rivo Agent app preview 7" width="30%" />
  <img src="photos/8.jpg" alt="Rivo Agent app preview 8" width="30%" />
</p>

---

## License & Open Source Terms

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Developer

- **Developer:** Sanket Padhyal
- **Website:** https://www.sanketpadhyal.in
- **Support:** sanketpadhyal3@gmail.com

## Disclaimer

Rivo runs local AI models that can produce incorrect, incomplete, or unexpected responses. Users should verify critical information before relying on any answer. All third-party model weights, names, and logos remain subject to their original licenses and hosting terms.
