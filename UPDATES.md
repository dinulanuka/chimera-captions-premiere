# Chimera Captions updates

## For editors

Install the 1.0.6 panel once using [INSTALL.md](INSTALL.md). Older builds cannot check for updates. Under **Settings → Updates**, choose Stable only or Beta and stable. Beta and stable is the default for this test build. Automatic checks run on opening the panel, at most once every six hours after a successful check. Starting in Whisper offline mode skips that request. You can switch off automatic checks or check manually at any time.

Review shows the signed notes and version. Later hides the reminder for that version. Choose **Update now** and restart Premiere after the panel confirms the update is ready. Do not quit while it is downloading. The check and download contact GitHub without a GitHub login, caption data or provider credentials. Normal network metadata such as IP address is visible to GitHub.

**Restore previous version** schedules a local rollback for the next start. A panel that fails to finish its first startup is rolled back the next time you open it. The original panel is retained. If a loader error appears, use **Open original version**. If necessary, close Premiere and move the extension's `versions` directory out of the installed extension to return to the original code. Keep linked media in place. Drafts, saved encrypted keys, preferences and Whisper model files live separately. Rolling back code does not revert changes to your drafts.

## For maintainers

The source lives in [chimera-captions-premiere](https://github.com/dinulanuka/chimera-captions-premiere). GitHub Releases in [chimera-captions-updates](https://github.com/dinulanuka/chimera-captions-updates) carry two files per update. Use a trusted local checkout with the correct signing key. Never upload the private signing key. The commands below illustrate a future beta.

1. Implement and review the change. Test a duplicate project on macOS and Windows. Run the automated checks and keep the source release traceable in Git.
2. Leave the installer version at 1.0.6 for incremental releases. Give the build a new version. A beta uses a numeric suffix such as 1.0.7-beta.1. Stable releases use three numbers such as 1.0.7. The command embeds that version in the panel and package metadata.
3. Build the update locally and review the two output files in `dist/updates/v1.0.7-beta.1/`. The build command does not publish anything. The release contains the full runtime source, so only include distributable files in the explicit list in `scripts/update-release.js`.

```sh
npm run check
npm test
npx playwright test
npm run update:build -- 1.0.7-beta.1 "Describe the fixes and anything editors need to know."
```

4. When ready to distribute, use an authenticated GitHub CLI with permission to publish to the updates repository. This separate command makes those files public. On first use it initializes the empty distribution repository with a README. It marks beta tags as prereleases. No user token is shipped with the panel.

```sh
npm run update:publish -- 1.0.7-beta.1
```

5. Confirm that **Check for updates** offers the new release on the correct channel. Verify restart, draft recovery, template-free placement, and rollback in a test installation. To promote a tested release, build and publish a new stable version. Avoid replacing existing tags. Forward fixes should use a higher version.

## Trust and compatibility

The installer pins an Ed25519 public key in `src/update-key.json`. Its matching private key belongs outside the repository at `~/.config/chimera-captions/update-signing.pem`. Protect that file and keep an encrypted offline backup. Loss or compromise requires a trusted new installer with a new key. For an independent fork, first change the repository in `src/update-client.js`, the extension and storage identifiers and the release README link. Then use `node scripts/signing-key.js --new-distribution` under a separate publisher account without an existing key. Ship your own installer containing the new public key.

The client checks the most recent 100 GitHub releases, selects an eligible version, and verifies the Ed25519 signature over the exact metadata string before displaying notes. It verifies the SHA-256 hash, size, product, file names and package version before staging any code. The installer loader verifies each installed update at startup. Old versions remain in the extension's versions folder. A user-requested rollback may select an earlier verified local release. Network updates below the highest successfully started version are rejected.

The loader, verification code, pinned public key, installer and Adobe manifest form the installation base. Changing these can require another manual installation. Keep older data formats readable so rollback remains useful. The update signatures cover incremental releases, not the initial unsigned CEP ZIP. The mechanism does not protect against a compromised signing machine, an attacker able to replace the installer, or a server withholding updates.
