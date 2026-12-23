# Requirements checklist

- [x] PostgreSQL, Prisma migration and idempotent seed of 3 services and 8 providers
- [x] Public validated enquiry form, mobile/service uniqueness
- [x] Mandatory providers, persistent fair rotation, monthly quotas, atomic allocation and pending reasons
- [x] Authenticated dashboard with provider details, search, filters, pagination and polling
- [x] Subscription and signed idempotent payment webhooks with history and failure handling
- [x] Protected tester panel for concurrent submissions, payment simulations and retries
- [x] Durable notification outbox, SMTP and development simulation
- [x] PostgreSQL integration tests for concurrency, allocation, payments and notifications
- [x] Responsive UI and documentation
- [x] Deployment setup instructions
- [x] Publish GitHub repository
- [x] Deploy a publicly reachable Vercel site
- [x] Verify public home, login and enquiry pages load
- [ ] Verify the deployed commit and production environment settings in Vercel
- [ ] Independently verify production database connectivity and provider records
- [ ] Verify authenticated dashboard, polling and evaluator access in an authorized session
- [ ] Verify test-tools workflows in an isolated evaluation environment
