# Prism backend

Express + Firebase Admin. It verifies AuthHub access tokens (RS256, via AuthHub's JWKS),
does every write to Firestore, and issues Firebase custom tokens so the app can listen live.

## Setup

1. `npm install`
2. Firebase Console → Project settings → Service accounts → Generate new private key.
   Save it as `service-account.json` here. It is git-ignored; never commit it.
3. `cp .env.example .env` and fill in the values, including the three Cloudinary ones
   (Cloudinary dashboard > Settings > API Keys). Without them, everything works except
   photo uploads, which answer 503 and say Cloudinary isn't set up.
4. `npm run dev` (or `npm run build && npm start`).
5. Deploy the rules and indexes: `npm run deploy:rules -- --project <your-project-id>`.

6. If the project has chats from the earlier version: `npm run migrate` (dry run), then
   `npm run migrate -- --apply`. Older chats won't show in the app until this has run.

`GET /health` says whether Firebase is connected. Without the service account every other
route answers 503.

## Tests

- `npm test`: unit tests, no services needed.
- `npm run test:emulator`: starts the Firestore and Auth emulators (needs Java 11+)
  and runs the unit tests, every API route, and the security rules tests.

## API

All routes need `Authorization: Bearer <AuthHub access token>`.

| Route | What it does |
| --- | --- |
| `GET /auth/firebase-token` | Creates or refreshes your profile, returns a Firebase custom token |
| `GET /users/me`, `PATCH /users/me` | Your profile (name, about, avatarUrl) |
| `GET /users/search?query=` | People by name prefix (any case) or exact email |
| `GET /users/:uid` | Someone's public profile |
| `POST/DELETE /users/me/fcm-token` | Save or remove this device's push token |
| `POST /users/me/presence` | "Last seen" ping |
| `GET /groups/my` | Your chats with unread counts |
| `POST /chats/direct` | Open the 1:1 chat with `recipientUid` (one per pair) |
| `POST /groups` | Create a group (`name`, `members`) |
| `GET/PATCH /groups/:id` | Chat details; admins can rename, describe, set a photo |
| `GET/POST /groups/:id/members` | Members with roles and `lastReadAt`; admins add people |
| `DELETE /groups/:id/members/:uid` | Leave, or (admin) remove someone |
| `POST /groups/:id/members/:uid/admin` | Make or remove an admin |
| `GET/POST /groups/:id/messages` | Read (`limit`, `before`) or send (`text`, `type`, `mediaUrl`, `visibleTo`, `replyToId`) |
| `POST /groups/:id/read` | Mark the chat read |
| `POST /groups/:id/messages/:mid/react` | Set or clear (`emoji: null`) your reaction |
| `DELETE /groups/:id/messages/:mid` | Delete for everyone (sender only) |
| `POST /media/upload` | Upload an image (`purpose`: chat, avatar, status, group-avatar); stored in Cloudinary |
| `POST /status`, `GET /status/feed` | Post a status; yours and your contacts' active ones |
| `POST /status/:id/view`, `GET /status/:id/viewers`, `DELETE /status/:id` | Views and deleting |
| `POST /calls`, `PATCH /calls/:id`, `GET /calls` | Start, act on (`accept`, `decline`, `cancel`, `timeout`, `end`) and list calls |

## Ghost Mode

`visibleTo` is `['ALL']` for a normal message, or the chosen members plus the sender.
The backend rejects recipients outside the chat, keeps Ghost Mode messages out of the chat
list preview, and only bumps unread counts for the chosen people. The Firestore rules let a
member read a message only when `visibleTo` contains `ALL` or their uid.

## Photos (Cloudinary)

`services/images.ts` is the only place that knows where photos live.

- The app posts the file to `/media/upload`. The server checks the sign-in, that it's an
  image under 10 MB, and (for chat photos) that you're in the chat.
- It then uploads to Cloudinary with the API secret, into `prism/<groups|users|status>/...`
  under a random 32-character name, scaling anything bigger than 2048px down.
- It answers with Cloudinary's `https://res.cloudinary.com/...` address, which the app
  stores on the message, profile or status.

Cloudinary addresses are public to anyone who has them but can't be guessed, the same as
the Firebase links before. Deleting a message, status or profile photo does not delete the
file from Cloudinary yet.
