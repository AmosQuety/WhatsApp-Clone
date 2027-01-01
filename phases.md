# Project Phases: Prism Messenger

Roadmap for **Prism**, a WhatsApp-style messenger with selective visibility (Ghost Mode).

## Phase 1: Authentication & Web Foundation
- [x] AuthHub sign-in and registration, with refresh tokens
- [x] Backend RS256 JWT verification against AuthHub's JWKS
- [x] Web-compatible secure storage fallback
- [x] Web version of the app, centred on wide screens

## Phase 2: Core Messaging & Filtering
- [x] Firestore schema with `visibleTo` on every message
- [x] Message endpoints with visibility checks
- [x] Security rules that enforce Ghost Mode and match the app's live queries
- [x] Live chat list and messages

## Phase 3: Premium UI
- [x] Dark "Prism" theme
- [x] Ghost Mode recipient picker and labels
- [x] Message bubbles with replies, reactions, ticks and day separators
- [x] Group creation, info, members and admins

## Phase 4: Contacts & 1:1 Messaging
- [x] Direct chats (one per pair)
- [x] People search by name or email
- [x] New chat and new group screens

## Phase 5: WhatsApp features
- [x] Read receipts, typing indicator, unread badges, last seen
- [x] Photos (upload through the backend to Cloudinary, so Firebase stays on the free plan)
- [x] Delete for everyone, copy
- [x] Status updates for 24 hours with viewers
- [x] Call signalling and call history
- [x] Profile and settings, log out
- [x] Android push notifications (needs a build with google-services.json)

## Phase 6: Quality
- [x] Backend API and security-rules tests on the Firebase emulators
- [x] App unit tests, type check and lint
- [x] Web end-to-end test with three users
- [x] CI for all of the above

## Next
- [ ] Live audio and video in calls (WebRTC + TURN, needs a development build)
- [ ] iOS and web push notifications
- [ ] End-to-end encryption of messages
