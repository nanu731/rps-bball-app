# TeamStats — current direction and working agreement

Updated: 2026-11-25. Status: team roles and expanded web scope confirmed; implementation and acceptance remain partial.

## Authority and reading order

This is the entry point for the new practice-and-game web direction. Read this
file, AGENTS.md and PRODUCT.md before planning or implementation. For UI tasks,
read DESIGN_SYSTEM.md and the applicable portions of DESIGN.md.

Current owner answers override this file. Confirmed requirements and proposed
technical choices are distinguished below. [PRD.md](docs/archive/native/PRD.md), [PROJECT_CONTEXT.md](docs/archive/native/PROJECT_CONTEXT.md), [WORKFLOW.md](docs/archive/native/WORKFLOW.md)
and [READINESS.md](docs/archive/native/READINESS.md) retain the previous native product's requirements/evidence;
they are historical reference, not a queue to finish before web work. Existing
code, backend contracts and tests describe actual implementation, not proof that
a proposed web feature already works. Adopted ADRs still explain the existing
system; identify conflicts before changing its contracts.

## Purpose and audience

Help one high-school basketball team plan practices, record useful practice/game
observations, review results and use them in coaching decisions. Approximately
25 regular users were previously anticipated, including about 10 players and
15 staff; simultaneous recorders and pilot participants remain unconfirmed.
The operating budget remains strictly $0.

## Pilot check-in, November 29, 2026

The owner confirms that three testers could onboard independently, school email worked, their roles were correct, and Forgot password worked on the pilot.

## Confirmed new direction

- Open the signed-in hub on Announcements. Keep Games, Practices, Stats and Roster immediately below it in the side menu, then Settings, with My profile at the bottom. Keep existing game, chart and practice links usable.

- Develop the blueprint for a web app with Add Practice beside Add Game.
- Practices need plans available as PDFs before practice and manager collection
  during practice. Keep an ordered record of what actually happened. Staff build the plan
  with one **Activity name** field and **Add activity** button. A tracked activity links to its results. The coach
  usually prepares the plan before practice. A coach, manager or owner can upload
  it. During practice, staff can append an impromptu activity by name in one
  short action, including when the original plan is a PDF.
- Coaches and managers choose **12 minute shooting** or **25 minute shooting**
  in the same activity field on a dated practice plan. Each selection has its own
  results for that practice, even when the same drill runs twice. Existing Spot
  shooting records belong to the four-rotation, 12 minute protocol.
  A manager opens the planned drill, chooses their hoop and the players shooting
  there, and records each player's makes and misses. Left and right always mean
  the shooter's perspective facing the hoop. The group stays at that hoop for
  all rotations, usually with three players. One player shoots for 60
  seconds while teammates rebound. In paired rotations the shooter alternates
  spots after each attempt, including misses. The coach calls switches for the
  whole gym using the gym clock. Each hoop manager taps Next shooter on the call.
  Each shooter starts at the elbow in rotations 1 and 3. In rotation 2 either
  elbow may start; suggest right and let the manager switch before recording.
  Show the current spot and alternate on each make or miss. A group finishing
  early waits. Managers advance to the next rotation on the coach’s call after
  all hoops finish. There is no in-app drill timer.
  One manager per hoop records concurrently into the same shared practice and
  drill run. Combine all hoop records in team results under the existing
  viewing/review permissions.
  A second run in one practice must keep separate results. Other charted drill
  protocols await coach input; managers never have to name nine spots to begin.
  Staff need to correct totals and move a wrongly credited attempt to the right
  player, with corresponding chart and total updates. For an additional attempt
  whose location is unknown, credit the player's total and assign it to their
  least-attempted spot. Retain the estimated origin so the coach can distinguish
  inferred location from observed location. Proposed default: count attempts
  within this run, use eligible spots for the known rotation if available, and
  break ties deterministically. Do not recalculate old assignments on read.

  | Rotation | 12 minute shooting | 25 minute shooting |
  | --- | --- | --- |
  | 1 | Right elbow → right short corner | Right elbow → right short corner |
  | 2 | Elbow to elbow | Elbow to elbow |
  | 3 | Left elbow → left short corner | Left elbow → left short corner |
  | 4 | Top of the key three | Right corner three → right elbow three |
  | 5 | | Right elbow three → top of the key three |
  | 6 | | Top of the key three → left elbow three |
  | 7 | | Left elbow three → left corner three |

  The longer drill’s perimeter sequence is shown starting on the right,
  facing the hoop. The elbow threes are on the perimeter, distinct from the
  two-point elbows. In paired rotations the arrow indicates alternation.
  Arrange controls left to right by physical court position independently of
  which spot starts. Keep end-of-drill totals and
  offer a separate shot chart for each player. O means make, X means miss.
  Group marks inside labeled shooting zones; space them to count individual
  attempts without implying that exact release coordinates were collected.

