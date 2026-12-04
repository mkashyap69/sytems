# 06. Local demo (no Google Cloud)

You can run the whole product on your own machine against one mock backend. Nothing leaves your computer and no keys are needed.

## On a laptop

```
pnpm install
pnpm demo
```

This builds the web app into `apps/app/dist-demo` (with fake sign-in switched on), starts the mock backend and serves the app. It prints two addresses:

- App: http://localhost:8081
- Mock backend: http://localhost:8787 (the app talks to this)

Stop it with Ctrl+C. Set `DEMO_SKIP_BUILD=1` to reuse the last build. Ports can be changed with `DEMO_WEB_PORT` and `MOCK_PORT`. If you change `MOCK_PORT`, rebuild so the app points at the new address.

To run only the backend (for example with `expo start --web`): `pnpm --filter @stackopolis/app mock`, then start the app with `EXPO_PUBLIC_AUTH_FAKE=1 EXPO_PUBLIC_API_URL=http://localhost:8787`.

## On a phone

The phone and the laptop must be on the same Wi-Fi.

```
pnpm --filter @stackopolis/app demo:native
```

This finds the laptop's address on the network (say 192.168.1.20), starts the mock on all network interfaces at port 8787, and runs `expo start` with `EXPO_PUBLIC_API_URL=http://192.168.1.20:8787`. Scan the QR code with Expo Go. If the wrong address is picked (VPNs, several network cards), set it yourself: `DEMO_API_URL=http://<your-ip>:8787 pnpm --filter @stackopolis/app demo:native`. If the phone cannot connect, check that the laptop firewall allows port 8787 and port 8081 (Expo uses 8081 too, so the web demo and `demo:native` cannot run at the same time).

The mock listens on all interfaces only in this mode, and it has no real security. Use it on a network you trust.

## What you can try

Open the app and play. The mock gives you:

- Sign in with any email and password (fake sign-in). Progress syncs to the mock, so a second browser that signs in to the same account gets the same progress. The account list lives in the browser, so a second device needs the same `localStorage` entry `stackopolis.fakeauth.accounts.v1`; the journey test copies it.
- Today's Daily Incident with three other players already on the leaderboard.
- A league cohort of eight named players (Ada, Bo, Cy, Dee, Eli, Fay, Gus, Hana). Opt in to join it.
- One open seasonal event, Winter Rush, with a leaderboard.
- For every new user: two designs in the gallery, Maya as a friend, and a friend request from Noor. Two shared designs from Maya and Noor open at `/shared/demo-shared-design-maya-0001` and `/shared/demo-shared-design-noor-0002`. Friend codes `DEMOMAYA` and `DEMONOOR` work too.
- Teach Pip grading, hints, and mock interviews with Wren, including turns and the scorecard. The model is a canned responder: it always answers with valid, believable output (grading scores 0.8, Wren finishes a door every second answer, the scorecard says 64%). It does not read your answers.
- Entitlements, Plans, Interview Sprint, teams and invites, profile export and account delete.

## Dev-only controls

Routes under `/__mock/` change the mock without a database. Call them with `curl -X POST`:

| Route | What it does |
| --- | --- |
| `/__mock/grant-pro` with `{"userId": "..."}` | Gives that user Stackopolis Pro. Your user id is in the browser's `localStorage` under `stackopolis.fakeauth.v1`. |
| `/__mock/revoke-pro` with `{"userId": "..."}` | Back to the free plan. |
| `/__mock/grant-team-plan` | Gives every team a plan with seats (billing does this for real), so invites work. |
| `/__mock/ai-refusal` with `{"count": 1}` | The model refuses the next calls, to see the fallback screens. |
| `/__mock/ai-error` with `{"count": 1}` | The next AI calls fail as if the model were down. |
| `/__mock/offset` with `{"days": 1}` | Moves the server's "today" by whole days. The app still uses the device clock, so use this only to look at the server side. |
| `/__mock/reset` | Forgets everything and seeds again. |

## Mocked and real

Real code, running locally:

- The request handlers in `services/api`: sync and pull, leagues, the Daily Incident (the server re-runs your design with the simulation engine to check your score), community, gallery, sharing, events, friends, teams, entitlements, privacy export and delete, and the AI request handler (quota, sessions, prompts, output checks).
- The whole app, the simulation engine and the content.

Mocked:

- Storage: everything is in memory and is lost when the mock stops (or on `/__mock/reset`).
- Sign-in: fake tokens (`fake.<userId>`). No emails are sent, so a team invite shows its one-time link on screen.
- The language model: a canned responder from `packages/ai` (`FakeLlmClient`), so answers do not depend on what you type.
- Payments: there is no Stripe or app store. Use `/__mock/grant-pro`. The Upgrade button needs `EXPO_PUBLIC_CHECKOUT_URL`, which the demo does not set.
- Push reminders, analytics and crash reports are off.

## The end-to-end journey

`pnpm --filter @stackopolis/app e2e:journey` walks one new player through the whole product on a phone-sized browser, then a few screens on a desktop-sized one, against the same mock. It saves a numbered screenshot per step and a pass or fail report in `apps/app/e2e-screenshots/journey/` (`report.json`). It keeps going after a failed step and exits with an error at the end if any step failed. It builds its own export (`dist-journey`) and picks a free port for the mock.

## App environment variables

The app reads these at build time (see `apps/app/features/config/env.ts`):

| Variable | Meaning |
|---|---|
| `EXPO_PUBLIC_API_URL` | Base URL of the API, used as-is (Cloud Run URL, or the mock at `http://localhost:8787`). The app calls `${EXPO_PUBLIC_API_URL}/sync`, `/league`, and so on. |
| `EXPO_PUBLIC_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_APP_ID` | Firebase web app config (all four needed). Real sign-in. |
| `EXPO_PUBLIC_AUTH_FAKE=1` | Fake in-memory sign-in; wins over Firebase. Used by the demo and the e2e tests. |

Sync turns on only with the API URL plus either Firebase or the fake sign-in.

## Email-link sign-in on a phone (real Firebase only)

Firebase needs an https "continue URL" for the email link, so the app uses `https://<authDomain>/profile` on native. To make that link open the app: enable Email/Password with "Email link" in the Firebase console, add the auth domain under Authorized domains, then add it as an associated domain (iOS) and an https intent filter (Android) for the app, and serve `apple-app-site-association` and `assetlinks.json` from Firebase Hosting. The link must be opened on the device that asked for it (the email is remembered there).
