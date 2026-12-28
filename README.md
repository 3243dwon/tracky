# Tracky

On-device golf swing analyzer. Pick or film swings in the browser → MediaPipe
pose runs **entirely client-side** (your video never leaves the device) →
slow-mo player with skeleton + hand-tracer overlay, auto-detected key positions,
tempo, hand speed, kinematic sequence, clubhead path and swing-to-swing
consistency.

**Live:** https://tracky816.vercel.app

Formerly `swing-cv-web`; the web sibling of
the Python `swing-cv` tool. Honest by design: it measures what 2D pose is
good at, flags only faults that cost you a strike, and says what one camera can't see.

![The opening screen: a golfer at the finish of a swing, inside the sheet the club swept through the air, orange where it met the ball](app/opengraph-image.png)

## Features
- **An opening you scroll through**: the front page is one swing in 3D, with the scroll as its
  clock. The club sweeps a sheet through the air with a line every 1/60 second, the screen fills
  with orange at the strike, and the golfer goes back to the top to show the one thing to fix
- **Swing at your camera** (`#camera`): no club and no video needed. It draws you as a figure,
  notices when you settle and swing, times it, and hands back your own multi-flash picture to
  save or share. Camera frames are read and dropped; only the figure is kept, and only until
  the page closes. On a slow camera it says "About", because fewer frames make a rougher tempo
- **Swing against a friend** (`/s?c=…`): send a camera swing as a link. They swing at their own
  camera, the two are laid over each other, and it says who was longer going back or quicker to
  the ball. The swing is packed into the link itself (`lib/link.ts`), so there is no database, and
  the chat preview draws it (`/s/card`)
- **A picture you can touch**: move over the swing, or drag a finger across it, and the body goes
  to that moment and says how fast the hands were. Point at a number and it is drawn on the body
- **Slow-mo player** — skeleton + hand-path tracer drawn live over your video;
  0.25×/0.5×/1×, frame stepping, jump to address/top/impact/finish
- **Hand speed** — speed curve with peak & impact markers, scaled to mph from
  your height (clearly labeled an estimate; hands ≠ clubhead)
- **Pace** — tempo-based "too quick / on pace / too slow" read from the ratio
  of backswing to downswing, so slow-mo clips read the same
- **Kinematic sequence (experimental)** — pelvis/torso/hands firing order +
  timing before impact, X-factor top vs downswing stretch, from single-camera
  depth estimates with honesty caveats
- **Clubhead path** — traces the clubhead from frame-to-frame motion and reads
  whether the downswing comes down wider than the backswing (the over-the-top,
  slice/pull-producing path). Gated on trace quality, so a noisy track stays
  quiet instead of inventing a fault
- **Swing plane guide** — ideal plane vs where the butt of the club points at
  the top; experimental, shown for down-the-line clips only
- **Ball outcome (optional)** — tell it what the ball did and it relates that to
  what was measured. It never promotes a fault that didn't fire on its own
  thresholds, hedges when your report contradicts the measurement, and relates
  nothing on a low-confidence trace
- **Posture faults** — early extension and similar spine signals, flagged only
  where the camera view and angle are clear enough to trust
- **Long videos** — a motion-energy scan finds each swing in a range session
  (up to 3 min), then each swing is analyzed separately; multiple files work too
- **Consistency panel** — mean ± SD across swings, most-variable metric
  highlighted; one camera compares you with yourself far better than
  with anyone else
- **Swing Library + progress** — saves analyses on-device (IndexedDB), compares
  swings side by side, and reads a trend over time (it needs at least 4 swings
  before it will call anything a trend)
- **English or 中文** — one language at a time, switched in the header and remembered
- **AI coaching (optional, off by default)** — turns the numbers on the page
  into one coaching read written by Claude. See Privacy below

## How close the tempo is
`lib/timing.test.ts` films a drawn swing of known timing: standing still for one or two seconds
first, with a steady tracker and a shaking one, and with the shutter starting at different moments.
Each cell is the average and the worst distance from the true ratio:

| Swing | Video, 30 a second | Video, 60 | Live camera, 15 | Live camera, 30 |
|---|---|---|---|---|
| Usual, 2.4 to 3.1 | 0.06, 0.18 | 0.10, 0.26 | 0.06, 0.20 | 0.07, 0.22 |
| Quick, 1.5 | 0.09, 0.17 | 0.04, 0.07 | 0.18, 0.24 | 0.10, 0.18 |
| Slow, 3.7 | 0.23, 0.39 | 0.17, 0.39 | 0.25, 0.37 | 0.18, 0.36 |
| Pause at the top | 0.17, 0.25 | 0.18, 0.27 | 0.08, 0.21 | 0.15, 0.24 |

Quick swings read a little slow, most of all on a slow camera. A wait at the top counts as
backswing. Because a reading can be a few tenths out, a tempo just outside the smooth range is
called close to smooth and gets no correction.

This tests the timing, not the pose engine, and the swings are drawings. The strike is read as the moment the
hands are fastest, so a golfer whose hands peak well before the ball, or who stalls on the way down,
will read further out than this. How far a real person on
a real phone lands from the truth has not been measured.