- Coaches change collection priorities through the season. Deflections, charges,
  missed box outs and event times are examples from the coach's notes.
- Preserve coach-supplied names such as Blackjack, Drag deep, one-man-down,
  solo/tandem, three-against-four and four-against-five. Do not invent their
  instructions, scoring rules or conclusions about their effectiveness.
- Court entry should offer a player header, a location tap, then Make/Miss.
  Other managers can collect other game observations. Recording workload is a
  test criterion, not grounds to reject this interface.
- Preserve the approved ESPN-inspired sports ledger and Rutgers Prep maroon
  direction, calm scoring guidance and horizontally swipeable statistics with
  hidden horizontal indicators. Preserve accessible alternatives to gestures.
- Use Impeccable, apple-design and UI/UX Pro Max as described below.

## Local preparation checkpoint - 2026-11-17

Roles/password access, independently shared plans, explicit season results and
verified owner-reviewed admission have scoped local source/test evidence in
web/README.md. The disabled notification worker also has actual isolated Edge/TLS
SMTP and rendered recovery/review evidence. Source migrations22-26 are prepared;
none were activated hosted. Public preview deployment, actual external email,
PDF-service licensing/capacity and real-device acceptance remain separate gates.
Requested signup roles and email notifications never establish team authority.
This checkpoint does not mark the finished team experience or release accepted.

## Owner-confirmed decisions — 2026-11-11

| ID | Decision |
|---|---|
| Q1 | Responsive React/TypeScript web app for phone, iPad and desktop, using the existing Supabase backend. Preserve the Swift app as legacy work, not a parallel active product. |
| Q2 | First web pilot includes practice plans/PDFs, practice shooting (the two fixed templates above), game shot recording and selected game events, plus player box scores. Additional game metrics depend on the coach’s selection. |
| Q3 | Our-team game shots require player selection; opponent shots are team-only. Start shot charts in Quarter 1 and let the recorder advance the quarter. Practice shooting remains player-attributed. |
| Q4 | Support simple reusable coach-selected templates using counts, makes/attempts, timed events and notes. Preserve the definition used for earlier sessions. |

## Owner-confirmed team experience — 2026-11-17

These requirements supersede earlier proposals for the finished web experience;
they are requirements, not claims that the current app implements them.

- Members open the website on an iPad or computer, create an email/password
  account, verify their email before first access, and can remain signed in.
  Include password recovery and sign-out. Email verification does not approve
  team membership or grant a staff role; preserve owner-controlled admission.
- Signup collects first name, last name and a requested role: Player, Manager or
  Coach. Verify email before submitting a team-access request. Requested roles
  are untrusted requests, never authority; the owner confirms or changes the role
  when approving access. Existing owner identities and approved memberships must
  not be reset by this onboarding flow.
- Owner-confirmed signup destination: the existing Rutgers Prep team in the
  current nonproduction project. Resolve its identity through trusted owner/team
  readback and configure it privately; do not create a replacement team or infer
  ownership from its name. This destination choice does not itself authorize
  hosted migration, deployment or notification activation.
