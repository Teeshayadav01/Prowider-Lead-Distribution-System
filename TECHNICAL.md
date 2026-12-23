# Technical explanation

## Database relationships

- `Service` and `Provider` have a many-to-many relationship through `ProviderService`. Each service has one `Rotation` cursor.
- A `Lead` belongs to one service. `LeadAssignment` links it to providers, with a unique lead/provider pair. `AllocationHistory` records allocation outcomes.
- `MonthlyQuota` is keyed by provider and UTC month. Each assignment has at most one `Notification` outbox record.
- A provider can have subscriptions, each with payments and payment events. `User` stores staff roles and password hashes. `RateLimitBucket` stores shared, expiring request counters.

## Allocation transaction

The allocation transaction acquires a PostgreSQL advisory lock shared by all application instances. It checks mandatory providers first, then traverses the service's ordered optional pool from a stored cursor. Capacity is checked against the current UTC month's quota row. The cursor advances only after a complete allocation. An unavailable mandatory provider or insufficient optional capacity produces a pending lead with a recorded reason.

The lead and its assignments, quota increments, outbox entries and history commit together. Unique database constraints prevent duplicate mobile/service enquiries and duplicate provider assignments. A payment event uses the same lock, verifies its HMAC before processing, and records a unique event ID. A completed payment cannot reset quota again.

The submission transaction creates the lead and checks mandatory providers before selecting the required number from the rotating pool. If capacity is insufficient, it records a pending reason and creates no assignments. Otherwise it creates all three assignments, increments quotas, advances the cursor and records the outcome. The transaction lock serializes allocation and payment quota resets across instances. The application retries certain Prisma transaction conflicts with a bounded delay.

## Delivery and dashboard

The dashboard reads authenticated database-backed endpoints every four seconds. Notification delivery happens after allocation commits. Failed messages remain in the outbox for retry without creating new assignments.
