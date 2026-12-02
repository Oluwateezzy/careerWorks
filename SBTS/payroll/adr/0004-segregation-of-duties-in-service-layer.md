# ADR-0004: Segregation of duties is enforced in the service layer against version history

- Status: Accepted · Date: 2026-11-16

## Context
"The person who prepares a payroll must not approve that same payroll." Checks that live only in templates or views can be bypassed (a direct POST, the API, the shell).

## Decision
- All transitions go through `sbts_payroll.services.workflow.transition(version, action, actor, comment)`.
- Each transition declares a required permission, allowed source states and an SoD rule. Approve: the actor must not appear in `WorkflowAction` for this version with action ∈ {`calculate`, `recalculate`, `edit_input`, `submit_for_approval`}. Bank submit: the actor must not be the preparer (DEC-11 may widen this).
- Superusers are **not** exempt from SoD (they are exempt from permission checks only for admin screens). A management command can grant a documented emergency override, which writes a `WorkflowAction(action="sod_override", reason=...)`.
- The SoD check and the state change happen in one transaction with `select_for_update()` on the version.

## Consequences
- + One choke point, unit-testable, consistent across UI and API.
- − Small teams need at least two people with payroll roles. This has to be confirmed with Management (DEC-10).
