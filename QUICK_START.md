# Chimera Captions setup

Install using INSTALL.md, restart Premiere, and open Window → Extensions → Chimera Captions (possibly Extensions (Legacy)). Open a sequence; use the panel refresh button if track lists are empty.

## Choose a transcription engine

Use **Captions → Transcribe with → Set up**. Switching engines clears audio-sharing consent. Cloud processing may consume account credits. Neither cloud key is required for local recognition.

### Whisper on this computer

1. Use a trusted [whisper.cpp](https://github.com/ggml-org/whisper.cpp) installation with `whisper-cli` or `whisper-cli.exe` and its libraries. The panel never downloads executable code. macOS checks the usual Homebrew locations. Otherwise choose the executable in Settings.
2. Choose **Download / resume model** for the [574 MB multilingual Turbo Q5 model](https://huggingface.co/ggerganov/whisper.cpp/blob/main/ggml-large-v3-turbo-q5_0.bin). This step needs internet. Cancel retains partial data for resumption when the server supports it. **Check setup** checks the executable path and model checksum.
3. Select **Whisper · offline** and **Sinhala + English** for a Sinhala language hint. Auto-detect is another option for mostly English audio. No transcription request leaves Chimera for a cloud provider. Audio conversion and inference run on the device. Temporary PCM and transcript files are removed on normal completion or cancellation.
4. Check Sinhala spelling, English terms, names and silence. Segment timing is estimated. The panel distributes words proportionally for animation. Mixed-language quality has not been measured. No automatic translation or filler cleanup runs locally.

### ElevenLabs

Paste your own key with Speech to Text access and press Enter. Optional encrypted storage has a separate passphrase field. Each approved generation sends audio to ElevenLabs Scribe v2. Check credits before retrying interrupted work.

### Gemini

1. Enter your own Gemini API key in Settings → Use for this session. Never send your key in bug reports.
2. Click Test key & load models and select an audio-capable general Gemini model available to your project. The list does not guarantee compatibility or quota. **Do not choose Gemini 3.5 Transcribe:** its dedicated request format is not implemented.
3. Optionally save the key in the encrypted vault using a passphrase of at least 12 characters. Unlock it after restarting. There is no passphrase recovery.

The panel includes no provider credits. Google API usage may incur charges. Quotas vary. Delays cannot fix zero/exhausted daily allowances.

## Generate captions

1. Use a short, non-sensitive recording you have permission to process.
2. Easiest start: choose a local uncompressed 16-bit PCM mono/stereo WAV.
3. For timeline audio, try Find Adobe preset first. If needed, create a Waveform Audio export preset in Premiere: PCM, 16-bit, 48 kHz, mono/stereo. Save its .epr and select it in Settings.
4. Choose the audio source/track. Selected-range export includes the mix in that range, not only one selected clip.
5. For cloud transcription, read and enable provider consent. Generate captions. Later translation sends text to Gemini. In offline mode translation is disabled.
6. Proofread text and timing. Export SRT/VTT or Add to Premiere; set the caption font/style in Premiere.

## FM and Unicode

Captions → Convert all to FM font changes display/output, retaining Unicode internally. Use FM Abhaya in Premiere. Back to Unicode restores the original representation; return to Unicode to edit text. This is not a reverse converter for imported FM files.

FM mode is session-only; restarting returns to Unicode. Mixed English requires separate font runs. Complex Sinhala needs proofreading. Fonts are not bundled.

## Animation

1. Select a caption in Captions. In Animate, choosing a **Hook layout** marks that cue as your first hook. You can also mark or unmark a cue in either tab. Speaker names are stored in the draft only.
2. Choose a style and motion, then check Replay. One layout applies to all marked hooks. If you are viewing an ordinary cue, **Preview hook** jumps to a marked one. Changing the layout does this automatically. The draft remembers your layout. Enter installed font family names if desired. Missing fonts can fall back silently. Words per clip controls short graphics. The separate caption line controls affect SRT/VTT and native caption wrapping.
3. Choose an empty, unlocked video track. Place animated captions. Changes to the preview only affect new graphics. Cancel is available while preparing images. Final Premiere insertion is synchronous. Keep the generated images with the project when moving workstations.
4. Word reveal and highlight use one transparent image per word. Pop, Bounce and Fade have two Timeline motion choices. Auto tries editable keyframes and checks the saved key times and values. If keyframing fails, it retries with timed PNGs only after confirming rollback and rechecking the empty track. Timed PNGs skips keyframes entirely. Edit timing in Premiere. Change wording in the panel and regenerate on a fresh track. Use Add to Premiere in Captions for editable native subtitles.

If an earlier build reported a keyframe error, inspect the affected track and imported bin before retrying. Choose **Timed PNGs · skip keyframes** and use a fresh empty, unlocked video track. Start with a short sample in a duplicate sequence. Timed PNGs animate by placing up to nine images per group. The last image holds through the remainder of the group. Timing is editable, but changing the baked movement requires regeneration. A one-frame caption stays fully visible. The 2,000-image limit allows up to 1,000 timed groups, with fewer samples for larger batches. Increase Words per clip or shorten the selection if needed.

The previous MOGRT path reported Player:79. The new workflow avoids it. Live Premiere testing remains necessary.

## Update

Install 1.0.6 once. Open Settings → Updates to review release notes, select a channel, check manually or turn off automatic checks. Choose Update now and restart Premiere after the download finishes. Restore previous version schedules a rollback. See [UPDATES.md](UPDATES.md) for recovery and release instructions.
