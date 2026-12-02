# ADR-0007: Attendance mismatches create review exceptions. They are never deducted automatically.

- Status: Accepted · Date: 2026-11-16

## Context
"Compare biometrics with the approved roster and leave records. Flag missing punches or mismatches for review; do not automatically treat them as unpaid absence." Horilla's own engine can deduct leave or loss-of-pay automatically (`Contract.deduct_leave_from_basic_pay`).

## Decision
- `AttendanceSummary` is built per employee per period from published `Roster`, `Attendance` (biometric-fed) and approved `LeaveRequest`s. Each day without a match produces an `AttendanceException` with a type.
- For **hourly** employees, `payable_hours` defaults to *matched* hours (biometric ∩ roster, plus approved leave if paid). Exception days contribute 0 **pending** hours, shown separately. The summary cannot be approved while any exception is `pending`.
- For **monthly** employees, exceptions do not change pay unless a reviewer explicitly resolves one as `unpaid_approved` with evidence.
- Resolutions record the actor, the time and evidence. Operations resolves biometric issues and HR resolves leave issues.
- The Horilla `deduct_leave_from_basic_pay` behaviour is ignored by `sbts_payroll`.

## Consequences
- + No silent pay cuts. Every reduction has an approver.
- − More review work at month end. Mitigated by a bulk "accept roster" action for clean days and good filters.
