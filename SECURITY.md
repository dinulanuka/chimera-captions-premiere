# Security and data handling

- Keys stay in memory by default. Optional persistence uses scrypt and AES-256-GCM with fresh salt/nonce. The passphrase vault protects storage, not a compromised account or running process.
- Keys use provider-specific `x-goog-api-key` or `xi-api-key` headers, never query strings. Provider error bodies are not echoed into the UI. Application code does not log keys or transcripts.
- Gemini HTTPS origins are pinned to `generativelanguage.googleapis.com`, including upload URLs. Requests have bounded responses, deadlines, capped retries, and cancellation.
- ElevenLabs transcription posts only to `https://api.elevenlabs.io/v1/speech-to-text`. No redirect or automatic retry. ElevenLabs retention policies apply.
- Offline setup requests model data from Hugging Face over HTTPS and verifies a pinned SHA-256 before use. The local path invokes a trusted user-selected whisper-cli with arguments and no shell. Use a trusted binary and libraries. The executable runs with your local privileges. Temporary local files can remain after a crash. The model and resumable partial download live under the application data directory.
- Cloud audio is read in 45-second chunks. Large chunks use Gemini Files. Uploaded files are deleted in a `finally` path when their name is known. Failed cleanup is surfaced. A lost upload response may require manual cleanup. Google's retention policy applies.
- Translation sends captions; TTS sends the supplied script. Model content is data. Structured responses are locally checked before document changes.
- User/model text uses `textContent` and textarea values. It is never interpreted as HTML, JavaScript, shell commands, or file paths. Subtitle markup is escaped on export.
- Premiere uses a fixed operation allowlist and bounded JSON parser. The startup loader can also load the verified local Premiere host script for a signed update. No packed code is decoded or evaluated.
- Automatic checks fetch release data from GitHub. Turn them off in Settings. Updates require approval and a valid signed manifest. See [UPDATES.md](UPDATES.md) for the trust model and limitations. There are no licensing callbacks or telemetry. Production packages should be signed; a ZIP checksum does not authenticate a publisher.
- Mutations check active-sequence identity. Graphics and speech placement requires empty tracks. Native host calls cannot be cancelled mid-call. Failed MOGRT batches attempt rollback; imported project-bin items may remain.
- Drafts/media are cleartext in the current user's application-data folder. The vault encrypts only the provider keys. Disable autosave and manage retained media according to your privacy needs.
- CEP enables Node. Keep installed code writable only by trusted users; browser CSP does not sandbox Node APIs. Never put untrusted scripts in the extension directory.
