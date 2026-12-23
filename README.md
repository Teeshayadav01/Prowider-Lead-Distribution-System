# Prowider

Prowider is a lead generation and automatic distribution workspace built for the full stack internship assessment. Customers submit enquiries publicly. Authorized staff monitor provider assignments, quotas, payment events and notification recovery.

## Stack and architecture

Next.js App Router and React provide the responsive interface and Node.js route handlers. Tailwind CSS and shared styles provide the interface. Prisma connects to PostgreSQL. Zod validates inputs, bcrypt hashes passwords, signed HTTP-only JWT cookies protect staff routes, and Lucide supplies icons. Nodemailer supports SMTP.

The browser submits enquiries to the API. The allocation service writes the lead, assignments, quota counters, rotation cursor, history and notification outbox records in a single PostgreSQL transaction. The dashboard polls its authenticated API every four seconds. All durable state is stored in PostgreSQL.

## Project structure

```text
app/                            Pages and API route handlers
  api/[...path]/route.js         HTTP endpoints
  dashboard/                    Protected provider dashboard
  login/                        Staff sign-in
  request-service/              Public enquiry form
  test-tools/                   Protected, opt-in test panel
components/                     Client-side forms, dashboard and test controls
lib/                            Allocation, authentication, payments and delivery
prisma/
  schema.prisma                PostgreSQL data model
  migrations/                  Ordered database migrations
  seed.js                      Initial services, providers and admin
tests/integration.test.js       Disposable-database integration tests
TECHNICAL.md                    Database and transaction design
CHECKLIST.md                    Assignment and deployment checklist
```

## Local setup

