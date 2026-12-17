# Chimera Captions for Premiere Pro

Chimera Captions is an open-source Premiere Pro panel for Sinhala and mixed English captions. Generate captions, correct timing against a waveform, and place native subtitles or animated graphics on a sequence.

**Version 1.0.6 · testing build**

[Install](INSTALL.md) · [Quick start](QUICK_START.md) · [Updates](UPDATES.md) · [Known issues](BETA_TESTING.md) · [MIT licence](LICENSE)

Use a duplicate project for testing. This unsigned CEP build permits Premiere 24–27. Live host and operating system compatibility still need verification. The built-in animations avoid the legacy MOGRT path, which has an unresolved Player:79 issue.

## Features

- Review signed updates in Settings, switch between beta and stable releases, and restore the previous version.

- Export the active sequence, In/Out or selected timeline range as WAV. Detect standard installed Adobe WAV presets. Optionally isolate an audio track; original mute states and in/out points are restored.
- Choose Gemini, ElevenLabs Scribe v2 or local whisper.cpp. See [engine setup](QUICK_START.md). Offline operation requires a separately installed whisper-cli and the verified multilingual model. No online fallback.
- Gemini supports exact wording, filler cleanup and optional translation during transcription. Scribe supplies word timing.
- Process 45-second chunks with bounded memory; upload larger chunks using Gemini Files and attempt cleanup after each request.
- Validate numeric timestamps, word ranges, cue counts, translation IDs, and response shapes before committing results.
- Edit cue text and times, seek a waveform, split/merge cues, find/replace, undo/redo, and recover drafts.
- Choose character-count or word-count line breaks (1–15 words per line), saved across restarts and applied to previews, SRT/VTT, and native caption import without changing cue timing.
- Import SRT/VTT; export UTF-8 SRT/VTT; add a native Subtitle track in Premiere.
- Translate Sinhala ↔ English without changing timing. Translation sends caption text to Gemini.
- Generate speech, audition it, save WAV, or place it on an empty audio track.
- Preview and place five built-in animations on an empty video track. Choose colors, installed fonts, size, hook layout and word grouping. No external template or audio track needed.
- Separate Unicode-to-FM exports and a legacy FM text converter. Unicode remains the original document.
- Keep API keys in session memory or explicitly save an AES-256-GCM encrypted vault protected by a user passphrase.

## Run and install

See [INSTALL.md](INSTALL.md) for installation, export preset setup, and first run.

For local development (Node 20+):

```sh
npm ci
npm test
npm run check
npm run preview
```

Open `http://127.0.0.1:4173`. Browser preview supports demo captions, subtitle import/export, editing, FM conversion, and local audio review. Timeline actions and Gemini requests run inside Premiere's Node-enabled CEP host.

```sh
npx playwright test
npm run package
```

Playwright uses installed Google Chrome. Packaging outputs a ZIP and SHA-256 checksum under `dist/`. The checksum detects accidental corruption; it is not a publisher signature. Production distribution should sign a ZXP using Adobe's signing tools and protect the signing key outside this repository.

## Architecture

| File | Purpose |
| --- | --- |
| `src/bootstrap.js`, `src/update-store.js` | Verified startup, staging and recovery |
| `src/update-client.js`, `ui/updates.js` | GitHub Releases, consent and restart controls |
| `src/core.js` | Host-independent validation, timing review, SRT/VTT, splitting, history |
| `src/wav.js` | PCM WAV inspection, bounded chunks, sampled waveform peaks |
| `src/gemini.js` | REST requests, model discovery, retries, cancellation, transcription, translation, speech |
| `src/storage.js` | Atomic local writes and passphrase-encrypted vault |
| `src/runtime.js` | CEP/browser adapter, dialogs, persistent paths |
| `src/fm.js` | Syllable-based legacy font conversion |
| `host/premiere.jsx` | Fixed JSON RPC entry point and Premiere operations |
| `ui/app.js` | Panel state, interaction, recovery, orchestration |
| `src/local.js` | Verified model setup, PCM conversion, local whisper-cli recognition |
| `src/scribe.js` | ElevenLabs multipart transcription and word timing |
| `src/presets.js` | Adobe audio preset detection |
| `ui/motion.js` | Graphic timing, layout, preview and transparent image rendering |

