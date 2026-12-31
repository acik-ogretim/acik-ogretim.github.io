# Native iOS pilot — Açıköğretim
This experimental native Exact client generates its source from the existing canonical study-room manifest and unit JSON, without introducing another maintained question bank or changing the web/PWA. Unit 2 supplies two reading topics and every existing question (11 at the pinned receipt). It uses local persistent progress, a correct-answer guard and the original feedback.

`node --test native/exact-pilot/prepare.test.mjs`
`node native/exact-pilot/prepare.mjs`

Generated files live under `.generated/` (ignored). The source receipt is checked before generating. The Node tests validate the data and generated source, not the native contract compiler. Actual acceptance requires `exact check ios`, `exact test`, `exact build ios --profile app-drop --plan --json`, then the compatible, pinned host build and signed device install. Four of the eleven original questions have no explanation; the UI explicitly reports this gap without inventing a rationale. The receipt names the IDs. No full Xcode or simulator download locally, no App Store submission, no OTA or external feedback, no credentials in source. Use an approved build/signing route; an unsigned IPA cannot be installed. Existing portal and user data stay untouched.
