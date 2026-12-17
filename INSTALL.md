# Install Chimera Captions

This is an unsigned development extension. Installation needs no administrator privileges.

**Testing build** — read QUICK_START.md and BETA_TESTING.md. Animated MOGRT insertion has an unresolved Adobe Player:79 error. Windows is unverified. Test on duplicate projects.

Use the full 1.0.6 installer ZIP or a trusted source checkout. Extract the ZIP fully. Later signed panel updates are available in Settings → Updates when published. On macOS, type `cd ` in Terminal, drag the extracted folder into Terminal, then press Return. On Windows, open PowerShell in the extracted folder. Run the commands below from that folder.

Debug mode enables unsigned CEP extensions for your user, not just Chimera. Only enable it on a trusted test setup. Do not disable other OS security protections to force installation; report the error instead.

## macOS

Close Premiere. Open Terminal in this folder:

```sh
bash install-mac.sh --enable-debug
```

Copies runtime files to `~/Library/Application Support/Adobe/CEP/extensions/com.chimera.sinhalacaptions`. Existing installations are moved to timestamped backups. `--enable-debug` explicitly enables unsigned CEP extensions for the current user (CSXS 11/12). Omit it if already enabled or when using a signed package.

Files are staged before replacing the installation. Backups are stored outside Adobe's extensions folder under `ChimeraCaptions/extension-backups`, preventing duplicate extension IDs from loading.

## Windows

Close Premiere. In PowerShell, from this folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install-windows.ps1 -EnableDebug
```

The policy override applies to this process. Files go to `%APPDATA%\Adobe\CEP\extensions\com.chimera.sinhalacaptions`; existing installations are backed up. `-EnableDebug` sets current-user CSXS 11/12 PlayerDebugMode.

## First run

1. Restart Premiere; open **Window → Extensions → Chimera Captions**.
2. Follow [Quick Start](QUICK_START.md) for offline Whisper or a session-only Gemini or ElevenLabs key. Encrypted storage is optional.
3. Choose a local WAV, or open a sequence and refresh tracks. Try Find Adobe preset. Alternatively choose an installed Waveform Audio preset for uncompressed 16-bit PCM manually. Selected ranges include other audible clips within the span.
4. Generate, review and export. Cloud providers require audio consent.

## Built-in animation

Choose Animate, preview a look, then place on an empty unlocked video track. No After Effects, MOGRT, audio track or manual file import is needed. Transparent PNG media stays linked. Keep it with the project. Text edits require regeneration. Native captions remain separately editable in Premiere.

## Release acceptance checks

- Transcribe Sinhala, mixed English/Sinhala, silence, and two minutes of speech; listen at chunk boundaries.
- Test whole sequence, selected range at a nonzero position, muted tracks, and nonzero sequence display timecode. Check caption placement relative to sequence start.
- Force export failure; verify original mute/in/out states.
- Import SRT on the actual Premiere version; verify Sinhala shaping and styling. Use saved SRT manually if automatic creation fails.
- Try all built-ins on blank tracks, verify motion and opacity keyframes, test short clips and rollback, and reopen to verify links.
- Generate speech; listen and confirm insertion at the playhead.
- Restart the panel, unlock the vault, restore a draft, and confirm audio linking.
- Exercise cancellation and quota/network errors. Native Premiere export/insertion completes before control returns; it cannot be interrupted from the panel.

## Local data and uninstall

macOS: `~/Library/Application Support/ChimeraCaptions/`

Windows: `%LOCALAPPDATA%\ChimeraCaptions\`

The `media` folder retains audio, speech, PNG graphics and caption files because Premiere projects may reference them. Drafts can be disabled/deleted in Settings. Browser preview uses localStorage for its drafts.

To uninstall, move the exact installed `com.chimera.sinhalacaptions` folder to Trash/Recycle Bin and restart Premiere. Local media/drafts remain. Debug mode is user-wide; check other development extensions before disabling it.
