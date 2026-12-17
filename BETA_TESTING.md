# Known issues and feedback

Unsigned experimental build. Not recommended for paid work. Save and use duplicate projects.

## Known limitations

- In 1.0.5, try **Timed PNGs · skip keyframes** for Pop, Bounce or Fade if Premiere has rejected motion keyframes. This creates more timeline clips. Check the video track and bin from any prior failed attempt. Use an empty, unlocked track. Native keyframes and the timed fallback need live verification.

- **Unresolved Adobe Player:79:** legacy MOGRT text replacement can fail. Built-in graphics avoid the legacy route and still need live testing. Rollback attempts to remove inserted clips but cannot guarantee recovery from an Adobe exception. Do not repeatedly retry batches.
- Model discovery may show incompatible models. Gemini 3.5 Transcribe is not integrated.
- API quotas, availability and costs depend on your Google project; unlimited/free AI is not included.
- AI word/segment timings require review; invalid optional word timing is discarded.
- FM conversion is partial and needs proofreading and suitable fonts.
- Windows installation and live behavior are unverified. The manifest permits Premiere 24.x–27.x; that is not a certification of all versions.
- Automated tests mock Adobe and transcription engines and cannot certify live integration.
- Third-party templates, fonts, API keys and audio presets are not bundled.

## Safe testing checklist

- Import/edit SRT; undo/redo; export and reopen.
- Generate a short Sinhala/mixed-language sample and check silence/timing.
- Check selected-range alignment at a nonzero start.
- Switch FM → Unicode and verify the original returns.
- Restart and check draft restore/track refresh.
- Cancel generation and confirm existing captions remain.

## Report a bug

For a public bug report, include the beta version, OS/CPU, exact Premiere version, reproduction steps, expected/actual behavior, model ID, and a redacted screenshot. Say whether the issue reproduces in a new test project.

Never include API keys, passphrases, vault files, private media or personal paths. Only share samples you have permission to distribute.
