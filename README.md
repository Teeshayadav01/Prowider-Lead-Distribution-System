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

1. Create a managed PostgreSQL database in Neon or Supabase. Obtain pooled and direct connection strings.
2. Import the repository into Vercel with the Next.js framework preset and Node.js 22 or newer.
3. Set DATABASE_URL, DIRECT_URL, SESSION_SECRET, WEBHOOK_SECRET and notification settings in Vercel. Supply admin seed variables securely when running the seed.
4. Run `npm ci`, `npm run db:migrate` and `npm run db:seed` against the production database from a trusted environment. The build command is `npm run build`.
5. Deploy and verify the public enquiry form, staff login, dashboard polling and test tools. Use the managed database's TLS settings.
6. Replace example provider emails before enabling SMTP. Configure an external scheduled worker for unattended notification recovery.

## Submission links

Live demo and GitHub links are pending account authorization. After deployment, append the verified URLs here.

- Dashboard — `/dashboard`
- Customer enquiry — `/request-service`
- Testing tools — `/test-tools`

See [the technical explanation](TECHNICAL.md) and [requirements checklist](CHECKLIST.md).
