# Progress

Last updated: 2027-01-01 16:32

## Now
Cloudinary photo uploads tested and working on the real Firebase project. Dev server fix is waiting for review: https://github.com/AmosQuety/WhatsApp-Clone/pull/3
Upload log and 400 for fake images are also waiting for review: https://github.com/AmosQuety/WhatsApp-Clone/pull/4

## Next
1. Review and merge both pull requests (they are independent).
2. Register the app in the local AuthHub, put its client ID in `frontend/.env` as `EXPO_PUBLIC_AUTH_HUB_CLIENT_ID`, then repeat the real AuthHub test.
3. Decide on the open questions below.

## Done recently
- 2027-01-01: two-user photo test passed on real Firebase and real Cloudinary, with mock AuthHub for sign-in.
- 2027-01-01: successful uploads are logged with photo and user ids; fake images get a 400 (not merged).
- 2027-01-01: removed the unused `FIREBASE_STORAGE_BUCKET` from `backend/.env`.
- 2027-01-01: fixed `npx expo start` failing on web and Android (6ae728b, not merged).
- 2027-01-01: two-user photo test passed with real Cloudinary, on the Firebase emulators and mock AuthHub.
- 2027-01-01: PR 2 merged, photos moved to Cloudinary (48739f6).

## Open questions / blockers
- Real AuthHub test failed at sign-up: the local AuthHub answers `Unknown client_id` for `whatsapp-copy_RFKanw6n`, the default in `frontend/src/config/auth.ts`.
- Real AuthHub only allows the web address `http://localhost:8081`, which its own frontend container uses. Free that port for the test, or allow another address in AuthHub's `ALLOWED_ORIGINS`.
- AuthHub's `BASE_URL` is its onrender.com address, but `AUTH_HUB_URL` in `backend/.env` is `http://localhost:3000`. The backend checks the token issuer against it, so sign-in will probably be refused until they match (not tested).
- Delete the two test users and their chat from the real Firebase project and Cloudinary?
- Backend tests do not start after `npm ci` with npm 11.19 (`jest-util` is skipped as optional); CI passes. Add `jest-util` to devDependencies, or use `npx npm@10 ci`?
- The web app shows no message when a non-image is picked (`frontend/src/lib/pickImage.ts` doesn't handle the picker's error).

## Context to remember
- `e2e/run.sh` uses a production web build, so it doesn't catch errors that only happen in `expo start`.
- `e2e/run.sh` needs ports 3000 and 8081, which the local AuthHub containers also use.