- Verified users awaiting approval see a clearly labeled welcome/preview page
  explaining the available features and their requested role. It contains no
  real team data and cannot fetch protected records or perform staff actions.
  Show request status and a way to check again without resubmitting duplicates.
- Send new verified access-request notifications to the owner's privately
  configured email destination. Include the applicant's name, verified email and
  requested role, with a link to authenticated owner review. Approval and role
  assignment require current server-confirmed owner authority, not possession
  of an email link. Keep notification credentials and the recipient out of public
  configuration. Notification retries must not create duplicate requests or
  grant access; failures remain visible in the owner's pending-request list.
- Players can view their own and other team players' statistics and shot charts,
  team statistics and shot charts, practice plans and practice statistics.
  Include both individual-game views and season totals. Players see the team version as soon as a coach or manager saves. Unsaved device edits stay private.
- Coaches have those viewing rights, practice-plan uploads and the statistics
  recording and correction tools.
- Managers and coaches have the SAME practice-plan and statistics permissions:
  both may upload PDFs, create/edit plans in the builder, record/correct stats
  and share those entries with a single Save. This supersedes the earlier manager upload
  restriction. The owner is also a manager and retains full administration and
  access. Roles must not be mutually exclusive.
- Every approved team member can view the Roster. Only coaches and the owner
  can add or edit entries. First name, last name and jersey number are required
  when saving a player. A profile photo is optional and team-only. Keep existing
  roster identities and recorded stat history. Signup never creates a roster entry.
  During Player approval the owner may link an existing player, or leave the account
  unlinked and link it later. Stats defaults to My stats for players and Team stats for coaches, managers and the owner.
  Personal results use the owner-confirmed roster link, default to the latest configured season
  (all games when there is no season), and remain available within Games.
- Practice plans support BOTH PDF upload and the editable plan builder. Make
  shared upcoming plans readable before practice, independently of publication
  of collected practice results. Do not promise PDF-to-editable-plan conversion.
- A coach or manager’s Save makes the practice plan, practice results or game stats available to approved team members. Staff can edit and save again without requesting a correction. Preserve the author and version history, including earlier reviews. Team admission still requires owner approval.

### Implementation sequence and acceptance

1. Define role presets using separately enforced permissions. Coaches and managers
   receive the same plan-upload, builder and statistics rights; players receive
   viewing rights only. Preserve recorder assignments
   and safe handoff independently of a user's role. Test both allowed actions
   and direct denied requests, not just navigation visibility.
2. Complete email/password signup, confirmation, sign-in, recovery and session
   persistence. Verify actual email delivery, unverified/unapproved denial,
   sign-out and account switching on the deployed origin. Preserve the existing
   owner identity; never assign ownership by an email-string comparison.
   Test name/role collection, verified-email request creation, data-free pending
   preview, owner notification/retry and authenticated role approval; prove a
   self-selected staff role cannot bypass approval or expose team records.
3. Deliver coach/manager-authorized private PDF uploads and the plan builder, with
   plan sharing independent of practice-result approval. Test coach/manager upload
   success, player upload denial, team-only reads, interrupted uploads and retained
   plan versions. Verify the
   $0 storage/transfer envelope before activating hosted file delivery.
4. Deliver clear player/team/game/practice navigation and both game-level and
   season-level views. Aggregate each accepted game/dataset once, preserve missing
   data and coverage labels, and never add official box-score points to the same
   points observed in shot-chart capture. Derive percentages from total makes
   and attempts, not averages of percentages. Season boundaries must be explicit.
5. Verify direct staff saves, version checks, later corrections and player read-only access with separate signed accounts.
6. Rehearse the complete coach-plan/player-view/manager-save/results
   journey across separate accounts and devices, including refresh, reconnect,
   access revocation and recovery. Then prepare a reviewed deployment and small
   team pilot; existing source tests alone are not release acceptance.

Still resolve before dependent work: explicit season boundaries,
the existing
coach drill definitions. Privacy, backup and real-user rollout decisions
remain separate gates. No hosted migration, grant, provider activation or release
is authorized solely by recording these requirements.