No production npm dependencies are required. Playwright is a development dependency. The HTML has a restrictive Content Security Policy, renders user/model text through DOM text properties, and loads no remote scripts or fonts. Node HTTPS bypasses browser networking, so the provider separately pins its API origin.

## Gemini request pacing

Gemini API requests share a serial queue with a two-second pause after each request finishes. Temporary 429/503 responses use bounded exponential backoff with jitter and honor both `Retry-After` (seconds or HTTP date) and structured Gemini `RetryInfo`. The panel displays waits and supports cancellation. There are at most three attempts; non-idempotent upload operations are not automatically replayed.

Explicit daily or zero-quota errors stop immediately. Server waits longer than two minutes stop with a cooldown message instead of retrying early. Delays reduce burst traffic but cannot create quota: limits also cover tokens and daily usage and are shared across a Google project, including other apps. Review [Google's rate-limit guidance](https://ai.google.dev/gemini-api/docs/rate-limits).

## Timing and language limitations

AI timestamps are estimates, not forced alignment. Word timings are requested and validated when returned; otherwise animation bursts use explicitly labeled proportional timing. Chunk boundaries can split speech, so listen around each 45-second boundary. A dedicated aligner is a future provider extension, not an implemented claim.

Overlap repair trims the preceding cue. It never stretches a transcript to fill trailing silence. Short cues and fast reading rates are reported instead of shifting later cues. Wrapping preserves every word; more than two lines may require manual splitting.

Transcription accepts uncompressed 16-bit PCM WAV, mono/stereo, 8–96 kHz. Convert RF64, float WAV, and compressed audio first. Browser waveform decoding may support other WAV types, but transcription enforces PCM.

FM conversion requires proofreading in FM Abhaya, especially unusual conjuncts and mixed Latin/Sinhala. The font is not distributed. Exhaustive language or glyph certification is not claimed.

Native caption styling is applied in Premiere. Animated clips reference local PNGs. Edit their text in Chimera and regenerate. Native caption-selection synchronization and automatic native-caption font styling are not implemented.

## Platform decision

The development manifest permits Premiere 24.x–27.x through CEP for testing. Compatibility requires live validation. Adobe UXP is generally available, but the documented CaptionTrack interface does not establish the caption-creation workflow needed here. The isolated host adapter supports a future UXP port. No CEP retirement date is assumed; verify compatibility with your installed Premiere release.

References checked during implementation:

- [Adobe UXP announcement](https://blog.developer.adobe.com/en/publish/2025/12/uxp-arrives-in-premiere-a-new-era-for-plugin-development)
- [Adobe UXP CaptionTrack](https://developer.adobe.com/premiere-pro/uxp/ppro-reference/classes/captiontrack)
- [Adobe CEP Premiere sample](https://github.com/Adobe-CEP/Samples/tree/master/PProPanel)
- [Gemini audio](https://ai.google.dev/gemini-api/docs/audio)
- [Gemini Files](https://ai.google.dev/gemini-api/docs/files)
- [Gemini speech](https://ai.google.dev/gemini-api/docs/speech-generation)

## Verification boundary

See [verification](VERIFICATION.md). Automated tests cover browser and simulated host behavior. Validate live Adobe placement, platform compatibility, model downloads and speech quality before production use. No real API keys are needed for the automated suites.

## Licence

Chimera Captions is available under the [MIT licence](LICENSE). Premiere Pro, optional model files, fonts, provider services and third-party dependencies have their own terms. This independent project is not affiliated with Adobe.
