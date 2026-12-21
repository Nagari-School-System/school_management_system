# School policy decisions and acceptance walkthrough

[Issue #1](https://github.com/Nagari-School-System/school_management_system/issues/1) · [Phase 0](IMPLEMENTATION_PLAN.md#t00) · Revision 1

## Sign-off

| Date | Role | Scope | Decision |
| --- | --- | --- | --- |
| 2026-12-21 | Project owner | D01–D09, planning and synthetic tests | Approved |
| Pending | School decision owners below | Production use | No release approved |

The project owner approved these defaults for planning. Teams can use them to design interfaces, fixtures and tests. Each row identifies the school role responsible for resolving the remaining question before the listed release. The restrictions apply to new work. Existing records and live configuration are unchanged.

## Decision register

| ID and issue | Decision owner | Approved planning default | Still to confirm | Release blocked pending confirmation |
| --- | --- | --- | --- | --- |
| D01 · #4 | Registrar | Issue one active barcode per person. Revoke the old code on replacement. Keep QR off. | Which readers and card formats will the school support? | New card rollout and QR acceptance |
| D02 · #5 | Attendance lead | Use Africa/Lagos school time. Present through 07:45:59, late starting at 07:46:00 until the absence threshold. | Confirm campus timezone, absence threshold and any staff exceptions. | Automatic classification and offline replay under the new rules |
| D03 · #7 | Academic lead | Hide class rank in the portal, exports and PDFs. | Which classes may show rank? How should ties and incomplete results count? | Publication of ranked results |
| D04 · #16 | HR lead | Prepare records and interfaces only. Use fictional examples. | Confirm payroll scope, who can approve it and which calculations apply. | Live payroll calculations, payslips and disbursements |
| D05 · #5, #6 | Safeguarding lead | Staff manually check the current authorised list and identity before release. Hold and escalate if proof is missing or verification is offline. | Specify acceptable proof, exceptions, escalation and required approval records. | Digital departure authorisation and collection of identity documents |
| D06 · #3, #5, #16 | Data protection lead | Use synthetic records only in new pilots. Remove disposable fixtures after testing. Leave existing retention unchanged. | Set retention, access, deletion and backup expiry by record type, including photos, device queues and audit events. | Real-data pilots, new sensitive storage and automated deletion |
| D07 · #15 | School head | Disable AI for every age and class. Do not send learner data to a provider. | Approve eligible ages and classes, guardian consent, withdrawal, provider and oversight. | Student AI access and external processing |
| D08 · #13 | Curriculum lead | Use original fictional practice items only. Record authorship and review status. | Verify permitted uses, expiry and withdrawal for each external source. | Import or publication of third-party papers and answer keys |
| D09 · #15, #18 | Finance lead | No new paid services. Use test doubles and in-app examples. | Approve recurring costs, spending ceiling, alerts, stop conditions and budget owner. | Paid messaging, AI usage and new vendor commitments |

For each production decision, append the date, role, decision ID, approved scope, effective date and review outcome to the sign-off table. Keep identifying evidence in the school's private records. Record only a non-sensitive reference here. A change to one row leaves all other restrictions in force.

## Implementation gaps at the planning baseline

- **#5** — [Django settings](../core/settings.py) use UTC. [AttendanceConfig](../school/models.py) defaults to 07:45 and [the scanner service](../school/services.py) compares with `>=`. Inspect existing configuration before migrating. Convert event timestamps to school time before choosing the attendance date and applying thresholds. Test the original event time on replay.
- **#7** — [The report template](../school/academic_services.py) renders a position field even when the value is missing. With ranking disabled, omit the label and value from all outputs. Test with a populated position so a placeholder cannot hide a leak.

## Fictional family walkthrough

This is an acceptance scenario for future implementation. No live family or completed production test is represented. Use learner L01, guardian G01, unrelated guardian G02, collector C01 and class J1A. Each step describes an action and the evidence expected from a later test.

| Step | Action | Expected outcome |
| --- | --- | --- |
| 1. Admission | Admit L01 to J1A, link G01 and retry the same admission number. | One profile and one active enrolment remain. G01 can see L01. G02 cannot retrieve L01 by changing the URL. |
| 2. Identity | Replace L01's barcode A with B. Scan A and try QR. | Both attempts fail without creating attendance. The replacement history remains available to authorised staff. |
| 3. Arrival | Scan B at 06:45:59 UTC and replay after reconnecting. On the next school day scan at 06:46:00 UTC. | The first day has one present record at 07:45:59 Lagos time. The second has one late record at 07:46:00. A replay sends no duplicate notification. |
| 4. Collection | Try an unlisted collector, then try C01 offline. Restore connectivity and have staff verify C01 against the current list. | Both unverified attempts are held. Only the verified handover records departure, approving role, time and reason in the fictional audit trail. |
| 5. Practice | Give L01 an original, reviewed practice item. Attempt to load an unlicensed paper and call the tutor. | Practice works without a provider. The paper is unavailable and no AI or paid request leaves the application. |
| 6. Results | Save 18/20 and 63/80 as equally valued points. Preview, moderate and publish. | Drafts are staff-only. After publication L01 and G01 see 81/100 on screen and in the PDF. G02 is denied. No rank appears in either output or the export. |
| 7. Correction | Correct the first mark to 19/20 and republish after review. | The new total is 82/100. Authorised staff can trace the prior version. The guardian sees the released correction only. |

Use synthetic IDs and expected versus observed outcomes when reporting test results. Do not attach learner records, consent forms, photographs or credentials to public issues.
