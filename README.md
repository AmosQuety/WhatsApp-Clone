# Prism — a WhatsApp-style messenger with Ghost Mode

Prism is a full-stack WhatsApp clone: one-to-one and group chats, status updates, calls, and
**Ghost Mode**, which lets you send a message in a chat that only the people you pick can see.

It runs on Android, iOS and the web from one Expo app.

## What it does

- **Chats:** direct and group chats that update live, unread badges, day separators,
  read ticks (blue once everyone has read it), "typing…", replies, reactions, copy,
  delete for everyone, photos with a full-screen viewer, and older messages as you scroll up.
- **Ghost Mode:** pick who in the chat sees a message. Everyone else doesn't see it, can't
  reply to or react to it, and gets no preview or unread badge for it. Enforced on the
  server *and* in the Firestore rules.
- **Groups:** create with members, rename, description and photo, add and remove people,
  make admins, leave (the group always keeps an admin).
- **Status:** text (on a colour) or photo updates that last 24 hours, visible to people you
  share a chat with, with a story-style viewer and a list of who viewed yours.
- **Calls:** voice and video call *signalling*: ringing, answer, decline, cancel, missed after
  45 seconds, end with a duration, and a call history. Live audio and video are not wired up
  yet (see "Not done yet").
- **Profile and settings:** name, about line, photo, "last seen", notifications, log out.
- **Sign-in** through [AuthHub](https://github.com/AmosQuety/AuthHub), with refresh tokens.

## How it fits together

```
Expo app (frontend/)  ──AuthHub token──▶  Express API (backend/)  ──Admin SDK──▶  Firestore
                                                    └──secret key──▶  Cloudinary (photos)
        │                                                                          ▲
        └──────── Firebase custom token ─── live, read-only listeners ─────────────┘
```

- Every **write** goes through the backend, which checks membership and Ghost Mode visibility.
- The app **reads** Firestore directly for live updates, signed in with a Firebase custom token
  the backend issues. `backend/firebase.rules` only allows queries the app actually makes.
- Photos go from the app to the backend, which checks who may upload them and then stores
  them in Cloudinary with the secret key. The app never talks to Cloudinary directly, so
  Firebase stays on the free Spark plan (Firebase Storage would need the paid Blaze plan).

## Running it locally

You need Node 20+, an AuthHub instance, and a Firebase project (or the emulators, below).

```bash
# Backend
cd backend
npm install
cp .env.example .env        # fill in AuthHub URLs and your Firebase project
# put your Firebase service account at backend/service-account.json (never commit it)
npm run dev

# App
cd ../frontend
npm install
cp .env.example .env        # point EXPO_PUBLIC_* at your machine's LAN IP
npx expo start              # press w for web, or scan the QR code with Expo Go
```

Deploy the Firestore rules and indexes once per project (they changed in this version):

```bash
cd backend && npx firebase deploy --only firestore:rules,firestore:indexes --project <your-project-id>
```

If your Firebase project already has chats from the earlier version, run the migration once
after deploying the backend (it shows what it would change first):

```bash
cd backend && npm run migrate            # dry run
cd backend && npm run migrate -- --apply # write the changes
```

### Fully local, no cloud accounts

`e2e/run.sh` starts the Firebase emulators, a mock AuthHub, the backend and the web app,
then signs up three test users in a browser and exercises every feature (16 checks):

```bash
(cd backend && npm install) && (cd frontend && npm install) && (cd e2e && npm install && npx playwright install chromium)
bash e2e/run.sh                     # run the browser checks
E2E_SERVE_ONLY=1 bash e2e/run.sh    # or just start everything and open http://localhost:8081
```

## Tests

| Where | Command | What it covers |
| --- | --- | --- |
| `backend/` | `npm test` | Ghost Mode, call states, file names and other pure logic |
| `backend/` | `npm run test:emulator` | Every API route and the Firestore security rules, on the emulators |
| `frontend/` | `npm test` | Read ticks, reactions, typing labels, dates and times |
| `e2e/` | `bash e2e/run.sh` | The web app end to end with three users |

CI (`.github/workflows/ci.yml`) runs all four on every pull request.

## Not done yet

- **Live audio and video in calls.** Ringing and call history work; the media needs
  WebRTC (`react-native-webrtc` plus a TURN server) and a development build, since Expo Go
  can't load it.
- **Push notifications** work on Android builds that include `google-services.json`. Expo Go,
  iOS (needs APNs set up in Firebase) and the web don't get pushes yet.
- **End-to-end encryption.** There is an endpoint to store a public key, but messages are not
  encrypted yet.

## License

MIT
