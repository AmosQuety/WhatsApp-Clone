# Progress

Last updated: 2027-01-01 16:04

## Now
Cloudinary photo uploads tested locally and working. Dev server fix is waiting for review: https://github.com/AmosQuety/WhatsApp-Clone/pull/3

## Next
1. Review and merge the dev server fix.
2. Add `backend/service-account.json` and set the real `FIREBASE_PROJECT_ID` in `backend/.env`, then repeat the photo test on the real Firebase project.
3. Decide on the open questions below.

## Done recently
- 2027-01-01: fixed `npx expo start` failing on web and Android (6ae728b, not merged).
- 2027-01-01: two-user photo test passed with real Cloudinary, on the Firebase emulators and mock AuthHub.
- 2027-01-01: PR 2 merged, photos moved to Cloudinary (48739f6).

## Open questions / blockers
- Log successful uploads in `backend/src/routes/media.ts`? Only failures are logged now.
- A non-image renamed to .png is refused, but with 502 "Please try again". Should it be a 400 that says the file isn't a valid image?
- The web app shows no message when a non-image is picked (`frontend/src/lib/pickImage.ts` doesn't handle the picker's error).
- Remove the empty `FIREBASE_STORAGE_BUCKET` line from `backend/.env`?

## Context to remember
- `e2e/run.sh` uses a production web build, so it doesn't catch errors that only happen in `expo start`.
- `e2e/run.sh` needs ports 3000 and 8081, which the local AuthHub containers also use.