Playbook, practice-video delivery, scouting, Sheets delivery, OCR and voice are
not prerequisites for this first web pilot. Their prior requirements/history are
retained for later scope review; they are not silently deleted or claimed ported.

Before detailed capture implementation obtain:

- TODO_EVENT_DEFINITIONS: e.g. when a missed box out or successful stunt counts,
  whether attribution is player/team and whether opportunities are observed.
- TODO_PILOT_DEVICES_AND_CRITERIA: actual browsers/devices, manager rehearsal and
  acceptable entry effort/error rates; do not invent numerical success thresholds.

## Proposed product flow

Create practice/game → choose plan and collection focus → assign recorder(s) →
record → inspect missing values and corrections → save →
team results. Existing server authorization must be checked for compatibility.

Practice: ordered drill plan → printable page/PDF → player/spot makes and
attempts → saved session results. Use the same session identity
between plan and results. Open each shooting drill from its own plan row.
  Approved team members can open each published drill in the dated practice’s results.

Game: choose tracking modules → selected player/team → provisional court marker
→ geometry-selected 2/3-point value (manually adjustable) and Make/Miss → recorded
event with Undo. New location selections use the drawn arc and corner lines;
on-line taps select two points. Existing recorded values are not recalculated. Keep free
throws off the court as per-attempt or agreed makes/attempts entry. A location
tap alone must not persist an attempt. Retain a visible selection and recent
records so a wrong player, value or location can be corrected.

Our-team game shots are player-attributed; opponent shots are team-only. Practice
player results are required. Preserve historical player attribution. Every game uses a player box score. Record two-point, three-point and free-throw makes and attempts, offensive and defensive rebounds, assists, steals, blocks, turnovers, fouls and charges drawn. Derive shooting percentages and scoring from these inputs. Historical paint touches and possessions stay readable. Future game-specific metrics await coach input. Courtside staff must be able to record consecutive events without leaving the recorder. For court-recorded games, the effective shot history supplies player shooting totals and points. Undo and corrections use the same shot identity. Non-shooting stats remain independently editable. For historical games, retain the existing official-box-first rule and treat a blank saved player line as DNP. New games snapshot the day’s available players. Staff choose one recording assignment. The owner can assign or replace either recorder. Box score stats and Shot chart record shooting independently. Each recorder confirms End game for their saved work. One completed source gives the coach a partial report. When both finish, compare points and two-point, three-point and free-throw makes and attempts by player. The chart supplies final shooting and points. The box score supplies the other stats. Keep both originals for explaining discrepancies. Mark a scoreless appearance as played when confirmed. Exclude DNPs from per-game denominators.

Linked players open Games or Practices inside My stats. Practice shooting initially combines their recorded 12 minute and 25 minute drills, with drill and practice-date filters.

New games begin with all roster players selected as available. Staff can deselect anyone before creation.
Shot charts start in Quarter 1. The assigned recorder can advance through Quarter 4 and into overtime.
Each attempt keeps its quarter through correction and Undo. New attempts have no game-clock reading.
Historical readings remain available. A quarter change persists even before the next shot.
Game recording has two assignments: box score stats and shot chart. New practices use named activities and the two shooting formats. Previously recorded custom observations remain readable. Staff end the practice to open a dated report of performed activities. An outstanding hoop keeps the report partial until its recording iPad saves and confirms.
Game charts can use previously saved event rules, with no rule setup or clock assignment in the recorder.

## Data and analysis rules to retain

- Store makes and attempts, derive percentages; zero attempts is unavailable.
  Team percentage uses total makes / total attempts, not average percentages.
- Preserve missing/untracked versus observed zero; no universal blank-to-zero
  conversion. Existing possession completion rules are dataset-specific.
- Distinguish recorded shots from complete coverage. Matching score alone does
  not establish attempt coverage. Prior manager-confirmation plus authorized
  review is the existing contract; validate its fit for the new product.
- Keep practice and game results distinguishable. Version collection definitions
  so later changes do not reinterpret earlier observations.
