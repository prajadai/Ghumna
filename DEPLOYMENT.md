# Ghumna · free deployment guide

This deploys the existing TripTogether application for a personal group. Friends use one HTTPS Vercel URL. Vercel serves React and forwards /api requests to one Render web service. FastAPI stores shared data in Neon. The standalone sample workspace stays in each visitor’s browser until they sign in. Accounts, trips and group-board content persist in PostgreSQL.

## Audit findings and decisions

| Priority | Finding | Resolution |
| --- | --- | --- |
| Critical | Separate provider subdomains would break the existing first-party refresh-cookie flow. | Vercel rewrites /api to Render. Cookies are host-only, Secure, HttpOnly and SameSite=Strict. The frontend keeps bearer tokens in memory. API responses have private, no-store caching. |
| Critical | Fixed ports, SQLite fallback and ephemeral signing keys were unsuitable for a hosted release. | Render starts one production worker on PORT after Alembic succeeds. Hosted settings require TLS PostgreSQL, an exact HTTPS frontend origin, secure cookies and a stable signing secret. |
| Critical | Uncontrolled upgrades or a payment method on Render could allow usage charges. | Use the account and plan checks below; the blueprint selects a single free instance. |
| Critical | Polls and discussions existed only on the roadmap. | An additive migration and signed-in group board provide polls, vote changes, and paginated discussion. Owners/editors contribute; viewers can read results. |
| Recommended | Every active tab polled every 15 seconds, loading related data once per trip and split data once per expense. | Batched reads, 50-trip pages, 20-item board pages, gzip, in-memory workspace data and refresh on user interaction/focus. Board refresh is also available manually. |
| Recommended | Slow first connections looked like failures. | A user action after idle triggers a shared readiness probe. After 2.5 seconds the UI explains the delay. Up to three probes use 25-second timeouts and 1/2-second backoff. Mutations start after readiness succeeds. |
| Recommended | Large cover download and rarely used UI in the startup bundle. | WebP cover, lazy-loaded forms and group board. |
| Optional | Live push, external monitoring and file storage would add operational dependencies. | Use request-driven updates and provider dashboards. Profile and cover images accept HTTPS URLs. There is no upload endpoint, file quota to consume, or persistent filesystem requirement. |

Trip membership is checked on private reads and mutations. Scoped ORM queries use bound parameters. Shared edits compare trip versions; expense submissions have unique request IDs. Password hashing is salted scrypt with bounded concurrent work. JWTs expire in 15 minutes; refresh tokens rotate, expire in 30 days and are stored as digests. Invitations are reusable seven-day role-specific links stored as digests. Anyone holding a valid invitation can join with its role. Browser writes carrying an origin must match the configured frontend. CORS permits that exact origin. React renders comments as text. Validation responses omit rejected inputs. Sensitive authentication routes have a single-process rate limit. The app does not use WebSockets. [OWASP CSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)

## Free-plan checks

Checked against provider documentation on December 28, 2026. Use personal free accounts with **no payment method**, subscriptions, marketplace billing or trials. Decline any request for a card, paid upgrade or paid add-on. If signup is blocked by identity or billing verification, keep using local Compose. A free plan can suspend service; this budget cannot buy guaranteed uptime.

