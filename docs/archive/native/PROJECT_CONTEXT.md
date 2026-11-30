# TeamStats — Project Context and Development Sequence

> Historical native implementation/context ledger. Start with PROJECT_DIRECTION.md for the current web direction. Entries below retain their original dates and evidence scope; older next-step instructions are inactive unless explicitly selected for current work.


## Latest owner scope — 2026-10-17

The owner authorizes a shared-manual-statistics first pilot with Sheets/media
delivery deferred, not removed. Remaining agreed features target2026-11-17;
provider/device gates and release approval still apply. The chosen support,
security and deletion-request contact is happybuddha1008@gmail.com. Existing
Google backup storage is capped at10GB; encryption/access/retention and real
upload/recovery remain unconfigured or unapproved where documented.

New authorized development: optional in-app iPad-first shot capture by one
manager for both teams, including our player-attributed field goals, team-level
opponent shots and side-button free throws with per-attempt results/Undo.
[PRD.md](PRD.md#in-game-shot-recorder-amendment--2026-10-17) is canonical;
[ADR0007](../../adr/0007-integrated-shot-capture-and-independent-reconciliation.md)
records the boundary. This supersedes older blanket live-tracking exclusions only
for shot capture. Its five source slices are now implemented, with separate local
model, signed synthetic service and rendered evidence in TESTING.md. Keep independent
shot datasets, coverage claims and score reconciliation distinct. Historical acceptance
below does not establish the new hosted/device/release gates.

Owner coverage decision (2026-10-17): the designated manager confirms every
field-goal/free-throw attempt was recorded, then the owner or an authorized
statistics reviewer approves that capture version. Until approval, confirmation
is awaiting review. Later saved edits require renewed confirmation/review. The
workflow is implemented in native source and prepared migration20, with isolated
authority/version/receipt and rendered evidence in TESTING.md. Existing/hosted
activation remains separate; no approved coverage transfers to local/device journals.

Historical acceptance snapshot (2026-10-14, native design continuation): PARTIAL.
READINESS.md and the latest TESTING.md receipts supersede its open-item list.
The reviewed game-centered SwiftUI pass adds real game context, task rows,
grouped scoring inputs, compact guidance, readable missing values and a bounded
revisitable guide. Explicit four-store local JSON export is implemented; no
restore, migration or upload. Future local saves request atomic complete file
protection; existing bytes are not rewritten. API-use privacy metadata is not
legal/distribution acceptance. See DESIGN.md and DESIGN_SYSTEM.md.

The native model run executed 168 tests, 7 skipped, 0 failures. Final simulator
build passed. Actual isolated iPhone scoring/table/two-player warnings, save and
relaunch passed; iPad shared game keyboard Save/completion and guide/export-picker
Cancel passed. Phone drawing/recovery and actual Reduce Motion passed. Representative
light/dark phone/tablet captures were inspected. Maximum-text phone fields,
keyboard Save/receipt and cold storage readback passed in an earlier bounded run;
final maximum-text reopening/short-footer recapture was interrupted and is not a pass.
Native contrast audit and actual landscape remain unresolved; photo Apply/Cancel,
repeatable AVKit controls, VoiceOver, hardware and actual 26.0 remain unverified.

Prior 45 signed hosted checks/13 migrations and actual private Google projection
fixture evidence remain valid; owner bootstrap was not repeated. Hosted media
capacity/worker, automatic Google delivery and team email stay disabled without
verified $0 prerequisites. SMS stays disabled. No production/public release or
original-record upload occurred. Later dated checkpoints supersede earlier gaps.

Owner addition (2026-10-12): coaches upload scouting reports for the upcoming
opponent. Implemented source/local continuation scope; see PRD.md's scouting-report section.
Council defaults now select PDF≤5MiB, existing same-team Game linkage, separate read/upload authority, owner approval and retained versions; see ADR0003. Eight initial native input-validation tests and iPad build passed; later actual local
byte storage/access checks passed. Hosted capacity/cost acceptance remains blocked. Do not interrupt
hosted activation or treat existing video approval rules as confirmed report rules.

Owner added Lincoln Devine's polish guide as a UI acceptance reference; PRD.md's
Human-use polish section records the rubric and native/security adaptations.
Guide successfully read on 2026-10-11; token-bearing URL intentionally excluded.
Audit results are not assumed passes. Incorporate the rubric into remaining
UI/recovery/physical-device validation without changing the $0 or offline scope.

Latest owner steering (2026-10-11): current prompt authorizes end-to-end
completion with installed Matt Pocock skills and LLM Council resolving ambiguous
design/product choices. Add owner roster management and grant/revoke/delegate
capability administration; enforce bounded delegation server-side and preserve
historical data. This supersedes earlier statements excluding roster management
or requiring a fresh bounded prompt for each feature. External credentials,
paid-service budget, real branding/roster and release authorization remain human
inputs, not facts Council can invent. See PRD.md's latest owner-administration section.

Last updated: 2026-10-14.

## Current owner continuation — 2026-10-12

Hudl shortcuts integrated inf7eb21d: supported new HTTPS destinations, retained
historical metadata, server/native credential-query repair.26+79 SQL and18 native
checks passed at recorded slice revisions. Extra approved local media tools are
installed and health/socket verified with documented loopback launcher settings;
this is not hosted/private-playback evidence. Member Team workspace source places
routine shared tasks outside protected administration; rendered acceptance pending.

Protected administrator identification is integrated: verified Auth email/phone
for existing same-team memberships, admin-only lookup and UUID fallback.20 local
SQL and17 native tests passed; hosted/UI acceptance remains pending. ADR0004
adopts actual private-byte lifecycle and optional offline clip delivery after five
independent Council analyses/reviews and synthesis. Local development is authorized;
unknown hosted capacity/cost controls still fail closed under strict$0.

Owner authorizes necessary free tooling/dependencies, including the proposed
local Storage/Functions/Imgproxy bundles, subject to provenance/pins/checksums,
licenses/disk checks and actual tool permissions. Strict$0/SMS-disabled/no production,
no history rewrite and record/Xcode preservation stay binding. Full films remain
on Hudl via optional game shortcuts; practice clips upload/play in-app with optional
offline downloads. On-device photo autofill is not a photo library. Approximately25
regular users plus unspecified testers; workload/capacity is not assumed.
Maroon is confirmed; DESIGN_SYSTEM.md/AccentColor use an accessible provisional
palette, not official school hex. Logo/icon/actual roster remain TODOs. Private
verified administrator identification and routine team navigation are now required.
Older approval-blocked tooling entries below are historical, not current gates.

## Current completion checkpoint

The older Step 1–6 notes below are historical. The end-to-end branch now includes
native Account, team/roster/capability administration, shared games/statistical
version workflows, accepted metrics/reconciliation, owner export status, reviewed
play animation, transient on-device photo review and private video-link metadata.
These are locally tested implementations, not a completed hosted release.

| Area | Evidence and remaining limit |
| --- | --- |
| Identity/access | 21 native Account fixtures and actual local Auth/RLS checks. Owner confirmed hosted app/Auth Users UUID match; trusted hosted SQL now verifies confirmed/nonanonymous account, no ban/deletion and a live session. Dashboard shows Free/email enabled/phone disabled. Owner-observed activation followed by16 independent hosted readback checks and read-only role denials; signed hosted access tests remain pending. |
| Shared statistics | SQL 136 baseline +37 approved-recovery checks and signed gateway 81 checks; actual local SDK workflow passed. Approved current-source corrections retain stale drafts read-only; explicit attachment preserves unsaved buffers. |
| Plays | 11 integrated geometry/play tests and 54 baseline +37 recovery SQL checks. Explicit Reload/Attach preserves buffers after uncertain recovery; device interactions unverified. |
| Photo | 14 native tests, including bounded file reads and actual synthetic Vision. Explicit mapping/confirmation only; no identity inference or persistent photo/text copy. Marked-form accuracy and picker interactions unverified. |
| Video links | 78 actual SQL and 14 native checks; actual local SDK practice/film lifecycle passed with target filtering. Private-file uploads/playback and quota/transfer enforcement have later source/local evidence; hosted media capacity and real Hudl access remain pending. |
| Sheets | Private empty destination verified; worker source and outbox tests passed, Google delivery disabled. Trusted service identity/runtime and billing-disabled proof remain unavailable. |
| Device/release | Current isolated rendering partially passed; app-control automation remains unreliable. Earlier `-10005` failures are historical; failed attempts stopped. Updated private checklist covers polish/navigation, rotation, large text, VoiceOver and keyboard/recovery. Actual26.0/physical devices and signing/production/release approval remain unverified. |

The owner executed the reviewed secured nine-migration/owner transaction and
observed all four activation flags true. Independent hosted read-only readback
passed16 checks: exact history, metadata ACL/RLS/no policies, all20 app-table RLS,
client write/read restrictions, export-field privacy, fixed-search-path definers,
verified owner/active membership and one bootstrap audit. Data API exposes only
public/graphql_public. Separate rollback role probes passed3 permission denials
and2 zero-row unverified-role reads. These are configuration/SQL-role evidence,
not distinct-user signed API acceptance. No activation/bootstrap rerun, grants,
provider settings, existing records or SMS changed. Signed hosted workflows remain
pending; security-sensitive test grants/credential setup need human confirmation.
See WORKFLOW.md for dated scope and historical preparation evidence.

The f682cfe polish rubric was audited before changes. Demonstrated fixes protect
unsaved navigation in local/shared game creation, play/media/photo review and
roster editing; pending requests freeze affected fields and show native progress.
Administration destinations survive model reloads, and admission messages distinguish
pending, active and removed responses. Confirmed server denial conceals cached
statistics/play/media content, including entry headers and completion rosters;
transient failures preserve recoverable buffers. A failed Retry after denial cannot
restore protected content. Current-context owner export denial also conceals it;
ordinary export errors and obsolete responses remain independent.
Seventy affected native fixtures passed; after the statistics repairs, all23
statistics fixtures passed. Final iPad simulator build passed. Standards review
found0 breaches; Spec found2 presentation/locking gaps, repaired and re-reviewed
with0 remaining concrete findings. Court dragging during pending Save remains a
targeted UI check. No new persistent connected cache or termination-restoration
promise was added; full offline synchronization remains deferred. The strict$0
budget and server-confirmed permissions/approvals are unchanged.
Additional local Storage/Functions/Imgproxy test tooling is awaiting approval.
The integrated native suite passed111 tests, with two opt-in local-server tests
skipped in that run. Actual local-server workflows are verified separately.
Final iPad simulator build passed. The new recovery slice passed Standards0
documented breaches and Spec0 findings; device behavior remains pending.
An unsigned local device archive of c0504a6 passed; its manifest declares26.0 and
iPhone/iPad device families. It is not a signed installable release or actual
26.0-runtime verification. Real signing/distribution and release approval remain pending.
An eligible consumer Gmail SMTP sender is a documented no-cost candidate for
team email, requiring separately authorized private sender/account setup and
real inbox verification. It has not been configured; default organization-only
mail is not a team delivery solution.

Completion work is on `codex/teamstats-completion`. Private task graph/acceptance
and coverage live in ignored `.scratch/teamstats-completion/spec.md`; generic
engineering configuration is in docs/agents. Structure/default local labels and
the official Supabase Swift SDK are owner-approved. Actual service configuration,
signing and release approval remain human inputs. The owner set a strict $0 budget;
paid SMS/AI and possible overages are not authorized. Adopted Council defaults
are summarized in docs/adr/0001-reviewed-dataset-versions-and-bounded-grants.md;
five independent analyses, five anonymous fresh-agent reviews and chairman
synthesis were performed. Provider capabilities still require primary research.
Read WORKFLOW.md's Project readiness audit for the 20-item checklist and remaining
sequence. PRD.md now states value/pain/audience and lean brand/UI standards;
README.md describes actual setup/status. Native Auth now supports PKCE email links and email/phone OTP,
private Keychain configuration/session restore, Retry and sign-out; remote SMS is
disabled. Twenty-one isolated native account tests passed, including real simulator
Keychain operations in a signed test host. These SDK fixtures do not prove hosted
delivery or deployed authorization. Server membership/grant/delegation/roster
source passed81 actual Postgres17.11 pgTAP checks after local tooling approval.
Required administration revisions reject stale/NULL requests. Real Auth gateway checks passed40 checks, with26 additional owner/session checks.
An opt-in native test verified real local Auth, Keychain session restoration and
roster create/edit/archive/history through the SDK. Hosted integration remains blocked.
Actual default-email-link PKCE verification and restart/session handling passed
on the isolated local stack through the native Account model. New Free projects
cannot customize default email templates; use the verified email-link route
without upgrading or adding a paid sender. Hosted delivery remains unverified.
Hosted configuration and centralized monitoring remain unavailable. Continue
independent work while banner interaction checks remain open. Shared games and
statistical lifecycle screens are now wired from Account/team administration;
the integrated build and65 native fixture tests passed. The actual local signed
statistical gateway passed81 checks; native connected workflow integration passed on the local stack;
locked-Mac UI checks are still outstanding. Metrics use accepted pointers only.
The server retains immutable corrections and atomic export enqueue, while actual Sheets
delivery remains disabled and unverified.
Status: requirements draft; Steps 1–6 complete. Games, shared box scores, and paired possession drafts are
stored locally. Possessions have independent team numbering, stable UUIDs,
missing-versus-zero counts, and unanswered/Yes/No turnovers. All possession data
is incomplete and unreviewed; no completion or approval controls are implemented.
Step 4 usability changes add accessible +1/-1 controls beside typing, Dynamic Type
column sizing, explicit horizontal content bounds, and No only for new turnovers.
Existing unanswered/Yes/No values stay intact; draft blanks remain missing.
Build/model checks and iPhone counter/typing/clearing/save/relaunch checks passed.
Normal iPad columns fit; larger iPad text and iPhone overflow can be brought fully
into view by focus scrolling. Owner confirmed both devices passed the remaining
manual swipe, larger-text, field reachability, keyboard and Save checklist.
Owner previously confirmed vertical scrolling and iPad keyboard Save/relaunch.
Actual 26.0 and physical devices remain untested. Completion/edit requests follow
backend authorization; advanced metrics and cross-sheet comparison remain separate tasks.
Step 5 local player game-total paint-touch drafts are implemented and verified.
The separate atomic `player-paint-touches.json` store uses stable
game/player keys, retains missing versus zero, and never derives player totals
from possessions. Existing temporary identities are unchanged. Build and focused
model checks passed; iPhone counters, invalid-input blocking, direct entry/clearing,
keyboard-visible Save and repeated saves passed. Five unique saved records remained
after app relaunch; the owner confirmed UI reopening passed. Existing games,
box scores and possessions stayed byte-identical on both simulators.
Simulator UI scrolling failed with error -10005 (`noWindowsAvailable`); retries
stopped. Owner confirmed the remaining iPad interaction and both devices'
larger-text/reachability checks passed. No actual 26.0-runtime or physical-device
testing was performed. Next: read-only local game summary with honest draft and
missing-data labels; completion, official metrics and reconciliation follow later.
Step 6 read-only local game summary is implemented and verified.
It reads the three existing stores independently, displays metadata/draft status,
saved player fields and independent paint touches, safe rebound/shot checks,
entered possession-record counts and inspectable possession records. Missing
values stay “Not entered”; viewing never writes or converts values. Empty stores
and errors are distinct, with Retry; every reopening reloads saved data.
Build/model checks passed. iPhone saved player values and iPad possession values/
entered count were inspected; larger-text visible layouts wrap readably. Owner
confirmed remaining reachability and refresh-after-edit checks passed on both
devices. Actual error/Retry interaction passed on iPad 26.4 using the unchanged
build in a separately identified test app/container: each of the three stores
showed an error instead of empty data; unaffected sections remained usable; Retry
recovered after repairing each isolated fixture. Original simulator records stayed
byte-identical. No source fix/rebuild was needed. Actual 26.0 and physical-device
testing remain unverified. Next: planning review and a bounded next-step definition;
do not infer authorization for another feature.

Individual shot/points validation fix: the prior check returned incomplete before
calculating entered makes, so partial contradictions were missed; notices were
also below the form/at the table's far right. The shared check now detects entered
scoring lower bounds greater than points, compares exact equality only with all
made-shot categories, and reports other incomplete/invalid/overflow states honestly.
Owner confirmed larger-text field reachability and keyboard-visible Save passed
on both devices for `56d0777`, closing that fix's remaining layout checks.
Scoring-warning presentation now uses one overarching red text/icon banner above
entry-mode controls, scoped to the selected player or all roster discrepancies.
Exact mismatches and partial lower bounds are distinguished. The header scrolls
and adapts to available height; redundant entry warnings are removed while useful
incomplete/invalid checks remain. Validation/storage and read-only summary are
unchanged. See WORKFLOW.md for verification results and any remaining limitations.


## Workspace and source of truth

Workspace: `/Users/narayanlekhi/Documents/ChatGPT/Basketball stats input app`.
Existing Xcode project: `TeamStats/TeamStats.xcodeproj`.
App source: `TeamStats/TeamStats/`.
Owner-specified public GitHub repository: `https://github.com/nanu731/rps-bball-app`.
Use this existing project and repository. Do not create a replacement project,
nested Git repository, alternate app, or workspace outside this folder.

Read applicable AGENTS.md instructions, PRD.md, and WORKFLOW.md before work.
PRD.md is authoritative for detailed product requirements. WORKFLOW.md defines
coordination and handoffs. This file is the concise entry point and sequence.
Resolve contradictions using the owner's latest explicit decisions; report them
rather than quietly inventing requirements.

## Product context

- High school basketball app for approximately 25 regular users (about 10 players
  and 15 staff), plus additional initial testers of unspecified number. Native
  Swift/SwiftUI, supporting iPhone and iPad. Include testers in capacity estimates.
- Minimum iOS/iPadOS 26.0. Game fields: date, opponent, our team's home/away
  status, and regular season/playoff. No scrimmages.
- Supabase holds official stats. Google Sheets receives automatic one-way
  exports of published data and accepted corrections.
- All statistical entry is after games. Manual entry first, photo autofill later.
  Absolutely no live game tracking in any phase.
- Initial pilot focuses on manual stats. Online submission first; offline sync
  is low priority. Playbook, videos, and photo extraction follow the pilot.
- Signup supports both email and phone as options; do not require both from
  every user. Authentication details and account linking still need agreement.
- Any app user can submit stats and corrections for owner approval. Selected
  owner-authorized users may publish without case-by-case approval.
- Coaches draw/save plays, and viewers see animated movement. Practice videos
  link to plays. Authorized users upload without individual review; other users
  upload pending clips that only the owner may approve for team viewing.
- Owner decision (2026-10-12): full-game files stay on Hudl. Game Film provides
  optional game-linked Hudl shortcuts, preserving existing link submission/review
  permissions; no full-game upload, native embedding or offline download is required.
  Hudl separately enforces provider access. Real-link iPhone/iPad acceptance remains
  unverified; no direct API access or exports are assumed.
- Practice clips of plays are the in-app video upload/playback scope. Private
  storage, real clip limits/retention, transfer capacity and download acceptance
  remain unfinished under the strict $0 budget. Fewer users do not verify capacity.
- Owner-managed permissions apply to stats, plays, and videos. Separate versus
  shared permission grants remains unresolved.

## Data scope

Player game totals: points, offensive rebounds, defensive rebounds, assists,
turnovers, steals, blocks, fouls, charges drawn, and made/missed counts for twos,
threes, and free throws. Derive total rebounds from offensive + defensive.
Record each of our players' game-total paint touches separately.

Manual box scores support both individual-player and whole-roster table entry
against the same records. Blank means not entered, not zero. Check entered points
against shot makes; preserve discrepancies for correction rather than overwriting
them. Compare game-total box-score points with advanced-sheet possession scoring
when both matching datasets are complete; missing data is not a passed check.

For each team's possessions: paint-touch count, offensive-rebound count,
made/missed tallies by shot type, and turnover outcome. No shot sequence is
collected. Offensive rebounds continue the same possession.

Pair our team's nth possession on the left with the opponent's nth on the right;
each team has independent numbering. Provide reversible entry-complete checkboxes
for the team sheets; unchecked sheets leave the game labeled incomplete data.
Legal possession groups all actions until the opponent legally possesses the
ball, including free throws and offensive rebounds. Period-ending possessions
with actions count; no-action holds until the buzzer do not count.
Completed datasets require an edit request approved by the owner or an authorized
dataset-editing reviewer before changes; revised data needs completion again.
Build drafts first; enforce completion/edit requests later with authenticated
backend permissions. Reviewer scope and reopen details remain to be settled.

Visual direction: restrained native SwiftUI, system typography, clear forms and
tables, consistent spacing and readable contrast. Avoid the owner's listed
gradient/card/animation/font/copy tropes; see PRD.md for the explicit exclusions.
No separate redesign is authorized by these preferences alone.
Owner requests the apple-design skill linked in PRD.md; translate its principles
to native SwiftUI without web libraries or conflicting glass effects.
Latest possession-entry defaults: new turnover No; numeric blanks allowed and
still unentered. Add +1/-1 controls alongside direct entry. Preserve saved nil
turnovers. Owner found horizontal access failing on both devices; vertical scroll
and iPad keyboard-visible save/relaunch passed. Next is a bounded Step 4 fix,
not metrics or backend work.
At possession-sheet completion, blank numeric fields become saved zeros. Warn
with Confirm/Go back and a per-user “Don't show this again” option. Suppression
applies to this warning only; validation/permissions still apply. No conversion
during draft saving or for unadded paired placeholders; box-score semantics stay
unchanged. Implement this later with authenticated completion, not the Step 4 fix.

Paint touch means intentionally establishing two feet in the paint with the ball.
Real Possessions is calculated separately for each team:
`team possessions - team turnovers + team offensive rebounds`.
The revised source notation `FTmade/attempted` yields misses = attempted - made.
A revised PDF draft is available as `rpsadvstatsdraft-revised.pdf`, pending owner
confirmation; old makes-only FT notation cannot supply misses.

Exclude 50/50 balls, ATOs, transition flags, shot-style classifications, timeouts,
quarter-score checkpoints, and any other unrequested collection fields.
Printed PDF names/numbers are arbitrary. Temporary arbitrary roster names/numbers
are explicitly permitted until the owner supplies the fixed roster after tryouts.
Label that roster as temporary; do not invent actual school branding or game stats.
Use obvious TODO markers and truthful empty states for missing owner content.

## Security and review

Publishable Supabase key in the app; secret/privileged keys, spreadsheet
credentials, and AI secrets on trusted infrastructure only. Use Supabase Auth,
RLS, protected owner-managed grants, private media policies, HTTPS, secure
credential storage, and database/server validation. UI restrictions alone do
not establish permission enforcement.

Proposed correction behavior: retain published data while edits await review.
Only accepted changes affect stats and exports. Confirm this before implementing.
Do not add dependencies, restructure files, or delete work without owner approval.

## Remaining owner input by milestone

Foundation can proceed with empty states; it does not require a roster or secrets.

Before final entry/schema work: completed notation examples,
possession/page mapping, remaining paint-touch/possession boundary definitions,
player visibility, enrollment rules, and pending-edit/permission-granularity choices.

Before connected services: Supabase project details (public URL/key only in chat),
owner account identification, auth-provider setup, and Google Sheets destination.
Never ask the owner to paste privileged keys into a handoff.

For GitHub publication: use the owner-specified public repository above. No
remote was configured at the earlier planning inspection; inspect current state
and preserve any remote commits when connecting it.

Current PDF references in the workspace root: `rpsadvstatsdraft-revised.pdf` and
`boxscorestatsheet-revised.pdf`. Both include game type and home/away checkboxes.
`boxscorestatsheet.pdf` remains an unchanged copy of the original template.
A fresh local chat in this same checkout can read these files without inheriting
the planning chat's attachment history. Future supplied files must be saved in
the workspace if they are to be reliably shared across chats.

Before photo import: owner confirmation of the revised advanced PDF and marked
shot/tally examples. The actual roster will be supplied later; labeled temporary
names/numbers are authorized and must remain easy to replace.
Before playbook/video work: editor controls, review details, and media limits.
Before Game Film acceptance: real Hudl link opening, provider sign-in/access and
unavailable-link guidance. Full-game file limits/hosting are no longer app scope.
Practice clips still require actual file limits and storage/transfer verification.

## Development sequence

Each milestone may require several bounded prompts. Complete only the assigned
task, verify it, commit relevant changes, and return the short handoff.

1. Foundation: inspect the existing project/Git state, verify baseline builds,
   and establish simple iPhone/iPad navigation with truthful empty states.
   Connect/push GitHub only once the owner specifies the destination.
2. Resolve entry-specific open requirements; build local box-score, possession,
   and individual paint-touch entry against the agreed fields.
3. Implement local viewing and agreed calculations, including Real Possessions;
   validate against owner-approved examples without inventing sample game data.
4. Configure Supabase tables, Auth, membership, permission grants, and RLS.
   Confirm any dependency installation before adding the SDK.
5. Connect submissions, owner review, authorized publishing, corrections, and
   viewing. Verify with accounts having different permissions.
6. Implement one-way Google Sheets export with correction/duplicate handling.
   Confirm whether export must precede the pilot or immediately follow it.
7. Pilot manual stats on iPhone/iPad; resolve observed issues.
8. Add photo extraction into the existing entry/review workflow.
9. Add dynamic play authoring/viewing, linked practice videos, and Game Film
   uploads/playback linked to game IDs, with backend permission enforcement.
   Reuse common media behavior; split these into bounded prompts. Their relative
   order can be refined later.
10. Verify the complete app, finish distribution requirements, and release more widely.

## Coordination and handoff

Only one chat edits app code at a time. The planning chat owns decisions and
prompts; the implementation chat executes the current prompt. Context-file work
must also be coordinated to prevent overlapping edits.

Preserve existing work and staged changes. Commit only task-relevant files with
descriptive messages; never use a blanket commit to absorb unrelated work.
No force pushes, history rewrites, or deletion of existing work.

Step 1/2 handoffs and verification limitations are recorded in WORKFLOW.md.
Current minimum is 26.0. Build/simulator checks used 26.4; actual execution on
26.0 is unverified because that runtime is not installed.

Return 150–250 words, maximum 300, with:
`STEP`, `RESULT`, `CHECKS`, `GIT`, `DECISIONS`, `BLOCKERS / HUMAN INPUT`, `NEXT`.
Include branch/commit identifiers, dirty state, actual check results, and any
remaining human action. Do not repeat the whole PRD or include secrets.

Native integration review found and fixed transient-check navigation buffer loss
and cross-team completion validation. The affected35-test run passed; actual
interaction checks remain pending until the Mac is unlocked.

Real local native shared-statistics round trips now passed, including accepted
reopening/metrics/reconciliation and fresh verified signup without team authority.
Export worker/source passed54 local SQL and20 synthetic HTTP checks; malformed
Boolean activation is fixed. Google delivery stays disabled and unverified.

Owner export status now independently loads server queued/reserved/failed/delivered
receipts with Retry; errors do not hide the saved game snapshot. Sixteen connected
SDK fixture tests passed, and the actual local native workflow confirmed four
queued, undelivered jobs after four dataset publications. UI interaction and
actual Google delivery remain unverified. The owner has no hosted project yet;
a private Free-only setup guide is prepared, with no billing/SMS configuration.

Export-status navigation race fixed after review;17 affected tests passed.
Snapshot-scoped reads prevent stale results after switching/reopening games.

Playbook source is integrated from Account/team administration: stable generic
markers, authored movement steps, native drag/coordinate controls, playback and
reduced-motion positions; drafts, independent review, immutable publication and
successor revisions are server-enforced. Seven native play tests and54 actual
rollback SQL checks passed. The real local native SDK also saved/published/reopened
a play and retained its accepted drawing while creating a stable-marker successor.
Actual gesture/playback/VoiceOver/larger-text device interaction remains unverified.

Photo review is wired to selected existing player/possession draft targets in local
and shared entry. Native PhotosPicker/Vision keeps preview/text transient, validates
image/request bounds, proposes only standalone valid counts, and requires explicit
field mapping/value confirmation before changing unsaved buffers. Eight review
tests passed plus actual Vision on a corrected synthetic printed image. The first
image’s REBOUNDS0 was read as letterO; no substitution was added. Real marked-form
accuracy, picker interactions and both-device layout remain unverified.

Private video-link metadata/review is integrated from published plays and shared
game details. Ordinary active members submit practice links; protected film
eligibility remains separate from publication bypass. Only the owner approves
pending video resources; legacy review grants are inspection only. Nine native
fixtures and73 actual rollback SQL checks passed. Real local SDK practice/film
save/submit/owner-approve/reopen/successor checks passed without opening providers.
File upload, private playback, Hudl rights and hosted/media budget enforcement
remain unimplemented/unverified; saving a link does not establish them.

Play review: Standards0 breaches (optional action-enum suggestion); Spec1 stranded
stale-draft defect. Explicit retained-history recovery fixes it;37 additional
actual SQL checks and8 native play tests passed. Both play/media editors retain
unsaved buffers after intentional recovery; actual recovery navigation still
requires device inspection.

Photo import now reads bounded native provider files before allocating image Data;
all14 integrated photo tests passed. Possession review includes explicit
Unanswered/Yes/No turnover mapping, never inferred from text or numeric0.
Counts and optional Boolean answers enter only the existing unsaved record.


## Team discovery review repairs — 2026-10-12

Independent Standards and Spec source reviews identified transient roster-loading
warning overlap, inconsistent new-row spacing, automatic Team-tab reload discarding
unsent nested edits, and sign-out closing shared editors without a choice. Repairs
make loading/error/empty states exclusive, use8-point spacing, gate initial Team
loading to its stable context, and confirm both authenticated/error-state sign-out.
Scouting read/upload capability labels and practice-byte bypass labels now match
the new server contract. iPad26.4 simulator build passed after a sandbox-denied
CoreSimulator attempt; source review is not interaction acceptance. Existing native
UI, hosted media/capacity and physical/26.0 acceptance remain pending. Reviewed
private-file server/validator source merged as fe13446/f0d7214; actual isolated
server evidence is in supabase/private_files.md, with validator review repairs
underway. No hosted activation/bootstrap or local-record upload occurred.


### Trusted file/relay integration — 2026-10-12

Reviewed server and native-validator source is integrated through3d77305. Repairs
passed20 actual native file checks and25 gateway checks: portrait dimensions,
self-contained MP4 references, process-group containment and pointer-import safety.
The local Functions relay passed7 injected contract tests and actual signed PDF
upload/validation/submission/owner approval/exact-hash delivery plus anonymous and
invalid-operation denial. Real routing exposed a prefix mismatch; a regression
failed before repair. Unexpected diagnostic bodies are sanitized after a second
red regression. The current worker uses a copied reviewed pin/config; old binaries,
configuration, synthetic records and charges remain preserved. Hosted activation
was not rerun and hosted files remain disabled pending verified$0 capacity/hosting.
Simulator UI inspection is currently blocked by the locked Mac. Native client,
retention, playback and rendered interaction acceptance remain in progress.

### Private-file native integration — 2026-10-12

Integrated native models e7b119e and UI09bb6e2: published plays → Practice clips;
shared games → Scouting reports; Saved clips opens explicitly retained copies.
Immutable draft/review/history, same-ID metadata edits, uncertain-operation recovery,
current visibility checks and hash-verified native playback/PDF viewing are implemented.
No auto-upload of local drafts, full shared offline sync, hosted delivery or production
release. Actual local SDK upload/validation/publication/delivery/AVPlayer time advancement
passed; account26/cache5/file-model7 fixture cases passed across affected runs.
The native UI compiled on iPad26.4; rendered interaction acceptance is blocked by
the locked Mac. A separate two-test-host offline playback proof passed: distinct process IDs, same
app-relative file/version/hash, AVPlayer ready/time advancement, and zero observed
HTTP requests in both playback windows. Xcode relocated the container; literal
absolute-path stability and full app startup/Auth/offline UI were not tested. Final
integration suite/review are pending this checkpoint. Original records and personal index/bytes
passed preservation. Hosted capacity and signed access, Google worker, sender, real
forms/Hudl/assets and physical/26.0/release checks remain explicit external gates.

Preservation note: the personal Xcode UI-state working file changed between guard
snapshots during this session; its origin was not established. The merge's immediate
before/after snapshots were identical and its staged entry stayed unchanged. The
latest bytes were retained without restoration; both baselines remain private.
The scheme-state and unrelated project bytes/index,8 original JSON contents and
temporary roster identities remained unchanged. Do not claim the UI-state working
bytes stayed equal to the session's original snapshot.

### Final executable integration checks — 2026-10-12

The iPhone17/iOS26.4 integrated build/test run passed155 selected cases:151
executed,4 explicit opt-in integration skips,0 failures. Review then identified
terminal validator codes that could falsely enter reconciliation/access-lock recovery.
The final narrow repair rebuilt the app and passed all8 affected native cases,
including22 public error-code outcomes; all8 relay cases passed. Known content
rejection and neutral validator failure offer explicit new drafts while preserving
history; capacity/unavailable/uncertain outcomes retain conservative recovery.
Both final Standards and Spec source rereviews report0 remaining concrete findings.

Actual read-only isolated delivery receipts corroborate one delivery operation per
published synthetic clip despite cached reuse.26 current owned local listeners
remain loopback-only. Original8 local JSON contents and temporary identities are
unchanged. Personal staged entries remain unchanged; the separately disclosed
UI-state working-byte change is preserved, not overwritten. No activation/bootstrap,
hosted file deployment, local draft upload, paid service or production release.
No new rendered UI acceptance is claimed while the Mac is locked. Full app/Auth
relaunch/offline UI, current hosted signed access/capacity and provider integrations,
real forms/assets and physical/26.0/signing remain exact external/device gates.

### Rendered acceptance continuation — 2026-10-12,source4da97b6

Current isolated build/in-place installs passed on both 26.4 simulators; both opened.
Representative local empty/forms/details screenshots passed light/dark, five text
increments and settled landscape inspection. iPad synthetic new-game Save with
software keyboard and saved metadata passed. iPhone native large-text scroll reached
footer with toolbar visible. Remaining entry/tab presses and iPhone typing failed
to activate through automation, including fresh binding/keyboard forwarding; stop
retries and do not infer a source defect or claim connected/player/VoiceOver/full
app offline checks. Source unchanged; no unaffected model/provider suites repeated.

Existing hosted dashboard history shows nine baseline versions and no three latest
follow-up entries; Edge Functions shows no deployment. Missing private signed-test,
worker/Google/sender and fresh$0 hosting/capacity prerequisites remain. No SQL/snippet,
bootstrap, grant change, hosted deployment or service activation. A rejected snippet
creation was superseded by the safe existing migration-history view. Local bounded
capacity window expired; inspected read-only, charges/history preserved. Original
records, identities and protected working/staged snapshots remain unchanged this
turn, with older snapshots retained. Exact evidence/checklist stays private.


### Actual provider and recovered native acceptance — 2026-10-13

Three reviewed nonproduction follow-ups are applied; migration history now contains
13 versions including the appended domain-conflict repair. An actual stale command
initially timed out. Deliberate domain conflicts now use PT409/HTTP409 rather than
transaction-retry SQLSTATE40001; the 26 pinned definitions otherwise retain their
permissions and behavior. Native/gateway readers retain legacy-code compatibility.
No production deployment, original-owner bootstrap repeat, hosted file activation,
local-record upload or paid service occurred. SMS remains disabled; unknown hosted
capacity rejects reservations without creating file versions.

Five distinct controlled synthetic accounts passed45 named hosted checks: signed
admission/grants/bounded delegation, denied direct writes, revocation, missing versus
zero, stale saves, distinct review, completion versus publication, correction lineage,
Hudl validation and fail-closed capacity. Independent count-only readback preserves
existing rows' aggregate counts across22 tables outside the new TEST ONLY team;
this is not row-content/digest proof. The original timed-out checkpoint remains
unconfirmed and retained. No active stale request remained before continuation.

Actual private Google fixture exposed and repaired a latest-projection formula that
previously selected only one game/dataset group. Multiple groups, late older versions,
correction isolation,20-digit versions and idempotent retry passed. The operational
Sheet was unchanged. This is provider formula evidence, not automatic worker delivery.

Native fixes: compact Team selection opens its server-confirmed detail; explicit
Keep editing remains visible in iPad popovers; play buttons adapt to larger text
without splitting words. Independent Standards/Spec reviews found no remaining
source issue. Builds passed. Both device families passed synthetic new-game Save/
details, local paint blank/zero/counters/invalid/clearing/save/edit/relaunch and dirty
navigation. iPhone actual local Auth restore, protected Manage team/routine roster,
local/shared separation and authored movement passed. Full-app offline startup/viewer
passed with the actual backend stopped and retained video bytes unchanged afterward;
play/pause/scrub is still separate and blocked by absent native control exposure.
Private screenshots were inspected; the tested larger size was XXXL, not the maximum
accessibility size. Earlier light/dark/rotation evidence covers representative local
screens only. VoiceOver, Reduce Motion, remaining full entry/review/media journeys,
actual 26.0 and physical-device acceptance remain open.

Protected working/index bytes and8 original JSON stores/temp identities remain
unchanged from this continuation's initial snapshot. The newer personal UI-state
bytes observed at entry were preserved with all older snapshots; no guessed restore.


### Additional actual native acceptance — 2026-10-14

At source704bd3e, iPhone paired-entry blank/zero/counters, independent opposite-side
record, last free-throw field, keyboard Save and relaunch passed. Saved readback has
unique record identities, preserved missing values and explicit0; all original
records/temp identities remain unchanged. iPhone sign-out hides the former actor's
retained clip while preserving its bytes. iPad actual local email/PKCE account setup
passed. Both families passed Scouting/Hudl/accepted-statistics navigation and actual
previously validated PDF open/Close; these per-case passes remain valid even when an
unrelated case in the same bundle failed.

Fresh local PDF validation initially failed closed because the configured renderer
no longer matched its approved checksum. The changed original tool was retained,
not trusted or overwritten. An independently verified46-package upstream closure
(39 strict native-signature checks) passed bounded rendering and the actual pinned
validator. Only the owned loopback gateway's two renderer settings changed; no app
dependency, hosted worker or budget activation. New explicit upload after confirmed
missing bytes retains the old operation/checkpoint/history. Actual upload/submit/
owner approval and published hash/page-count readback passed; other media digests
remain unchanged. A labeled two-page PDF opened/scrolled/zoomed/closed on iPhone;
iPad scrolling and zoom-out passed, zoom-in confirmation remains pending.

The native contrast audit reported visible venue/game-type subheadline contrast.
Source6aeedc9 uses system primary text there; builds pass and private screenshots
show darker metadata. The audit still fails after that repair, including native
navigation-bar occlusion; a complete audit pass is not claimed. Independent source
Standards/Spec reviews found0 issues. No broad palette change or speculative fix.

Remaining exact UI gaps: full scoring-table journey; iPad opponent-field keyboard
focus; native AVKit Play/timeline exposure; rendered completion/correction/recovery,
photo Apply/Cancel, authored drawing, delayed writes,
maximum accessibility size/Reduce Motion/VoiceOver and full appearance coverage.
Mac desktop controls became unavailable after lock; native XCUITest continues.
Owner deferred physical testing; no physical install/test occurred. Actual26.0,
physical performance, real marked forms/Hudl rights and distribution remain separate.

### Account, scoring and layout follow-up — 2026-10-14

Direct iPhone controls verified derived rebounds (2 + 3 = 5), the reported partial
contradiction (points4/threes7 implies at least21), immediate banner removal with
an incomplete noncontradictory check, explicit free-throw0 and exact4-versus3 mismatch.
The Mac relocked before Save; that synthetic buffer remains unsaved. Table scope,
saved summary and this buffer's persistence are not claimed from those edits.

Actual iPad sign-out and distinct email/PKCE viewer verification passed. The former
actor's library was concealed, and the verified viewer lacked Manage team. Explicit
Keep created its own retained copy. Signed removal of only that synthetic viewer
preserved the owner, older memberships/grants and older audit-row digests. Opening
its retained clip detected current denial and concealed the title. Viewer sign-out,
fresh original-owner PKCE/GetUser restore and original retained-title visibility
passed. Both actor video hashes stayed unchanged; the viewer remains removed.
These are membership checks, separate from Auth-session revocation.

The PDF test now describes pinch execution; screenshot evidence supplies actual
zoom results and iPad zoom-in remains unverified. A detail-scroll test correction
passed maximum-text dark iPad play-control reachability in portrait. Both captures
remained portrait; a stricter rotation assertion failed at820×1180 despite the
orientation command. The app declares landscape support, but actual current rotation
is unverified. No speculative app fix or further unchanged retry. Both simulators'
original light/large settings were restored and read back. The iPhone synthetic
unsaved buffer remains intact. Physical testing is owner-deferred. Acceptance PARTIAL.

### Deliberate native design and local readiness — 2026-10-14

The game ledger direction is recorded in DESIGN.md/.impeccable/design.json,
with DESIGN_SYSTEM.md as the native token authority. Local/shared game identity,
dataset state and task rows precede details. Scoring groups and native guidance
disclosure reduce persistent preamble; selected-player photo review stays in the
toolbar. One scoring warning remains above modes, without changing validation,
missing/zero semantics, saveable discrepancies or server-confirmed permissions.
Play, clip, scouting and Hudl rows use concise native hierarchy; guide text has a
scaled tablet reading width. No invented school assets, metrics or UI dependency.

LocalDraftBackup.swift exports only validated saved games, box scores, possessions
and player totals, with stable IDs and missing values intact. It fails if any
store cannot load, excludes credentials/shared caches/media and never restores or
uploads. TeamStatsGuide.swift provides revisitable help and explicit unknown policy
markers. Four local atomic writers request complete file protection only on new
saves. Physical locked-device protection remains unverified; legacy files are not
silently migrated. PrivacyInfo.xcprivacy describes actual required API reasons;
owner privacy/support/retention/deletion policies and release review are still gates.

Actual isolated26.4 acceptance: phone individual/table scoring, two affected players,
immediate warning changes, shared edits, draft Save/relaunch and saved summary;
pad shared new-game software-keyboard Save, independent possession sides, explicit
completion warning/read-only reopening; phone drawing/movement/client-only discard
recovery and actual Reduce Motion; both saved-record presentations; pad guide and
real export-picker Cancel back to guide. Original saved synthetic comparison records
were not edited. Earlier unsaved phone test buffer was explicitly saved and verified.
Maximum-text phone reached15 fields and keyboard-visible Save, with receipt and
cold JSON readback preserving explicit0/missing values; final UI reopening and the
shortened footer recapture were interrupted, so no complete maximum-text pass.

A measured light Scoring heading defect (3.29:1) was repaired with explicit
Color.primary; current tablet crop measures18.82:1, phone dark heading is visibly
primary. Native date-contrast audit remains failed although its opaque crop measures
7.46:1; no complete audit exemption/pass. Rotation command did not establish geometry;
a read-only OS-control observer skipped absent a unique lock control. Photo Apply/
Cancel stopped after three distinct failed focus/scroll experiments; only the approved
unique synthetic image label was confirmed. Pad actual video advance/Pause/scrub
was observed, but repeated native auto-hide/snapshot failures prevent a full controls
pass. Detailed remaining checks are private. No app/container reset or guessed fix.

Independent Standards and Spec reviews:0 unresolved source findings. Fresh native
finish review confirms identity, task-first entry and guide measure repairs; whole-app
acceptance remains partial. Final existing-project simulator build passed; model
run: 168 executed, 7 skipped, 0 failed. Source fingerprints and private results distinguish
working source from earlier commits. Mac relocked; native tests continued.

Two personal staged entries, unrelated PBX working/index bytes,8 original JSONs
and temporary identities were preserved. Personal UI-state working bytes differed
at entry and again after the interrupted test; both versions and older snapshots
were retained, staged entry unchanged, cause unconfirmed. No guessed restoration.
No hosted activation, owner rebootstrap, original upload, spending, SMS or physical
testing. Actual26.0, real forms/Hudl rights/assets/roster and distribution stay separate.

Original simulator installation verified after source commit `1126d6a`: both original
apps were stopped before update, previous app bundles retained privately, and the
new binary installed in place without uninstall/reset or launch. Installed executable
hashes and TeamStatsSourceRevision identify `1126d6a` on both devices. Generated
provenance metadata was followed by local re-signing with preserved entitlements;
strict signature verification passed on both installed bundles. The OS relocated
the data-container paths; all Documents/Application Support content hashes,8 original
JSONs and temporary identities stayed unchanged. The unrelated local PBX configuration
was used unchanged. This proves installation/preservation, not new original-data UI
acceptance. Separate UI TEST results remain synthetic and provider-scoped.

### Proposed sports-ledger prototype — 2026-10-15

Owner requests a separate browser-viewable design prototype before approving any
further SwiftUI redesign. Supplied ESPN and Rutgers Prep screenshots were inspected
and privately retained. Proposed direction: prominent but honestly incomplete matchup
scoring, underlined section navigation, compact read-only basketball tables with
player expansion, and a distinct comfortable individual/table editor sharing one
in-memory draft. Native accessibility and existing collection/completion/permission
rules remain constraints; the default system-form appearance is not the target.
Existing DESIGN.md and DESIGN_SYSTEM.md remain authoritative until visual approval.

Matt Pocock prototype guidance and five-advisor/anonymous-peer Council completed.
The initial Local Codex run failed before generation; its worker was stopped only
after explicit owner authorization. Owner restart recovered the connection Test.
The connector transport remained closed, so the existing workspace's native controls
ran the confirmed brief. One generation and two sequential repairs finished successfully;
no in-flight run was duplicated. Strict additional spending stayed $0: existing-plan
Local Codex, no Cloud activation, API-key billing, dependencies or purchases.

The private browser prototype now connects Game details, read-only expandable box
scores and a spacious individual/roster editor sharing one raw draft. Actual browser
inspection covered phone and tablet widths, light/dark and 150% text. Demonstrated
repairs corrected dark text inheritance/placeholders, missing independent possession
status rows, crowded phone counters, unnecessary wide larger-text stacking and an
all-missing points subtotal that had incorrectly displayed zero. No points now shows
Not entered; an explicit zero remains zero. Private source, references, screenshots
and the proposed design specification remain excluded from the public repository.

Browser checks passed: connected navigation/explicit player editing; exact versus
partial scoring checks and one immediate banner; missing/zero/counter behavior;
invalid/overflow input and safe arithmetic; shared modes and saved/draft separation;
unsaved navigation/focus recovery; simulated Save without completion/review/publication;
loading/empty/error-Retry/pending recovery; native two-axis table scrolling and visible
keyboard-focused Save. Sampled text/background contrast pairs pass; no page overflow
was observed at inspected widths. Independent Standards and Spec reviews found the
same missing-score edge case; its correction was reproduced in-browser and both
rechecks report zero remaining findings. Browser console reported no warnings/errors.

This is a synthetic, memory-only design proposal, not measured efficiency improvement,
finished SwiftUI or release acceptance. Native Simulator/device, VoiceOver, Dynamic
Type and software-keyboard checks remain separate. No production UI/backend, saved
app records, credentials, permissions or protected Xcode working/index bytes changed.
Existing DESIGN.md and DESIGN_SYSTEM.md remain authoritative; owner visual approval
is required before a bounded native implementation. No app-wide redesign started.


## Approved native game-ledger slice —2026-10-15

Implementation is in place; rendered acceptance remains PARTIAL. The owner-approved
local Game → saved box score → explicit player editing flow uses the provisional
maroon matchup hierarchy, honest saved subtotals, expandable read-only player rows,
native counters and one calm Check scoring notice. This supersedes the older red
entry-warning requirement. Only horizontal indicators are hidden; native gestures
and vertical scrolling remain. Shared box entry reuses the notice/counter controls
without changing server authority or dataset commands. Unrelated screens are deferred.

Both final isolated26.4 builds install and launch as TeamStats UI TEST, with verified
signatures and minimum target26.0. Model tests executed8, skipped1, failed0. Actual
phone scoring/mode/save/relaunch and final-free-throw editing journeys passed before
the final narrow name-wrapping patch. Final iPad dark maximum-text portrait notice,
keyboard-visible Save and saved receipt passed after that patch. Private portrait
screenshots were inspected against the prototype. Standards and Spec reviews have
zero actionable source findings. See TESTING.md for precise evidence boundaries.

iPad far-right input remains unverified after bounded XCTest reachability failures.
Settled landscape is unverified: concurrent simulator trials were unreliable, phone
rotation timed out and captures were inconsistent. Mac lock prevented desktop
VoiceOver/Reduce Motion checks. Full maximum-text roster traversal and shared-entry
rendering remain separate checks. No simulator reset, app deletion, original upload,
backend activation or paid service occurred. Protected Xcode bytes/index entries and
original records remain unchanged; native acceptance, not another feature, is next.

## Native slice acceptance follow-up —2026-10-16

Follow-up to f294c61 only. Rendered evidence demonstrated a cramped maximum-text
iPad roster, oversized derived headings and fragmented phone Review photo text.
Native page sizing, scaled caption headings, moving accessibility-size swipe
guidance into Entry guidance, and an adaptive photo icon address those specific
gaps. The full player-specific action name and minimum44-point target remain.
Scoring, storage, identities and server authority are unchanged.

The repaired universal simulator source builds with minimum26.0; actual tests use
26.4. TESTING.md separates final-repair results, earlier passes and exact manual
checks. A prior full phone scoring/mode/save/relaunch journey passed before the
last adaptive photo-label repair. Independent Standards and Spec reviews have
zero open findings; a test receipt assertion gap was corrected.

Simulator rotation also failed in native Settings; Reduce Motion could not be
enabled through desktop or alternate XCTest controls. iOS VoiceOver needs an
authorized physical device, previously deferred. Shared rendering has partial
actual local-service evidence; repeated blocked interactions are parked. No
release readiness, hosted acceptance or actual26.0/physical-device pass is claimed.

All174 original JSON-file hashes, temporary identities and protected Xcode
working/index entries are preserved. Current personal UI-state bytes and retained
snapshots remain authoritative; no guessed restoration occurred. No original app
reset/uninstall, original upload, bootstrap repeat, dependency or paid action.

Final affected results: iPhone maximum-text keyboard Save/receipt and all5 lower
identity/action traversals passed; iPad all5 lower identity/action traversals passed
with the same repaired universal binary. Final screenshots inspected. iPad floating
number-pad Save produced no receipt; its maximum-text case stopped on notice AX
hittability before Save. Final far-right numeric/derived access, shared-mode Save,
settled rotation, complete max-text notice traversal, Reduce Motion and iOS
VoiceOver remain manual. No further unchanged UI retries. Appearance/keyboard
behavior restored. See TESTING.md for exact actions and evidence boundaries.

## Two failed native checks —2026-10-16

The c1ada8d follow-up resolves the iPad Save failure as system-keypad popup
dismissal, not persistence failure; explicit Save retains input and cold-reopens
without duplicate keys. Static notice hit testing was an invalid readability
criterion. Focused phone evidence also exposed a35-point header after the long
saved receipt wrapped: “Saved locally” now preserves room while retaining the full
accessibility receipt. Scoring, storage, identities and server authority are unchanged.

Final build and five focused iPhone/iPad26.4 journeys passed; complete enlarged
text lines, keyboard Save, relaunch values and final numeric/derived columns were
inspected. TESTING.md holds exact results, source/artifact identity and remaining
limits. Original records and protected working/staged entries are preserved;
pre-session personal UI-state drift is retained privately. Strict$0 remains.

Accessibility Inspector supports Simulator reading-order/speech inspection; actual
VoiceOver acceptance is separate. Installed26.4 lacks the newer Simulator controls;
a capable toolchain or separately authorized device is the remaining prerequisite.
Rotation, shared-entry and Reduce Motion checks were not repeated. Physical and
actual26.0 testing stay deferred. No release-readiness claim or next feature.

## Remaining native acceptance —2026-10-16, baseline6713efe

Application source/design remains unchanged. iPad shared entry passed against real
isolated local services: individual/table4/7 edits, calm notice, actual draft Save
and unique-record readback; no completion/publication. Phone Reduce Motion On-state
functional navigation/counters/scrolling/Save/viewer passed and restored Off.
Both original settings are restored, including cleanup after an aborted iPad test.
Test fixes wait for successful game loading and move setting restoration to teardown.

After the owner unlocked the Mac, supported desktop AX/keyboard controls closed the
phone shared journey: immediate notice updates, shared unsaved mode switching,
server-confirmed Save and reopening passed. Direct readback confirms one draft
record at revision3, points4/threesMade7, no publication. iPad On-state counters in
both modes, Saves and reopened details also passed; complete horizontal traversal
remains unverified. Both original motion settings were restored Off and read back.

Acceptance remains PARTIAL even within Simulator scope. Settings itself still
rendered sideways inside the rotated iPad bezel; native system geometry checks on
both devices failed. Successful absolute-path recordings supersede the earlier
relative-path capture errors. Sampled transitions were inspected, but timing and a
clean On/Off comparison remain unaccepted. Mac lock recurred; unchanged failing
probes stopped. Installed26.4 lacks exposed VoiceOver controls; Inspector evidence
is separate. TESTING.md records exact prerequisites, final-build evidence and
installed TeamStats UI TEST1.0(1), app source6713efe (acceptance adapters4790aaa).

All174 original JSON files, temporary identities, protected Xcode bytes/index and
original server permissions/history remain preserved. Pre-session personal UI-state
drift was retained without restoration. Strict$0; provider activation, physical
work and actual26.0 testing remain separate/deferred. No next feature started.

## Foundational reliability preparation —2026-10-16

Continuation from c55063b leaves UI acceptance PARTIAL: system-first desktop
inspection hit stale Simulator menu elements and unavailable screenshots. No
speculative UI repair or repeat of accepted journeys. Actual landscape, complete
iPad On-state pan/temporal observation and actual VoiceOver remain open.

Council adopted actual-model offline recovery into new destinations, separate
database/object/Auth boundaries and minimal public-only no-deploy CI. Native
restore8 and object/guard5 tests passed;13 migrations and an actual synthetic
database archive restored30 fixture tables/security properties without reseeding.
Post-restore pgTAP343 checks passed. No existing database/local records exported,
no existing owner bootstrap rerun and no provider/worker activation. Auth stand-ins and
filesystem bytes are not hosted recovery proof. RECOVERY.md inventories assets,
secret references, owner policy TODOs and release rollback/forward-fix constraints.

CI configuration is pinned/read-only, uses verified-free public standard runners,
and includes portable worker/relay tests and fresh migration/restore verification.
Actual remote run38990992635 on reviewed commit7d1090e passed export20,
gateway25(1skip), recovery5, relay8 and13-migration synthetic backup/restore with
permissions and separate object bytes. Both independent reviews found0 actionable
findings; push and remote HEAD were verified. This is CI execution evidence, not
hosted disaster recovery or UI acceptance.
Native CI remains deferred. No production/release or broader networking/performance/
monitoring work is included. Original identities/records and protected Xcode working/
staged entries remain preserved; the UI test artifact is unchanged from6713efe.

## Bounded network/session/abuse preparation —2026-10-16

Fromb5a0d6c, NETWORK.md inventories operations and gaps. One official AuthClient
uses bounded Auth fetch and current-token closures. Auth POSTs and database/file
operations do not automatically replay; only Auth identity GET has capped jitter/
Retry-After backoff. Known token-provider denial clears context/offline authority;
old generations cannot supply the next account's token. Original local data stays
separate; draft/uncertain-write recovery remains explicit and server-authorized.

A private RLS counter/admission command coordinates file attempts using actual
server identity/time and a separately committed RPC. SQL30of40 concurrency, actor
isolation and persistence passed only in new synthetic DBs. It is not Auth/direct
RPC/invalid-token/relay-ingress protection. Migration14 is not activated in existing
or hosted projects. Existing pipeline is extended, not rebuilt; exact evidence is
in TESTING.md. No provider, Google/SMS, production or automatic scheduler activation.

Actual isolated Auth revealed a reuse grace: rejected old refresh followed by an
immediate child refresh200; after another11s, child rejection passed. Immediate
family lockout remains unestablished; hosted refresh/rates/key rotation unverified.
Existing UI/recovery-owner-policy/release gates remain open. No performance or
broader monitoring work. Protected working/index and original records preserved.

Reviewed source7bc8811 pushed with verified noreply identity/remote HEAD. Actual
CI run38994907823 passed export21/gateway28(1skip)/TLS1/recovery5/relay10 plus
14migration restoration and concurrent admission. Independent Standards/Spec0
findings. Final local native117 passed; actual local Auth grace/strict-immediate
results remain distinct. No original record/protected-entry changes.

## Bounded local performance pass —2026-10-16

From1f3b7f3, private synthetic season measurements established two scoped repairs:
game-filter correction requests through their source version (same RLS/validated
snapshot/pagination), and run private-file byte iteration on the concurrent
executor instead of inheriting UI execution. No cache/index/migration/dependency.
PERFORMANCE.md records measured bytes, actual SQL/API plans, before/after samples,
local storage/entry/OCR/media evidence and large Simulator timing variability.
Native34 affected regressions and private diagnostic suites passed; isolated
five-launch check passed but2.573–18.019s/64.3%deviation is not a stable startup
baseline. Original records/temporary identities and protected working/index state
remain unchanged. UI6713efe not replaced. No provider/production activation or
upload; strict$0. Prior Auth reuse observations, source-only migration14, recovery
policy, hosted/device/UI/VoiceOver gates remain open. Monitoring/export scheduling
are separate work. Actual reviewed push/CI receipt follows in TESTING.md.

Reviewed performance source12a5bc6 was pushed and remote HEAD verified; actual CI38997258805 passed. Native34/private benchmarks remain separate. Standards0/Spec0; three protected working/index entries and174original JSON files are preserved. Installed canonical PerformanceAcceptance1.0(1) uses source12a5bc6; original UI6713efe is unchanged.

## Bounded diagnostics preparation —2026-10-16

Native content-free structured OS logging plus bounded volatile evidence now covers
Auth/session, shared load/save and private-file outcomes. Worker processing/export
outcomes and passive loopback health/CLI status use fixed labels. Slow/failing sinks
cannot block core saves; no diagnostic files, support interface/export, transmission,
provider activation or scheduler. OPERATIONS.md documents bounds, inspection and
incident steps with reporting/response ownerTODOs. Actual emitted output inspected.
Native83integrated then17final affected tests and Python6 passed; final gateway
local rerun encountered2macOS process-cleanup permission errors (earlier28passed,
1skip). TESTING.md separates exact receipts and remote CI. Independent final
Standards0/Spec0; protected3working/index+174originalJSON unchanged. Existing Auth
reuse, UI/VoiceOver/device26.0, hosted recovery and disabled-service gates remain.
No crash collection, alerts, hosted monitoring or release readiness is claimed.

Reviewed diagnostics source266ac77 pushed/remote verified. Actual CI38999837943
passed, including Linux gateway28(1skip), diagnostics6 and existing14-migration
restore/concurrent checks. Local macOS cleanup-permission limitations remain
recorded separately in TESTING.md; native83+final17 passed. Installed isolated
DiagnosticsAcceptance1.0(1) matches266ac77. Final Standards0/Spec0; protected3working/
index+174originalJSON unchanged. No provider activation or new scope begun.

## Disabled export scheduling preparation —2026-10-17

Source-only migration15 adds durable eligibility, five-attempt/seven-day retry
cycles, bounded exponential jitter, Retry-After/provider cooldown, one-job claims
and stale-token fencing. Historical reservation counts stay intact; pre-existing
failed jobs require explicit legacy review. Service-only recovery preserves the
immutable destination/history. The disabled scheduled-once entry installs no job.
Google budget/credential preflight precedes claims; no real provider request or
existing database/migration activation occurred. NETWORK.md and exports.md define
elapsed/DNS and external-write limitations; there is no universal exactly-once claim.

Local standard-library suites: export21+scheduler7 passed; diagnostics6 passed.
Actual new Postgres17 database/restore across15migrations and a separate synthetic
old-schema upgrade passed. Queue checks include fresh-process due timing,1of8
concurrent claims, expiry/backoff, cycle boundary, exhausted/manual recovery,
provider cooldown across jobs, starvation prevention and legacy command denial.
Actual worker/SQL plus loopback fake Google confirmed timeout-after-applied write
and lost backend acknowledgment recovery with one batch. These are not real
Google or actual Supabase Auth integration results. Red/green evidence retained
privately for deadline, clock skew, extra throttle claims, cross-job cooldown and
legacy-failure backfill. Independent final Standards0/Spec0 findings.

[READINESS.md](READINESS.md) is the consolidated remaining-work list. Scheduler
activation and real Google delivery remain disabled. Migration14/15 were not
applied to existing application/hosted databases; bootstrap untouched. Auth's
immediate reuse-lockout failure and extra-grace rejection pass remain distinct.
UI landscape/iPad Reduce Motion/VoiceOver, physical/actual26.0, hosted recovery,
provider/budget and owner policy/content/release gates remain open. Native source
unchanged; no native build or Simulator probe repeated. Final preservation and
actual remote CI receipts are recorded after the scoped push.

First remote sourcebacb567 CI39004159248 failed on Python buffered-stderr daemon
shutdown after worker21/scheduler7 passed. Deterministic isolated reproduction
confirmed the abort; direct descriptor output fixes it without changing diagnostic
bounds/privacy. Final local diagnostics7/worker28 pass; repaired CI pending.
TESTING.md retains the failed receipt. No activation or unrelated scope added.

Reviewed export preparationbacb567 + shutdown repair6b2d778 pushed/remote verified.
Actual repaired CI39004381040 passed worker/scheduler/diagnostics,15-migration
restore and new actual synthetic upgrade/concurrent queue/worker checks. Failed
first receipt remains in TESTING.md. Final Standards0/Spec0;3protected working/index
entries+174originalJSON unchanged. READINESS.md consolidates remaining gates.
Scheduler activation/real Google delivery and existing-database migrations14/15
stay disabled; no next scope or native/device acceptance begun.

## Autonomous completion2026-10-17

Dependency readinessaf59607 and defensive compatibilityd4064d8 are pushed; actual
CI39006407251 passed on d4064d8. Distribution notice text is retained; affected
cached native media runtimes stay isolated and unactivated. Parent-pointer and
JWT-denial fixtures passed; source/model evidence is separate from hosted tests.
Account-deletion request-only intake is prepared with a source-only migration16,
explicit confirmation and immutable self receipt. No account deletion, processing
promise, hosted activation or migration of existing records. See TESTING.md for
197 native checks and actual isolated SQL recovery/concurrency/revocation evidence.
READINESS.md remains the consolidated external-policy/device/provider release list.

Export-only execution preparation: migration17 restricts the new worker role to4
RPCs and requires bounded claims; explicit API-key/bearer configuration never falls
back. Confirmed backend denial stops commands; renewed-authority readback preserves
uncertain writes. Fresh17-migration synthetic restore/ACL/concurrency/recovery and
existing queue/account/file checks passed. Review-exposed column-grant and recovery
cluster-isolation gaps were repaired. A reproduced DST expiry gap uses168elapsed
hours in the still-unactivated migration15. Actual request-intake CI39008209659
passed. No migrations14–17, hosted role/issuer, provider, scheduler or delivery
activation. READINESS.md distinguishes local preparation from external acceptance.

Reviewed worker source4954d79 pushed/remote verified; actual CI39008933352 passed.
Actual local PostgREST16.4 synthetic signed-role mapping also passed4 execution
commands/10denials and one loopback provider batch. Hosted issuer/renewal and real
Google remain unverified/disabled. Native test host source d253216 was fingerprinted
against35 committed Swift files; private rendered request harness remains separate.
Final reviews Standards0/Spec0; original174 JSON and3protected working/index
entries preserved. READINESS.md is the remaining owner/provider/device/release list.

## Manual-pilot reconciliation2026-10-17

Ticket01: native guide reflects shared-manual pilot scope, selected contact and
separate save/completion/review/publication. The obsolete contact placeholder and
blanket live-game statement were corrected; original record formats are unchanged.
README/READINESS distinguish10GB encrypted-backup allocation from plaintext local
export and retain privacy/retention/provider/device/distribution gates. Isolated
ShotAcceptance simulator build passed; new guide rendered interaction is not yet
verified. Standards0; Spec's feature-target wording finding corrected. No provider,
migration or backup upload activation. Shot models are the next eligible ticket.

### Shot-capture local foundation —2026-10-17

New ShotCapture/ShotCaptureRecorder isolate a versioned append-only correction
journal from existing game/box/possession/paint stores. Stable event/change IDs,
sparse pending FT outcomes, explicit2/3, reversible full-court coordinates with
per-event attacking basket and checked totals are local draft facts only. Atomic
saves retain failed pending input and retry the same revision; stale competing
writes cannot replace history. Context loss conceals late results. ADR0008 records
the reviewed local/shared boundaries. Current file limits (10MiB,20,000 changes,
1,000 players, signed32-bit attempt count) are technical limits, not basketball
frequency rules; exceeding them fails explicitly without truncation. No new
migration/provider activation or official-stat overwrite is authorized.

Local game details expose optional Shot recorder, using the same temporary IDs in
an explicitly labeled roster snapshot. Native UI adapts court/results horizontally
or vertically, keeps FT separate and preserves pending answers. Failed writes offer
same-change Retry or preservation of a separate recovery copy before reopening;
explicit export of that copy is user-directed and contains capture data. This historical slice excluded shot journals; continuation backup format2 now
includes saved local journals. Source/actual native checks do not grant
shared authority or establish full-game coverage.

Shared shot source now prepares separate protected journals for already registered
actual-roster sessions. Current server designation and distinct capabilities govern
all submission/receipt/review/publication. Explicit recovery retains branches; no
automatic merge or retry. Prepared offline continuation is narrow, scoped and
concealed on known loss/expiry; unknown revocation requires reconnection. No local
statistics or temporary players are uploaded. Migration18 is tested only in new
synthetic databases, not activated on existing/hosted services. TESTING distinguishes
signed local stand-ins, native seam tests and remaining rendered/hosted gates.

### Shot charts and integration2026-10-17

All five authorized shot-recorder source slices now exist. ShotAnalysis/ShotChartsView
compare captured team/player observations to independent saved/accepted sources;
FT stays separate and pending/missing values remain honest. Migration19 adds a
separate, optional-per-team official-score reference under stats.review, using
immutable receipts and current authority. Captures do not rewrite official stats;
matching scores never establish attempt coverage. The later owner coverage decision
and prepared migration20 are described in the latest scope above.
Actual isolated signed SQL/native evidence, rendered iPad shared draft/score actions
and final chart tests are distinguished in TESTING.md. Existing/hosted migrations
14–19 remain inactive. READINESS.md is the finite remaining external/device/release
list; source completion does not establish hosted or release readiness.

Analytics planning2026-10-17: PRD’s proposed roadmap starts with coach-confirmed individual shooting-practice priorities, not a model promise. Preserved raw/versioned sources, grouped later-game evaluation, uncertainty and evidence-based withholding are required; no new collection or predictive UI is approved. This planning unit does not block the continuation queue.

2026-10-17 continuation: explicit local backup format2 includes saved local shot
journals; old format1 remains restorable/re-exportable. Isolated recovery only;
no shared authority/credentials, automatic import/upload or cloud destination.
26affected native tests passed; RECOVERY.md/TESTING.md contain exact boundaries.

### Minimum shared-manual pilot plan2026-10-17

READINESS.md identifies no pending migration for core manual statistics conditional
on a fresh read-only13-baseline compatibility check. A newly created13-only database
verified20required RPC signatures/client grants, public RLS, private-table denial and
private migration history; this is catalog evidence, not hosted lifecycle acceptance.
The plan names all four independently versioned datasets and separates optional
14–20 lanes. Preserve verified owner authority/history and never rerun bootstrap.
No hosted changes, real-record export, provider, delivery or scheduler activation.

Continuation native acceptance: installed normal TeamStats UI TEST1.0(1) on
iPhone17/iPad A16 matches sourcec2db392 and42Swift files, runtime26.4. Actual iPad
Reduce Motion header traversal/save and saved-detail/editor transitions have scoped
evidence; full methods retain keyboard-helper failures. Landscape visual consistency
and actual VoiceOver remain open; TESTING separates passed observations, skipped
system checks and interrupted automation. No new UI repair was justified.

### Read-only hosted core compatibility —2026-10-17

The1a08444 continuation verified the existing nonproduction owner/team binding and
13-migration core contracts without writes or activation.20RPC contracts/44function
bodies/security,13core RLS/policies and actual Data API private-schema exclusion
match; current client metadata/private configuration is compatible. History1–9
stores no SQL, so full original hosted source provenance remains unavailable;
10–12 reviewed wrapper-removed receipts and13full-source checksums match. No core
migration is indicated before separately authorized signed synthetic acceptance.
Current device session/workflow/release acceptance is not claimed. READINESS.md
contains the consolidated pilot-role, backup/recovery and privacy/deletion decisions.

### Actual hosted manual-statistics acceptance —2026-10-17

Existing synthetic owner/reviewer/member/outsider sessions and current authority
supported a complete signed server journey on baseline13: four independent datasets,
stable drafts, honest missing/zero values, validation, distinct owner acceptance,
accepted-only views, denied actions and preserved correction lineage. One new labeled
game/one existing synthetic roster identity/five final versions; no grants, accounts,
roster edits, migrations or bootstrap. Five export jobs remain queued, not delivered.
Focused actual hosted native SDK/model readback passed1test/0failures in the
isolated ShotAcceptance1.0(1) iPhone17/26.4 build, sourcec2db392/42Swift files.
In-memory real Auth sessions verified four role categories, accepted snapshots,
correction/missingness and reload; this does not verify rendered UI or real-owner
device session. No app source changed.
The intended real owner-device session and actual hosted rendered Save/review remain
unverified because native input failed; server success is not full native pilot or
release acceptance. READINESS.md holds scope/next checks and consolidated decisions.


### Native hosted follow-up —2026-10-18

Owner confirmed physical-app session/UUID match and server owner access. Actual
synthetic iPhone entry and iPad reopening/review/publication/accepted viewing passed
across resumed native UI phases. Repaire2c5691 fixes completed correction selection;
31native regression tests, independent Standards/Spec reviews and CI passed.
Final24 signed readback checks confirm4datasets/9retained published versions;
original5jobs/history unchanged,4new jobs queued, all9undelivered/attempts0.
No accounts created or grants/migrations/providers changed; approved refreshes stayed private.
Isolated build uses41source-matching files plus memory-only Auth storage adapter;
normal Keychain/device acceptance is separate. iPad Save-control variant remains
manual-only; READINESS.md/TESTING.md give exact boundaries and next check.
Original174JSON files/all protected staged entries unchanged. Personal UI-state
working bytes changed unexpectedly; snapshots retained, no guessed restoration.