## Privacy
Your video, images and pose landmarks never leave the device, and the Swing
Library stores only derived numbers and stills locally. The one exception is
opt-in: if you turn on AI coaching and tap "Get AI coaching", the
measured-numbers payload (never video, image or landmarks) is sent to this
app's `/api/coach` route, which forwards it to Claude. Before that, the page loads
Cloudflare Turnstile to check the request comes from a person; Turnstile is never
loaded for a player who has not asked for coaching. Without that, nothing you film is uploaded.

A shared swing is the other choice you can make. The link holds the drawing: a dozen poses of the
stick figure, the path of the pretend club, and the timing. It holds no picture and no name. Opening
the link sends it to this app's server, which draws from it and stores nothing, but whoever has the
link can see the drawing.

## Look
Pale green ground, deep green ink, Schibsted Grotesk only, five fixed text sizes plus one very
large line, open sections on one left edge, no card boxes. Rules to keep:
- **The golfer comes first, and the swing is a path around them** (`lib/figure.ts`, `lib/plate.ts`):
  one dot where the clubhead was at every tracked moment, so wide gaps are speed, with short dark
  marks on the way down. When the club can't be traced the dots are the hands, and it says so.
- **The front page is the same swing in 3D** (`lib/stage.ts` for the shapes and the scroll,
  `lib/paint.ts` for WebGL2, `components/Stage.tsx` for the page). The body is the sample's own
  joints, so the 17% it shows is the sample's 17%. It draws only while something moves, gets
  coarser on a machine that can't keep up and sharp again when it stops, and hands over to the
  flat picture where there is no WebGL2. With reduced motion the page cuts instead of gliding.
- **It rests just before the strike**, with the club coming down, everywhere but the front page.
- **The camera's club is pretend, and says so.** Nobody is holding one, so it carries straight on
  from the arms, steadied between camera frames. It never feeds a finding.
- **Say the finding first.** "You slide off the ball.", then the drill, then the evidence.
  With no fault the tempo is the headline; on a rough track it is "Too rough to call."
- **Orange means the strike or the live point.** It is a line or a fill, never text.
- **One thing at a time.** Numbers you would only look up are folded under "The rest of it".
- **The sample is made up and says so.** Its stated sway is checked against its own drawn body.

The link preview, `app/opengraph-image.png`, is a screenshot of the opening. Retake it when
that screen changes.

## Stack
- **Next.js 15** (App Router, TypeScript) + React 19 — deploys to Vercel; the
  only server code is AI coaching (`app/api/coach/`) and the entitlement read
- **@mediapipe/tasks-vision** Pose Landmarker (WASM served from this site by
  `scripts/engine.mjs`, model from Google; GPU delegate
  with a timeout fallback to CPU, because GPU init can hang on some iOS GPUs)
- **@anthropic-ai/sdk** — AI coaching only
- Analysis: `lib/analysis.ts` · club path: `lib/club.ts` · plane: `lib/plane.ts` ·
  pose/scan: `lib/pose.ts` · library: `lib/library.ts` · trends: `lib/trends.ts` ·
  drawing: `lib/draw.ts`
- Tests: Vitest (`test/` and `lib/*.test.ts`)

## Dev
```bash
npm install
npm run dev        # http://localhost:3000  (#demo for a synthetic preview)
npm test           # vitest
npm run typecheck
npm run lint
```
AI coaching is off unless the server holds all of its settings (see
`.env.example`); without them the coaching routes answer 401 or 503 and the rest
of the app is unaffected.

## AI coaching: what must exist outside the code
`/api/coach` spends money on every call and this repo is public, so the route
checks a Turnstile-earned ticket and counts every call in Redis before it calls
Claude (the reasons are in `lib/coach-guard.server.ts`). Every check fails
closed: a deployment missing any of these cannot spend at all.

| Setting | Where it comes from |
| --- | --- |
| Monthly spend limit on the Anthropic workspace that owns the key | Anthropic Console, that workspace's Limits settings. **The ceiling if every other gate fails; set it before the key goes live.** |
| `ANTHROPIC_API_KEY` | Anthropic Console, a key in that limited workspace |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Cloudflare → Turnstile → add a widget (mode: Managed) for the production and preview hostnames |
| `COACH_TICKET_SECRET` | `openssl rand -base64 48`; 32 characters at least |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Vercel → Storage → Upstash for Redis, connected to this project (injects both) |

Limits are constants in `lib/coach-guard.server.ts`: 5 calls per ticket (a ticket
lasts 10 minutes), 20 per IP per hour (an IPv6 /64 counts as one IP), and 400 per
day across everyone. For local work, Cloudflare publishes always-pass Turnstile
test keys; never put them in a hosted environment.

## Deploy
```bash
vercel deploy --prod --scope <team>
```

## Limits (stated in-product too)
2D single camera: reliable for tempo / head / key positions / your own
repeatability; rotation & speed numbers are honest estimates. It **cannot see the
club face**, and the clubhead path is a 2D trace from motion, so it can't tell a
slice from a pull on its own — only your report of the ball flight (or a launch
monitor) separates the two.