- Store stable identities and source/proposal provenance. Corrections and review
  must preserve accepted history and enforce current server authority.
- Shooting-drill results alone cannot establish which plays should run through which
  players. Such analysis needs coach-defined play opportunities, roles, outcomes
  and context; descriptive comparisons are not causal recommendations.

## Confirmed platform and proposed implementation details

React + TypeScript and existing Supabase are confirmed. Vite is the proposed
build tool; use a responsive touch-friendly browser UI and a small PWA shell
if installability is needed; existing Supabase Auth/Postgres/RPC/RLS contracts
where compatible; SVG court; browser print-to-PDF; CSV export initially.
Cloudflare Pages Free is a frontend-host candidate, not proof all services are free.

Offline capture needs an explicit bounded design: local journal, clear pending /
server-confirmed states, duplicate prevention, connection recovery and authority
checks at submission. Browser storage is not an independent backup. Do not add
full offline synchronization. Verify quarter recovery after refresh and connection loss.

OCR and voice are optional proposal generators, not dependencies for manual entry.
Photo → template/cell recognition → field mapping → validation → human review →
draft → authorized publication. An LLM is optional; never invent missing values.
Google Drive is optional intake, not the authoritative database. Tesseract.js must
not be presented as a proven handwritten-form solution. Apple Vision is native,
not a browser API. Cloud OCR/audio require an authorized privacy and verified $0
route; free allowances do not prove a hard spending cap. Local models require
actual target-device capability/accuracy evidence.

## UI/UX agreement

Impeccable: task flow, hierarchy, copy, loading/empty/error/recovery states and
bounded audit/polish. apple-design: predictable touch feedback and purposeful,
reduced-motion-aware interaction. UI/UX Pro Max: responsive web layout,
accessible controls, forms and chart guidance. These are complementary references,
not competing design systems or mandates to install dependencies.

Existing DESIGN_SYSTEM.md owns the provisional palette; DESIGN.md records the
approved native visual evidence. Translate the visual direction to semantic HTML,
keyboard/screen-reader access, zoom/reflow and touch input. SwiftUI-specific
modifiers and platform controls are examples, not web implementation requirements.
Use one shared token/component system. Do not regenerate the brand or add a second
palette, generic dashboard template, decorative gradient/glass, or invented assets.
Official hex/logo and real roster remain owner-provided.

Immediate press feedback must not execute consequential writes on pointer-down.
Calm informational scoring notices remain nonblocking; invalid values, failed
saves and denied access need clear, actionable treatment. Verify actual light/dark,
small/large layouts, contrast, court touch targets, keyboard Save, scrolling,
reduced motion and screen-reader paths. Prototype/native passes do not accept web UI.

## Working sequence and chat roles

1. Q1–Q4 are resolved above. Define remaining drill and collector rules;
   retain explicit TODOs for coach facts that are still unknown.
2. Define one real practice protocol and its desired results. Prototype the
   approved court/player flow without manufacturing coach facts.
3. Plan the smallest approved web slice end-to-end: create session, record,
   correct/Undo, save/reopen, review and results. Define its checkable acceptance.
4. Implement/test that slice on actual target browsers, including authorization,
   interrupted connection, duplicate handling, touch speed and accessibility.
5. Deliver the rest of the approved pilot: quarter-based shot capture, selected
   game events, reusable templates and player box scores. Smaller delivery slices do not remove pilot features.
   Then evaluate OCR/voice separately against manual effort. Expand analysis only
   with evidence.
6. Re-scope release dates after platform/pilot decisions; the previous November 17
   target is not a verified delivery estimate for this new direction.

Planning chat: requirements, decisions and prompts. Implementation chat: one
integrator owns code, tools, browser operation, tests and commits. Use relevant
Matt Pocock skills for research/diagnosis/TDD/review; ECC for a finite queue and
compact checkpoints; LLM Council for consequential unresolved tradeoffs, not every
routine choice. Temporary read-only reviews are sufficient; avoid permanent
competing orchestrators.

