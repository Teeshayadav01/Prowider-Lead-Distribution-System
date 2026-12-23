# Prowider

Prowider is a lead generation and automatic distribution workspace built for the full stack internship assessment. Customers submit enquiries publicly. Authorized staff monitor provider assignments, quotas, payment events and notification recovery.

## Stack and architecture

Next.js App Router and React provide the responsive interface and Node.js route handlers. Tailwind CSS and shared styles provide the interface. Prisma connects to PostgreSQL. Zod validates inputs, bcrypt hashes passwords, signed HTTP-only JWT cookies protect staff routes, and Lucide supplies icons. Nodemailer supports SMTP.

The browser submits enquiries to the API. The allocation service writes the lead, assignments, quota counters, rotation cursor, history and notification outbox records in a single PostgreSQL transaction. The dashboard polls its authenticated API every four seconds. All durable state is stored in PostgreSQL.

## Local setup

1. Install Node.js 22 or newer and PostgreSQL.
2. Run `npm ci`.
3. Copy `.env.example` to `.env`. Create a PostgreSQL database and set both database URLs. Use a direct connection for migrations and a pooled URL for application traffic where available.
4. Generate distinct random secrets of at least 32 characters for sessions and webhooks. Set an admin email and a password of at least 12 characters.
5. Run `npm run db:migrate`, then `npm run db:seed`. The seed is idempotent and preserves existing credentials.
6. Run `npm run dev` and open [the local application](http://localhost:3000).
7. Sign in at `/login` to access `/dashboard` and `/test-tools`. The public form is at `/request-service`.

## Environment

| Variable | Purpose |
| --- | --- |
| DATABASE_URL | PostgreSQL application connection |
| DIRECT_URL | Direct PostgreSQL connection for Prisma migrations |
| SESSION_SECRET | JWT signing secret, at least 32 characters |
| WEBHOOK_SECRET | HMAC secret shared with the payment sender |
| ADMIN_EMAIL, ADMIN_PASSWORD | Initial staff account used by the seed |
| NOTIFICATION_MODE | Set to development for simulated delivery, otherwise SMTP is required |
| SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM | SMTP transport settings |

Keep secrets out of source control. Use development notification mode only for testing. Seed provider email addresses are examples and must be replaced before using SMTP.

## Database and allocation

Service and Provider are linked by ProviderService. Lead has a unique mobile number and service pair. LeadAssignment has a unique lead and provider pair. Rotation stores the last selected optional provider per service. MonthlyQuota stores usage per provider and UTC calendar month. AllocationHistory records allocation outcomes. Subscription, Payment and PaymentEvent track payment processing. Notification is the durable outbox. User stores hashed staff credentials and roles.

Service 1 always includes Provider 1 and rotates two of Providers 2, 3 and 4. Service 2 always includes Provider 5 and rotates two of Providers 6, 7 and 8. Service 3 always includes Providers 1 and 4 and rotates one of Providers 2, 3, 5, 6, 7 and 8. Selection starts after the persisted cursor and skips inactive or full providers. If mandatory providers are unavailable or the optional pool cannot supply enough capacity, the lead remains pending with a reason and no assignments.

Allocation and payment processing share a PostgreSQL transaction advisory lock. This serializes quota decisions and resets across application instances. Database uniqueness protects duplicate submissions and assignments. Transactions use bounded retries for Prisma transaction conflicts. A new UTC month starts with fresh counters. A successful subscription payment explicitly resets that provider's current allowance to ten, as required by the assessment.

## Payment security

An authenticated staff member can create a pending subscription and payment using `POST /api/subscribe`. The webhook accepts the raw JSON body and a hexadecimal HMAC-SHA256 signature in `x-webhook-signature`. The event includes `eventId`, `reference` and `outcome` with value SUCCESS or FAILED. A unique event identifier and finalized payment status prevent repeat processing. Successful events activate the subscription and reset quota in the same transaction. Failed events are recorded without activation.

## Notifications

Allocation creates one outbox record per assignment. Delivery is attempted after the transaction commits. SMTP errors mark the record failed and leave the lead intact. The testing panel can retry failed and pending notifications. Development mode records simulated delivery without sending email. For production, configure SMTP and schedule an authenticated retry worker if unattended recovery is needed.

## API

| Method and path | Access | Purpose |
| --- | --- | --- |
| POST /api/leads | Public | Submit customerName, mobileNumber, city, serviceId and description |
| POST /api/login | Public | Sign in with email and password |
| POST /api/logout | Staff | Clear session |
| GET /api/dashboard | Staff | Provider data with search, service and page query parameters |
| POST /api/subscribe | Staff | Create pending payment for providerId |
| POST /api/webhook/payment-success | HMAC | Process signed payment event |
| GET /api/ops | Staff | Quotas, pending leads and outbox status |
| POST /api/ops/retry-allocation | Staff | Retry a pending lead by id |
| POST /api/ops/notifications | Staff | Retry notifications, optionally simulate failure |
| POST /api/ops/notification-failure | Staff | Create a test enquiry and simulate its notification failure |
| POST /api/ops/payment | Staff | Simulate SUCCESS, FAILED, DUPLICATE or INVALID for providerId |

Duplicate enquiries return HTTP 409. Validation errors return 400. Unauthorized staff requests return 401. The test tools generate real concurrent HTTP requests and persist test data.

## Tests

Run `npm run build` first. Against a disposable, freshly migrated and seeded PostgreSQL database, start the app on port 3100 and set RUN_INTEGRATION=1, ADMIN_EMAIL, ADMIN_PASSWORD and WEBHOOK_SECRET in the test process. Run `npm test`. TEST_BASE_URL overrides the server address. The tests mutate quotas and provider status, so never use a production database.

The integration suite covers authentication, duplicate submission, all service rules, rotation, twenty concurrent requests, mandatory inactivity, competition for the final slot, signed and duplicate payments, failed payments, notification retry and dashboard data refresh.

## Deployment

Deployment requires explicit approval. The build generates Prisma Client and builds Next.js. It does not run migrations or seed the database. The included `vercel.json` selects the Next.js framework and build command.

### Prepare PostgreSQL

1. Create a Neon project or Supabase project. Create separate production and preview/test databases.
2. Copy the pooled application connection string into `DATABASE_URL` and the direct connection string for the **same database** into `DIRECT_URL`. Keep the provider's TLS parameters. Use the provider's Prisma-compatible pooling settings.
3. In a trusted terminal or protected CI environment, securely supply the production URLs and seed credentials. Confirm the database identity and take a backup if it already contains data.
4. After approval, run `npm ci`, `npm run build`, `npm run db:migrate` and `npm run db:seed`. The migration command applies checked-in migrations. The seed creates the three services, eight providers and initial staff account without replacing existing passwords.
5. Replace the example provider email addresses with real addresses through a trusted database administration process before enabling SMTP.

### Configure Vercel

1. After approval, publish the repository and import it into Vercel. Select Node.js 22 or newer and the Next.js preset.
2. Set the environment variables below in the intended environment before deploying. Use distinct values and databases for previews.
3. Confirm the build command is `npm run build`. Do not add migrations or seeding to the build command.
4. Deploy only after the database setup and review are complete. Verify login, a public enquiry, allocation, dashboard polling and a signed test webhook in an appropriate test environment.
5. Configure monitoring and an operational process for failed notification retries. The testing panel provides manual retries.

### Environment variables

| Variable | Required | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL application URL, preferably pooled |
| `DIRECT_URL` | Yes | Direct URL for the same database, used by Prisma migrations |
| `SESSION_SECRET` | Yes | Random session signing secret, at least 32 characters |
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
- [ ] Review rate limiting for public enquiry and login endpoints before public traffic.
- [ ] Deploy and verify the actual URLs and dashboard updates.
- [ ] Monitor errors and notification failures.

## Submission links

Live demo and GitHub links are pending account authorization. After deployment, append the verified URLs here.

- Dashboard — `/dashboard`
- Customer enquiry — `/request-service`
- Testing tools — `/test-tools`

See [the technical explanation](TECHNICAL.md) and [requirements checklist](CHECKLIST.md).
