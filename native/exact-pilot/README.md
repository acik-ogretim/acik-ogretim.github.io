# Native iOS pilot — Açıköğretim
This experimental native Exact client generates its source from the existing canonical study-room manifest and unit JSON, without introducing another maintained question bank or changing the web/PWA. Unit 2 supplies two reading topics and every existing question (11 at the pinned receipt). It uses local persistent progress, a correct-answer guard and the original feedback.

`node --test native/exact-pilot/prepare.test.mjs`
`node native/exact-pilot/prepare.mjs`

Generated files live under `.generated/` (ignored). The source receipt is checked before generating. The Node tests validate the data and generated source, not the native contract compiler. Actual acceptance requires `exact check ios`, `exact test`, `exact build ios --profile app-drop --plan --json`, then the compatible, pinned host build and signed device install. Four of the eleven original questions have no explanation; the UI explicitly reports this gap without inventing a rationale. The receipt names the IDs. No full Xcode or simulator download locally, no App Store submission, no OTA or external feedback, no credentials in source. Use an approved build/signing route; an unsigned IPA cannot be installed. Existing portal and user data stay untouched.

## Manual unsigned CI build (no local Xcode download)

The public repository's standard GitHub-hosted `macos-15` runner can run the manual `Native Exact iOS pilot` workflow. Exact upstream is pinned to `842725f1227875679d93fb16b789c4bc42624f7a`; Bun 1.4.5 and the upstream locked Rust toolchain are used. The workflow checks the canonical source receipt, checks/tests/verifies the generated contract, then builds an unsigned IPA without credentials or device registration. A successful artifact is **not** a signed, installable iPhone app. The next acceptance is an authorized signing/install route and the real device offline-state test. The workflow does not trigger the website deployment or App Store submission. Do not claim native compatibility until the actual compiler/build job passes.

## 1 January 2027 — first build receipt

[Run 53067514037](https://github.com/acik-ogretim/acik-ogretim.github.io/actions/runs/53067514037) passed the seven source tests and generation; Rust compilation continued until the 45-minute job timeout. No native check, test, verify, IPA or artifact ran. Cancellation by the job limit is not a compiler failure. The next manual run uses a 150-minute limit and one pinned Cargo build of both `exact` and `exact-apple-tool` in the same runner target directory, rather than installing and rebuilding separately. The pinned toolchain and host pack remain unchanged. Check actual steps and artifact checksum before reporting compatibility; no signing or user data.
