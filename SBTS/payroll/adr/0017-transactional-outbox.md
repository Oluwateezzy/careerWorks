# ADR-0017: Transactional outbox for side effects

- Status: Accepted · Date: 2026-11-16

## Decision
- Notifications and e-mails are not sent where the business change happens. Services write an `OutboxEvent` (topic, payload of ids, unique `dedupe_key`) in the same transaction.
- The worker dispatches due events with SKIP LOCKED; each handler runs in the same transaction that marks the event dispatched, so database side effects (in-app notifications) happen exactly once. External effects (SMTP) are at-least-once, made idempotent by recording `notified_at` / `emailed_at` on the publication.
- Failures retry with back-off; after `max_attempts` the event is dead-lettered and counted in queue health.

## Consequences
- + A rolled-back change never notifies anyone; a crash after commit never loses a notification.
- − Notifications arrive a few seconds later (after the worker picks them up).
