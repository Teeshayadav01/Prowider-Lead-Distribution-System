# Technical explanation

The allocation transaction acquires a PostgreSQL advisory lock shared by all application instances. It checks mandatory providers first, then traverses the service's ordered optional pool from a stored cursor. Capacity is checked against the current UTC month's quota row. The cursor advances only after a complete allocation. An unavailable mandatory provider or insufficient optional capacity produces a pending lead with a recorded reason.

The lead and its assignments, quota increments, outbox entries and history commit together. Unique database constraints prevent duplicate mobile/service enquiries and duplicate provider assignments. A payment event uses the same lock, verifies its HMAC before processing, and records a unique event ID. A completed payment cannot reset quota again.

The dashboard reads authenticated database-backed endpoints every four seconds. Notification delivery happens after allocation commits. Failed messages remain in the outbox for retry without creating new assignments.