| Service | Relevant limits and action at the boundary |
| --- | --- |
| Vercel Hobby | Personal, noncommercial use. Monthly allowances include 100 GB fast data transfer, 10 GB fast origin transfer and 1 million CDN requests. Most exceeded resources become unavailable until the usage window resets. Use provider subdomains and bundled static images. [Hobby limits](https://vercel.com/docs/plans/hobby) |
| Render Hobby + Free instance | 750 running hours per workspace per month; idle web services spin down after 15 minutes and can take around a minute to resume. Hobby includes 5 GB outbound traffic. Without a payment method, bandwidth exhaustion suspends services and exhausted build minutes stop builds. Hobby includes 500 Starter build minutes per month. Free instances have ephemeral disks and no interactive service shell. Use a single service; do not add uptime pings. [Free services](https://render.com/docs/free) · [Bandwidth](https://render.com/docs/outbound-bandwidth) · [Build pipeline](https://render.com/docs/build-pipeline) |
| Neon Free | Per project: 100 CU-hours/month, 1 GB PostgreSQL storage and 5 GB public transfer/month. Compute suspends after five idle minutes. Exhausted compute or transfer can suspend access until reset; the storage cap blocks growth. Free restore history is up to six hours or 1 GB of changes. An independent local dump is valuable. [Neon Free allowances and enforcement](https://neon.com/docs/introduction/plans) |
| GitHub Free | One personal private repository fits the unlimited private repository allowance. Provider Git integrations build directly. No Actions, Codespaces, Packages or LFS are needed. [GitHub Free](https://docs.github.com/en/get-started/learning-about-github/githubs-plans) |

## 1. Prepare the GitHub repository

Run the verification commands in README.md. Create an empty repository under your **personal GitHub Free account**. For a new checkout without Git history, from the project root:

```sh
git init -b main
git add .
git diff --cached --stat
git status --short
```

Inspect staged files before committing. Keep .env files, SQLite databases, venvs, dumps, tokens and provider credentials off GitHub. Only .env.example should contain example settings. Then commit and push using your own GitHub URL:

```sh
git commit -m "Prepare trip planner for free hosting"
git remote add origin https://github.com/YOUR-ACCOUNT/YOUR-REPO.git
git push -u origin main
```

For an existing repository, reuse its branch and remote. Grant hosting integrations access only to this repository.

## 2. Create Neon and collect connection strings

Choose the **Free** plan directly in the Neon console. Create one PostgreSQL project and database in a region near the Render service. Keep scale-to-zero enabled. In **Connect**, select the database and role, copy the pooled connection string, then switch pooling off and copy the direct string for the same database. Keep the certificate/SSL parameters Neon supplies. The app accepts standard postgresql:// URLs and uses psycopg 3 internally.

| Setting | Location | Value |
| --- | --- | --- |
| DATABASE_URL | Render secret | Neon pooled URL, hostname containing -pooler, with sslmode=require or stricter |
| MIGRATION_DATABASE_URL | Render secret | Neon direct URL with matching database/role and SSL parameters |
| JWT_SECRET | Render secret | Generated by the blueprint; keep stable across releases |
| APP_ENV / COOKIE_SECURE | Render | hosted / true |
| FRONTEND_ORIGIN | Render | Exact canonical HTTPS Vercel origin, without a path |
| PORT | Render | Assigned by Render |
| BACKEND_ORIGIN | Vercel production build | Exact HTTPS Render origin without a path |

Runtime allows two pooled local connections plus two overflow connections and checks connections before reuse. Migrations use a separate direct connection. Database credentials belong only on Render or in a private operator shell.

## 3. Deploy the API and migrate

Choose a **Hobby workspace** in Render. Create a Blueprint from the repository and review render.yaml before applying it. The preview should contain exactly one Docker **Free** web service and no database, worker, disk or paid instance. Set the two Neon secrets and the planned Vercel production origin. You can correct that origin once Vercel assigns its final URL.

During startup the production Docker image opens the direct database connection and runs `alembic upgrade head`, then starts one Uvicorn worker on 0.0.0.0:$PORT. Connection initialization retries are bounded. Migration failures stop startup. Render checks /healthz without querying Neon. Test /api/ready once manually to check both API and database. Copy the assigned https://…onrender.com URL.

For manual migration inspection, install backend/requirements.txt in a local virtual environment, set DATABASE_URL and MIGRATION_DATABASE_URL privately to the deployed database URLs, then run from backend:

```sh
../.venv/bin/alembic current
../.venv/bin/alembic heads
```

If an operator needs to apply a pending release manually, use the matching Git revision and run `../.venv/bin/alembic upgrade head` once, outside an active deployment.

## 4. Deploy the frontend and connect the origins

Import the personal GitHub repository into a **Vercel Hobby** project. Use repository root `.`, Node 24, npm, framework Vite, build command `npm run build` and output `dist`. Set BACKEND_ORIGIN in Production **before building**. Use the production branch only for live data. Leave preview environments disconnected from production credentials and data.

Vercel reads vercel.mjs at build time. Its first rewrite forwards /api requests to the Render origin. Static assets and SPA navigation use the frontend build. Browser calls use relative URLs, so refresh cookies are first-party even when third-party cookies are blocked. Vercel needs only the public API origin. [Vercel programmatic configuration](https://vercel.com/docs/project-configuration/vercel-ts) · [External rewrites](https://vercel.com/docs/routing/rewrites)

Copy the stable https://…vercel.app URL into FRONTEND_ORIGIN on Render and apply the change. Share this canonical URL with friends. Both providers supply HTTPS on their generated subdomains. Generate invitations from the canonical frontend so invitees return to the same origin.

## 5. Verify the public deployment before inviting friends

1. Open the Vercel URL on mobile. Check /api/ready through that same URL. Expect JSON with ready=true, including after a cold start.
2. Register two test users in separate browser profiles. Create a trip as the first user. Confirm the second sees only their own workspace.
3. Create an editor invitation and open it as the second user. Check shared itinerary edits, task assignment and equal expense splits. Refresh the page and verify the session persists.
4. Create a poll, vote from both accounts, change a vote, and post a comment. Refresh the group board. Confirm one vote per member and that both can see the discussion.
5. Invite a viewer and verify read-only access. Sign out and check private API requests return 401. Confirm a stale trip edit prompts a refresh.
6. Allow the service to sleep naturally; repeat a sign-in or write and confirm the wake message and a single saved record. Share the frontend link once these checks pass.

## 6. Monitor and update

Check Vercel Usage for transfer and requests, Render Billing/Usage for hours, outbound traffic and build minutes, and Neon Monitoring/Billing for storage, transfer and CU-hours. Check weekly during the first month and after adding members. If close to a limit, pause sharing or wait for the reset. Keep all payment methods disconnected.

For releases, test locally, take a backup before a schema change, then push the tested commit. Watch Render build/start logs and migration status. Verify Vercel’s production deployment uses the same release and correct API origin. Keep schema changes backward-compatible during rollout. For an application regression, redeploy the last compatible Git revision. Review database recovery separately before changing schema or restoring data.

## 7. Back up and restore for free

Use PostgreSQL client tools matching the server major version or newer. Use Neon’s **direct** URL for dumps. Backups contain personal trip and authentication data; store them privately on encrypted local storage. Schedule a manual backup before releases and periodically while the database is accessible. Dumps consume Neon transfer.

```sh
umask 077
pg_dump --dbname="$MIGRATION_DATABASE_URL" --format=custom --no-owner --no-acl --file="ghumna-$(date +%Y%m%d-%H%M%S).dump"
pg_restore --list PATH_TO_DUMP
```

Restore to a **fresh empty disposable local PostgreSQL database** first. Set RESTORE_DATABASE_URL to its connection string. For recovery on Neon, use a separate empty database within available Free storage and the direct SSL URL. Run:

```sh
pg_restore --exit-on-error --single-transaction --no-owner --no-acl --dbname="$RESTORE_DATABASE_URL" PATH_TO_DUMP
psql "$RESTORE_DATABASE_URL" -c 'SELECT version_num FROM alembic_version'
psql "$RESTORE_DATABASE_URL" -c 'SELECT count(*) FROM trips'
```

Verify representative trips, membership, expenses and discussions before intentionally switching both Render connection strings to the recovered database. Retain the original database until the owner confirms recovery. [PostgreSQL backup and restore](https://www.postgresql.org/docs/current/backup-dump.html)

## 8. Troubleshooting

| Symptom | Check |
| --- | --- |
| Vercel config/build fails | Confirm root directory, Node version and BACKEND_ORIGIN in the build environment. Redeploy after changing it. |
| A refreshed page returns 404 or an API request returns HTML | Confirm vercel.mjs was included at the repository root and the external API rewrite takes precedence. |
| Registration works but login disappears on refresh | Inspect Set-Cookie on the Vercel /api/auth response. Use the canonical HTTPS site consistently. Check Cache-Control and the refresh cookie scope /api/auth. |
| 403 on a browser write | Check FRONTEND_ORIGIN against the browser origin exactly. A preview subdomain is a different origin. |
| 409 while editing | Reopen the editor with the current trip version and review changes before submitting. |
| Render is slow on the first action | Allow the readiness retries to finish. Check Render events and Neon quota if retries exhaust. Avoid automatic uptime monitors. |
| Render fails before binding a port | Check migration logs, database name, direct URL, TLS parameters and required hosted settings. Keep secrets out of shared logs. |
| Board reports a missing table | Check both database URLs refer to the same database and Alembic is at head. |
| 429 or quota suspension | Respect the cooldown or provider reset. Avoid repeated builds and retries. |
| Uncertain whether a write succeeded after a network interruption | Reload the workspace and inspect the record before manually submitting again. |

Local development continues to use `docker compose up --build`. The [README](README.md) covers local ports, hot reload, migrations and service debugging. Hosted deployment uses each provider’s Git integration independently.

## Verification performed before handoff

- Five backend integration tests passed on SQLite and five on an isolated PostgreSQL cluster. They cover registration/login, session rotation, invitation acceptance and expiry, trip isolation, role checks, conflicting edits, private tasks, expense rounding, duplicate prevention, poll vote changes, comments, validation and cascade behavior.
- Production React build and production Docker startup passed. Chromium exercised registration, persistent login, trip creation, checklist completion and expense entry. Desktop and 375-pixel mobile layouts loaded successfully.
- A simulated slow readiness request returned 503, showed the wake message inside the mobile form, and recovered on the second probe with exactly one registration POST. Mobile poll creation, voting and commenting passed.
- Hosted-mode FastAPI started with TLS PostgreSQL, separate migration/runtime URL settings, a custom port and an exact-origin CORS response. PostgreSQL data survived an API restart. A custom-format dump restored functioning tables and the saved discussion into a disposable database.
- Live GitHub integration, Vercel rewriting and cookie forwarding, Render sleep timing, provider-issued HTTPS and Neon’s managed pooler remain to be verified on the actual free accounts. No external resources were created. Execute the public checks in section 5 before sharing invitations.

### Registration email with Resend

New users verify a 12-character code in the registration window before their account or session is created. Existing accounts keep their current sign-in. Codes expire after 15 minutes. Register again after one minute to send a replacement. If delivery fails, registration can be retried.

Use Resend Free and verify a sender domain or delegated subdomain whose DNS records you control. Add Resend’s required DNS records, wait for domain verification, and create a sending-only API key scoped to that domain. Set **RESEND_API_KEY** and **RESEND_FROM** on the Render API service and redeploy. For local Compose, put these variables in the ignored .env file and recreate the API service. Leave both off Vercel. With only RESEND_API_KEY configured, the API uses onboarding@resend.dev for owner-inbox testing. Set RESEND_FROM to override this default for a verified sending domain. A missing API key still blocks registration.

Resend’s test sender can send to the email address associated with your Resend account. Sending verification mail to friends requires a verified sender domain. A Vercel or Render app hostname alone does not grant control of sender DNS. Check delivery events in the Resend dashboard when testing. [Resend sender restrictions](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)