1. Install Node.js 22 or newer and PostgreSQL.
2. Run `npm ci`.
3. Copy `.env.example` to `.env`. Create a PostgreSQL database and set both database URLs. Use a direct connection for migrations and a pooled URL for application traffic where available.
4. Generate distinct random secrets of at least 32 characters for sessions, webhooks and rate limiting. Set an admin email and a password of at least 12 characters.
5. Run `npm run db:migrate`, then `npm run db:seed`. The seed is idempotent and preserves existing credentials.
6. Run `npm run dev` and open [the local application](http://localhost:3000).
7. Sign in at `/login` with the seeded admin account to access `/dashboard`. The public form is at `/request-service`. The test panel at `/test-tools` also requires explicit enablement in an isolated test environment.

## Staff access

The login form establishes a signed, HTTP-only session cookie. The dashboard and its API require an ADMIN or TESTER account. The seed creates an ADMIN on a fresh database; an existing account with the same email retains its password and role. Share evaluator access through a private, approved channel.

When `TEST_TOOLS_ENABLED` is absent or false, `/test-tools` returns 404. Its `/api/ops` endpoints require a staff session and return 404 to authenticated staff when disabled. Enable the panel only with a separate test database. Its simulations and generated enquiries persist data. Keep it disabled in production.

Keep secrets out of source control. Use development notification mode only for testing. Seed provider email addresses are examples and must be replaced before using SMTP. The production variable checklist is below.

## Database and allocation

Service and Provider are linked by ProviderService. Lead has a unique mobile number and service pair. LeadAssignment has a unique lead and provider pair. Rotation stores the last selected optional provider per service. MonthlyQuota stores usage per provider and UTC calendar month. AllocationHistory records allocation outcomes. Subscription, Payment and PaymentEvent track payment processing. Notification is the durable outbox. User stores hashed staff credentials and roles.

Service 1 always includes Provider 1 and rotates two of Providers 2, 3 and 4. Service 2 always includes Provider 5 and rotates two of Providers 6, 7 and 8. Service 3 always includes Providers 1 and 4 and rotates one of Providers 2, 3, 5, 6, 7 and 8. Selection starts after the persisted cursor and skips inactive or full providers. If mandatory providers are unavailable or the optional pool cannot supply enough capacity, the lead remains pending with a reason and no assignments.

Allocation and payment processing share a PostgreSQL transaction advisory lock. This serializes quota decisions and resets across application instances. Database uniqueness protects duplicate submissions and assignments. Transactions use bounded retries for Prisma transaction conflicts. A new UTC month starts with fresh counters. A successful subscription payment explicitly resets that provider's current allowance to ten, as required by the assessment.

## Payment security

An authenticated staff member can create a pending subscription and payment using `POST /api/subscribe`. The webhook accepts the raw JSON body and a hexadecimal HMAC-SHA256 signature in `x-webhook-signature`. The event includes `eventId`, `reference` and `outcome` with value SUCCESS or FAILED. A unique event identifier and finalized payment status prevent repeat processing. Successful events activate the subscription and reset quota in the same transaction. Failed events are recorded without activation.

## Notifications

Allocation creates one outbox record per assignment. Next.js `after()` attempts delivery after the response, scoped to the new lead. SMTP errors mark the record failed and leave the lead intact. Concurrent workers claim records before sending and use a stable message ID. SMTP cannot guarantee exactly-once delivery after a crash between acceptance and recording success. Development mode simulates delivery without sending email.

An ADMIN can request a retry of up to three pending or failed messages with `POST /api/notifications/retry` using their session. The test panel also provides retry controls when explicitly enabled. Interrupted sending claims become eligible again after five minutes. Monitor failures and arrange authenticated operational retries. Background work remains subject to the hosting function duration limit.

## Request protection

PostgreSQL stores atomic, expiring rate-limit counters shared across instances. Enquiries allow 60 requests per minute per client, login allows 10 per 15 minutes per client and 30 per 15 minutes per email. Rejections return HTTP 429 with `Retry-After`. A missing rate-limit secret or database failure fails closed.

On Vercel, the application uses the platform's `x-vercel-forwarded-for` header. Outside Vercel it uses a shared bucket and ignores caller-supplied forwarding headers. Configure trusted ingress before using per-client identities on another hosting platform. Counters use HMAC keys and do not store raw IP addresses or emails. Expired buckets can be removed periodically with a reviewed database maintenance job using `DELETE FROM "RateLimitBucket" WHERE "expiresAt" < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')`.

Testing tools are disabled by default. Set `TEST_TOOLS_ENABLED=true` only in an isolated demonstration or test environment. Both the page and its APIs require an authenticated ADMIN or TESTER. When disabled, the operations are unavailable even to signed-in staff. Payment simulation and retries can alter the connected database. Keep this flag false for real production data. The signed payment webhook remains available independently.

## API

Routes are implemented in `app/api/[...path]/route.js`. POST bodies are JSON unless noted. Staff endpoints require the session cookie issued by login. Browser POSTs with an Origin header must match the request host, except the signed webhook. Examples below use synthetic data.

| Method and endpoint | Access | Request and successful response |
| --- | --- | --- |
| POST `/api/leads` | Public | Enquiry body below. 201 with `id` and `status`, plus `reason` when pending. |
| POST `/api/login` | Public | `{"email":"staff@example.com","password":"<password>"}`. 200 `{"ok":true}` and session cookie. |
| POST `/api/logout` | Staff | Send `{}`. 200 `{"ok":true}` and clears the cookie. |
| GET `/api/dashboard` | Staff | Optional `search`, `service` (1–3), `page` (positive integer). 200 with `providers`, `total`, `page` and UTC `month`. Four providers per page. |
| POST `/api/subscribe` | Staff | `{"providerId":1}`. 201 with `subscriptionId`, `reference` and `status` set to PENDING. |
| POST `/api/webhook/payment-success` | HMAC | Signed event below. 200 with `duplicate` and `status`. |
| POST `/api/notifications/retry` | ADMIN | Send `{}`. 202 `{"status":"Retry scheduled"}`. Schedules up to three pending or failed deliveries. |
| GET `/api/ops` | Staff + test tools | 200 with `providers`, `pending` and `notifications`. |
| POST `/api/ops/retry-allocation` | Staff + test tools | `{"id":"<lead-id>"}`. 200 with lead `id`, `status` and optional `reason`. |
| POST `/api/ops/notifications` | Staff + test tools | `{}` or `{"simulateFailure":true}`. 200 with `results` containing delivery IDs and statuses. |
| POST `/api/ops/notification-failure` | Staff + test tools | `{"serviceId":1}`. 200 with `lead` and `results`. Creates a real test enquiry. |
| POST `/api/ops/payment` | Staff + test tools | `{"providerId":1,"mode":"SUCCESS"}`. Modes are SUCCESS, FAILED, DUPLICATE and INVALID. 200 with simulation results and reference. Creates a pending subscription even for INVALID. |

### Enquiries

```json
{"customerName":"Sample Customer","mobileNumber":"9876543210","city":"Pune","serviceId":1,"description":"Request for service"}
```

The server trims text, requires names and cities of 2–100 characters, a 10-digit mobile beginning with 6–9, a service ID from 1 to 3 and a description of 5–2000 characters. Service IDs can be numeric form strings.

Example allocation response

```json
{"id":"<lead-id>","status":"ALLOCATED"}
```

An unavailable mandatory provider or insufficient optional capacity produces `PENDING_ALLOCATION` with a reason and no assignments. The same mobile may submit different services. A repeated mobile/service pair returns 409.

### Dashboard and payment examples

`GET /api/dashboard?service=1&page=1&search=Pune` returns a page of provider records, including services, current-month quotas and assignments with lead details. Search matches provider names or associated customer names, mobile numbers and cities.

Send a webhook JSON body such as

```json
{"eventId":"<unique-event-id>","reference":"<payment-reference>","outcome":"SUCCESS"}
```

Sign the exact raw body with HMAC-SHA256 using `WEBHOOK_SECRET` and send its hexadecimal digest in `x-webhook-signature`. Outcomes are SUCCESS or FAILED. A matching repeated event returns `duplicate:true` without resetting quota again. A successful event activates the subscription and resets the provider's current quota in the same transaction. Failure records the event without activation.

Example response to a newly processed successful event

```json
{"duplicate":false,"status":"SUCCESS"}
```

Subscription and simulation requests require an integer provider ID from 1 to 8. Webhook event IDs and references must be nonempty strings of at most 120 characters. For test notification failures, `serviceId` must be an integer from 1 to 3. The allocation retry accepts a nonempty lead ID.

### Errors and access

| Status | Meaning |
| --- | --- |
| 400 | Invalid JSON or request fields. Validation responses may include `fields`. |
| 401 | Missing or invalid staff session, invalid login credentials or invalid webhook signature. |
| 403 | Mismatched browser origin or insufficient role for admin notification retry. |
| 404 | Unknown route or test operations disabled for an authenticated staff user. |
| 409 | Unique constraint conflict, normally a duplicate mobile/service enquiry. |
| 429 | Enquiry or login rate limit exceeded; see `Retry-After`. |
| 500 | Unexpected processing failure, including database or configuration errors. |

Example error response for a duplicate enquiry

```json
{"error":"This mobile number has already submitted an enquiry for this service."}
```

Test operations require ADMIN or TESTER and `TEST_TOOLS_ENABLED=true`. They write to the connected database. Use an isolated environment for demonstrations.

Login requires a valid email and a password of 1–200 characters. Invalid credentials return 401. Notification retries through the test endpoint run synchronously; the ADMIN retry endpoint schedules delivery after the response.

## Tests

Run `npm run build` first. Against a disposable, freshly migrated and seeded PostgreSQL database, start the app and set RUN_INTEGRATION=1, ADMIN_EMAIL, ADMIN_PASSWORD, WEBHOOK_SECRET and the database URLs in the test process. Set RATE_LIMIT_SECRET on both servers to the same random value. The first server needs TEST_TOOLS_ENABLED=true and NOTIFICATION_MODE=development. Set TEST_BASE_URL to its address. Start a second server against the same disposable database and session secret with TEST_TOOLS_ENABLED=false and NOTIFICATION_MODE=smtp, using SMTP_HOST=127.0.0.1, SMTP_FROM=test@example.com and SMTP_PORT set to an unused local port. Set TEST_DISABLED_BASE_URL and TEST_SMTP_PORT to match. Run `npm test`. The suite starts a temporary SMTP fixture on that port and mutates quotas and provider status, so never use a production database.

The integration suite covers authentication, duplicate submission, all service rules, rotation, twenty concurrent requests, mandatory inactivity, competition for the final slot, signed and duplicate payments, failed payments, notification retry and dashboard data refresh.

## Deployment

The public deployment is available at [Prowider](https://prowider-lead-distribution-system-ten.vercel.app/). The source is published on [GitHub](https://github.com/Teeshayadav01/Prowider-Lead-Distribution-System). The deployed commit and authenticated production workflows require separate verification.

The build generates Prisma Client and builds Next.js. It does not run migrations or seed the database. The included `vercel.json` selects the Next.js framework and build command.

### Prepare PostgreSQL

1. Create a Neon project or Supabase project. Create separate production and preview/test databases.
2. Copy the pooled application connection string into `DATABASE_URL` and the direct connection string for the **same database** into `DIRECT_URL`. Keep the provider's TLS parameters. Use the provider's Prisma-compatible pooling settings.
3. In a trusted terminal or protected CI environment, securely supply the production URLs and seed credentials. Confirm the database identity and take a backup if it already contains data. Keep credentials out of shell history and logs.
4. After approval, run `npm ci`, `npm run build`, `npm run db:migrate` and `npm run db:seed`. The migration command applies checked-in migrations. The seed creates the three services, eight providers and initial staff account without replacing existing passwords.
5. Replace the example provider email addresses with real addresses through a trusted database administration process before enabling SMTP. The seed writes services and providers before validating admin credentials; verify both admin variables before running it. Review its upserts against any existing data first.

### Configure Vercel

Use the Production environment for production secrets and a separate database for Preview and Development. Set the variables in the table below in Vercel before building. Set `TEST_TOOLS_ENABLED=false` explicitly and `NOTIFICATION_MODE=smtp` for production. Configure the SMTP sender and credentials before accepting traffic. Seed-only variables can be supplied securely to the operator running the seed without adding them to the application environment.

The Node.js API route uses Prisma's PostgreSQL connection and Next.js `after()` for best-effort notification delivery. Configure monitoring and an authenticated retry process for the outbox. A function can time out or stop before delivery finishes.

1. For a new deployment, import the repository into Vercel. Select Node.js 22 or newer and the Next.js preset.
2. Set the environment variables below in the intended environment before deploying. Use distinct values and databases for previews.
3. Confirm the build command is `npm run build`. Do not add migrations or seeding to the build command.
4. Deploy only after the database setup and review are complete. Verify login, a public enquiry, allocation, dashboard polling and a signed test webhook in an appropriate test environment.
5. Configure monitoring and an operational process for failed notification retries. An ADMIN can use `POST /api/notifications/retry`. The test panel provides additional controls only in an isolated, enabled environment.

### Environment variables

| Variable | Required | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL application URL, preferably pooled |
| `DIRECT_URL` | Yes | Direct URL for the same database, used by Prisma migrations |
| `SESSION_SECRET` | Yes | Random session signing secret, at least 32 characters |
| `RATE_LIMIT_SECRET` | Yes | Separate random HMAC secret, at least 32 characters |
| `TEST_TOOLS_ENABLED` | No | Defaults to false. Enable only for isolated testing |
| `WEBHOOK_SECRET` | Yes | Separate random HMAC secret shared with the payment sender |
| `ADMIN_EMAIL` | Seed only | Initial staff email |
| `ADMIN_PASSWORD` | Seed only | Initial staff password, at least 12 characters |
| `NOTIFICATION_MODE` | Yes | Use `development` only for simulation; use `smtp` for real delivery |
| `SMTP_HOST` | For SMTP | Mail server hostname |
| `SMTP_PORT` | For SMTP | Mail server port, typically 587 or 465 |
| `SMTP_USER`, `SMTP_PASS` | If required by SMTP | Mail authentication credentials |
| `SMTP_FROM` | For SMTP | Authorized sender address |

Use secret management for all credentials. Do not commit `.env` files. Seed credentials need not remain in the application environment after seeding.

### Deployment checklist

- [ ] Review the code and local dependency changes, then approve publication.
- [ ] Verify the production and preview database identities and backups.
- [ ] Configure secrets and SMTP, and replace placeholder provider addresses.
- [ ] Apply migrations and seed only after explicit approval.
- [ ] Restrict access to staff testing tools. Their simulations modify the connected database.
- [ ] Set TEST_TOOLS_ENABLED=false for production and use a separate database for demonstrations.
- [ ] Configure RATE_LIMIT_SECRET and monitor 429 responses and expired counter growth.
- [ ] Review rate limiting for public enquiry and login endpoints before public traffic.
- [ ] Deploy and verify the actual URLs and dashboard updates.
- [ ] Monitor errors and notification failures.

## Submission links

- [Live demo](https://prowider-lead-distribution-system-ten.vercel.app/)
- [GitHub repository](https://github.com/Teeshayadav01/Prowider-Lead-Distribution-System)
- [Dashboard](https://prowider-lead-distribution-system-ten.vercel.app/dashboard) — staff sign-in required
- [Customer enquiry](https://prowider-lead-distribution-system-ten.vercel.app/request-service)
- Test tools — `/test-tools` is available only in an explicitly enabled test environment. The public deployment returned 404 during the read-only review.

See [the technical explanation](TECHNICAL.md) and [requirements checklist](CHECKLIST.md).