Routine planning: GPT-6.1 Sol Medium. Implementation: Codex GPT-6.1 Sol High,
Fast mode as selected by owner. Every generated prompt states app/model/effort.
Continue authorized independent tasks around blockers; never report simulated,
build-only or source-only evidence as deployed/real-device acceptance.

## Preservation and service boundaries

Preserve native source, tests, original local records, temporary identities and
all pre-existing personal/project working bytes AND staged entries. Do not
reorganize or delete legacy work as part of documentation cleanup. Never auto-upload
local data or silently convert temporary players to real roster identities.
Do not repeat bootstrap, apply pending migrations, activate providers/schedules,
spend money or release merely because this direction document exists.
Never commit privileged credentials, student records or private internal tickets.
Security/recovery requirements remain applicable; existing native verification
is reusable evidence only for unchanged contracts and its recorded environment.

## Web implementation evidence — 2026-11-11

The implementation branch now contains the responsive pilot in web/. Browser-local
and explicit synthetic-demo ledgers stay separate from shared records. Actual signed
isolated Auth/PostgREST journeys exercise practice/capture and the existing manual
statistics lifecycle; prepared new contracts are not activated hosted. See
web/README.md and ADR0009 for guarantees and activation boundaries. A fresh isolated
cluster replayed the current 21 migrations with 64 web SQL checks; those tests use
Auth platform stand-ins and are distinct from signed browser evidence.

Compiled Chrome/synthetic acceptance is recorded in web/README.md: source beb7a12,
14 unit checks, 22 compiled-browser checks, separate signed local account-switch
proof and three independent visual scores averaging 95.33. This accepts only the
recorded local/isolated scope. It does not resolve coach facts or owner decisions,
establish Safari/mobile-keyboard/physical-device/screen-reader acceptance, or
authorize hosted activation, native data upload, provider spending or release.

A later plain-language follow-up to `3bad286` keeps the same web pilot behavior and
approved visual direction, with task labels and distinct browser/team/review states.
Its final build, 16 unit checks and 25 compiled Chrome/signed-isolated checks passed;
see web/README.md for the scoped evidence and design-principle mapping. This does not
activate hosted contracts or resolve the outstanding coach/device/policy gates.

## Authorized nonproduction pilot follow-up

The owner confirmed a web-only pilot: preserve native source/local records, but do
not maintain old native online-client compatibility as an additional active product.
Login-first team access and a minimal selective hosted practice/game/clock upgrade
are authorized for the intended Free nonproduction project after fresh review and
synthetic rehearsal. This does not authorize bootstrap reruns, blanket migrations
14–20, real-student uploads, paid providers, SMS, production or release. Provider
configuration, actual delivery and hosted cross-user acceptance remain separate
from source/local checks. Both email and Google may be offered only when their
actual configuration and strict $0 operation are verified.

The reviewed selective upgrade is now activated on the intended nonproduction
project: verified baseline 13 plus migration21, with 14–20 skipped. Actual history,
source-body, RLS/RPC permissions, owner binding and private-schema exclusion checks
passed. A compiled Chrome journey using existing signed synthetic accounts passed
the independent manual-statistics save/completion/review/publication lifecycle;
authenticated readback confirmed saved identities, missing values and accepted
pointers. Actual hosted synthetic practice/game/clock, correction lineage and
post-revocation denial checks subsequently passed with original active test grants
restored. The explicitly approved nonproduction Pages update now supports Google
sign-in in the owner-only Testing audience. Actual public-browser sign-in, exact
callback binding, current server owner access and original owner UUID preservation
passed. Email remains hidden pending its private SMTP setup and delivery check.
See web/README.md for scope. Provider delivery and real-team/device acceptance
remain separate gates; activation alone does not establish a functional teammate
pilot. Google remains in Testing with only the approved owner account, an exact
callback and no linked Cloud billing. Owner-saved SMTP is now enabled, with its
Gmail host/port verified without reading the password. The email-enabled frontend
update awaits specific deployment approval; actual email delivery/sign-in remain
unverified, and the authorized single owner email test has not been requested.
