# TeamStats web pilot

Every approved team member can open **Games**, **Practices**, **Announcements**, and **Roster**.
Approved players can read team results. Coaches and managers can save practice plans and stats directly to the team. See the [team guide](../docs/team-member-guide.md) for the steps each role can take.

## Run locally

Node 22.12 or later. Exact dependencies are pinned in the lockfile.

```sh
npm ci --prefix web --ignore-scripts
npm --prefix web run dev
npm --prefix web test
npm --prefix web run build
npm --prefix web run test:browser
```

Browser tests use an already installed Chrome through Playwright. No provider,
Google, SMS, schedule or production deployment is enabled by these commands.
Public Supabase URL/publishable-key configuration can be supplied through the
operator-supplied `.env.local` (loopback fixtures may use private browser configuration); privileged keys are rejected. Never commit
private configuration or real records.

## Boundaries and current evidence

The following notes record earlier pilot behavior and checks. [Project direction](../PROJECT_DIRECTION.md) describes the current workflow.

Court locations automatically select two or three points using the displayed arc
and straight corner lines; on-line selections count as two. The value remains
manually adjustable, and only Make/Miss records an attempt. Keyboard location
controls use the same rule. Existing recorded values are not recalculated.
This follow-up passed 15 unit checks, the build and all seven browser-local pilot
journeys, including automatic selection at phone/tablet widths and manual override.

- **Browser-local**: practice plans and print/PDF, configurable nine shooting
  spots, FT conditioning, versioned collection templates, player/team court
  capture, corrections/Undo, optional quarter advancement, and independent manual
  box scores, paired possessions and player paint touches. Local and explicitly
  labeled synthetic-demo ledgers are separate. Neither uploads automatically.
- **Existing shared contracts**: verified Auth, active membership and current
  server authority, protected owner administration, manual dataset draft/save,
  independent completion, submission, review, accepted viewing and correction.
- **Prepared new shared contract**: migration `202611110001_web_sessions.sql`
  and ADR0009 define practice/capture snapshots, explicit recorder/clock authority,
  immutable publication history and duplicate-safe operation receipts. The web
  bridge fails closed if unavailable. This migration is **not activated hosted**.
- **Executed checkpoint evidence**: 14 domain/server checks and focused Chrome
  journeys exercise local/demo durability, actual signed isolated Auth/PostgREST
  practice/capture review, the four independent manual datasets, accepted viewing,
  denied visibility, correction lineage, clock assignment, interrupted replies and
  remount recovery. A fresh isolated PostgreSQL cluster replayed all 21 source
  migrations and passed 64 SQL checks using Auth platform stand-ins. Signed-user
  browser evidence is separate. No hosted or real-device acceptance is inferred.

Blank counts remain missing; explicit zero stays zero. Scoring contradictions are
calm, nonblocking draft guidance. Recorded shots do not establish complete game
coverage or replace manually entered statistics. New collection definitions require
coach input; placeholders are not approved basketball rules.

Local browser saves require Web Locks and revision checks. Browser storage can be
lost; explicit recovery download/import is not a hosted backup or full offline
synchronization. Shared uncertain writes retain their original operation for
receipt lookup/reconciliation, rather than silently resubmitting a new mutation.

`shared-local.spec.ts` skips without an ignored private synthetic loopback fixture.
It must never be pointed at real student records or a hosted project. Physical
hardware, actual screen-reader interaction, other browsers, coaching protocol,
real roster/brand assets, hosted migration compatibility/activation and release
acceptance remain distinct gates.

## Activation remains separate

Do not apply the prepared migration automatically. Recheck the intended hosted
baseline, exposure/RLS, current permissions, native-client handling of new capability
names and migration dependencies before any authorized activation. Local replay of
21 source migrations does not prove a hosted upgrade from its older baseline.

No email/SMS sender, Google/media service, recurring task or deployment is activated.
Coach rules, real roster/branding, pilot participants/roles, browser/device rehearsal,
backup/access/retention/recovery and privacy/deletion policy remain owner decisions.
Actual mobile software keyboards, screen readers and Safari require separate
acceptance; a reduced Chrome viewport and accessibility tree are useful proxies.

## Acceptance checkpoint — 2026-11-11

Application source: `beb7a12`. Built artifact tested with installed Chrome at the
local preview, including 390px phone, 1024px tablet, desktop, light/dark, reduced
motion and enlarged root text. A shortened viewport tests occlusion/reachability;
it does not reproduce a mobile software keyboard.

| Evidence | Actual result |
|---|---|
| TypeScript / Vite build | Passed; bundle-size advisory remains (about 566 KB JS, 159 KB gzip). |
| Domain / server unit checks | 14 passed. |
| Compiled-browser acceptance | 22 passed, zero failures/skips/flaky cases in the final batch. |
| SDK account switch / sign-out | Separate actual signed local development-driver check passed; not counted among the 22 compiled checks. |
| Fresh database replay | 21 source migrations and 64 web SQL checks passed in a new isolated cluster with Auth platform stand-ins. |
| Signed service journeys | Actual isolated GoTrue, PostgREST and PostgreSQL; six synthetic identities, existing test grants and clearly labeled fixtures. |
| Independent visual review | 94 / 97 / 95, average 95.33, within the recorded compiled Chrome/synthetic scope. |
| Existing no-deploy CI | [Backend/recovery run passed](https://github.com/nanu731/rps-bball-app/actions/runs/43114298056) on `feeee32`; subsequent app changes leave backend/workflow files unchanged. Web browser evidence above ran locally. |

The signed journeys cover practice plan/save/reopen, shooting/FT and all four
template kinds, recorder/clock separation, capture/Undo, submission, independent
review, accepted viewing and correction lineage. Manual box scores, both independent
possessions and player paint touches complete/review separately. Tests also cover
missing/zero values, calm draft scoring checks, denied working snapshots, account
concealment, interrupted command receipts, stale-tab rejection, uncertain owner
commands, remount recovery and keeping unsaved input when recovery storage fails.
Correction comparison shows previous/proposed saved values without zero conversion.

Earlier failures remain in private evidence: a fractional-clock UI mapping, a false
Save warning and an obstructing shared Save bar were repaired and checked. One
concurrency test read storage before Save settled; it now awaits the real rejected
stale write before inspecting the durable winner. The final 22-case run passed.
An existing export test moved its clock backward to a fixed DST date; a locally
reproduced test-only monotonic future-DST fix made the unchanged CI pass.

This accepts the synthetic Chrome scope, not deployment or release. Remaining gates:

- Coach-defined spot labels/layout, drill and event rules, clock rules, actual roster
  and identity assets, pilot participants/roles and target-device rehearsal.
- Hosted upgrade/dependency review, native-client compatibility with added capability
  names, fresh hosted permissions/Auth configuration and authorized activation.
- Actual Safari/mobile keyboards, screen-reader interaction, physical devices and
  real-roster revision/label acceptance; accessibility-tree evidence is separate.
- Owner-selected backup destination/access holder/retention/recovery objectives and
  privacy/deletion/reporting policy; no hosted disaster-recovery process is verified.

No native container was read or written during this web pass. All three protected
Xcode files' working bytes and staged entries matched the retained start baseline.
Original native record counts were not independently re-audited; no automatic
import, upload or temporary-identity conversion was performed.

## Plain-language follow-up — 2026-11-11

The follow-up to `3bad286` replaces technical screen copy with basketball tasks:
My drafts, Team, after-game stats, stat-tracking templates and contextual recovery
steps. Browser-only backups are explicitly separate from team entries. Owner
connection settings and member account codes remain available through disclosures.
Save confirmations distinguish browser-only work, saved team drafts, waiting for
review and publication. Correction approval identifies the requester as the editor;
rejected results are not described as unreviewed. Existing permissions, protocol
values, records, validation and review/history behavior remain unchanged.

The final compiled build (`index-DKkdM8S9.js`) passed 25 installed-Chrome checks,
including actual signed isolated Auth/PostgREST journeys. The build and 16 unit
checks passed. Phone, tablet, desktop, light/dark, enlarged text and recovery
screenshots were inspected privately. A separate development-driver check covers
SDK account switching/sign-out; it is not part of the compiled-browser count.
The independent bounded source review closed its six wording findings. Intermediate
old-label/ambiguous-locator test failures are retained privately, not presented as
product defects or final passes. No hosted/provider activation occurred.

Applied design guidance was limited to task copy, consistency, progressive
help and rendered critique. Taste 2.5.1's marketing heroes, photography/effects,
full-screen sections and marketing finish gate do not apply to these entry screens.
The approved maroon layout, touch targets, court selection and clock dropdown stay.

| Actual change | Relevant UX principle |
|---|---|
| Owner connection/member-code setup is disclosed only when needed. | [Hick’s Law](https://lawsofux.com/hicks-law/): fewer routine choices. |
| Short task labels replace repeated architecture explanations. | [Cognitive load](https://lawsofux.com/cognitive-load/): less irrelevant interpretation. |
| Recovery names the next safe action while retaining uncertain-write checks. | [Tesler’s Law](https://lawsofux.com/teslers-law/): simplify guidance without hiding necessary complexity. |
| My drafts, Settings, Save and review states use familiar controls and language. | [Jakob’s Law](https://lawsofux.com/jakobs-law/): preserve familiar expectations. |
| Shorter actions retain existing touch sizes; enlarged-text Save/column traversal is checked. | [Fitts’s Law](https://lawsofux.com/fittss-law/): preserve reachable targets rather than shrink controls to fit copy. |

These are scoped browser and synthetic-service results. Hosted upgrade/delivery,
Safari, real mobile keyboards, actual screen-reader interaction, physical devices,
coach definitions and real-team pilot acceptance remain separate gates. The existing
bundle-size advisory remains; no performance or release-readiness claim is added.

## Session-list clarity follow-up

Combined local and shared lists group Practices and Games under explicit headings,
with Open practice/Open game actions. Existing local filters, within-group ordering,
IDs, dates, player counts and statuses are preserved. Empty categories explain what
to add. No storage, backend or permission contract changed.

Build and 16 unit checks passed. Six focused compiled Chrome checks passed across
two batches: grouping/filtering/empty states/correct opening, local practice and
responsive journeys, signed isolated practice/game navigation and shared-list
phone/tablet rendering. Representative screenshots were inspected privately.
Independent bounded source review found no actionable issues. This follow-up does
not repeat or expand the earlier hosted, recovery or device acceptance claims.

## Login-first pilot preparation

The landing screen now starts with team sign-in. A verified user with one available
team goes directly to it; users without membership can request admission. Team
membership and each action remain enforced by current server permissions, not a
client-side role label. Normal users never enter a project URL or key: the operator
supplies public build configuration. Saved connection overrides are restricted to
loopback development; they are ignored on public origins.

Legacy My drafts, Settings and sample tools remain available on loopback for the
preserved browser workflow, separately from the team pilot. Public origins hide
these tools and their backups. No account adopts or uploads old browser records.
Native source and records remain preserved; the owner chose a web-only pilot and
retired acceptance of the old native online client against the expanded contract.

Email-code and Google sign-in source options use explicit build flags, disabled by
default. Enable a flag only after its actual provider configuration, callback URL,
zero-cost boundary and delivery/identity behavior are verified. Email signup creates
an Auth identity, not membership or owner authority. PKCE uses the existing browser
SDK; verified owner authority still depends on the existing Auth UUID/server records.
No Google, SMTP, SMS, hosting or database activation is implied by this source step.

Build and 16 unit checks passed. Six focused compiled Chrome checks and a separate
actual isolated SDK account-switch/sign-out check passed. They cover login-first
rendering, absent key-entry controls, explicit legacy-tool access, simulated public
origin isolation, existing group/navigation behavior, actual signed local review,
and denied reads for an existing outsider and already signed-out identity. The
public-origin check is simulated hosting, not a deployed website. A proposed test
that changed a membership was rejected by automatic review and was not executed;
no fresh membership-revocation result is claimed. Hosted provider delivery and
cross-user pilot acceptance remain pending.

## Selective hosted upgrade and manual-statistics evidence

The authorized nonproduction upgrade applied migration `202611110001` only over
the verified 13-migration baseline; migrations 14–20 remain unapplied. The guarded
transaction passed a populated synthetic upgrade rehearsal and independent review.
Actual hosted readback matched the reviewed source body and migration history,
confirmed four RLS-protected tables and three authenticated-only RPCs, and retained
client denial of migration history and private-schema Data API access. Original
records, grants and owner binding were checked in the atomic transaction.

An actual signed-user Chrome journey against that hosted project passed for a new
TEST ONLY game: box scores, independent possession sheets and player paint touches
were saved, separately completed, submitted, independently reviewed and published.
Authenticated owner/member readback confirmed four distinct saved versions and
matching accepted pointers. The first draft retained missing made-shot categories
alongside the proven scoring contradiction; explicit zeros remained zero. These
synthetic fixture accounts used existing sessions, not verified email delivery.

Hosted latency exposed a completion-checkbox timing defect: users could confirm
while Save was pending, then the response cleared their confirmation. Both
completion confirmations now wait for Save/reconciliation, consistent with entry
fields. A held real local save response reproduced the defect before the repair
and passed afterward. Build, 16 unit checks and two focused compiled browser checks
passed, including fresh isolated synthetic membership revocation, concealment and
restoration. The hosted manual journey passed on the repaired compiled build.

Actual hosted practice and game/clock browser journeys also passed, including
independent clock control, saved observations, Undo, review, accepted viewing and
correction lineage. The two bounded access cycles restored the exact original
active synthetic grants. Fresh signed outsider reads and the former clock
operator’s denied write/UI concealment passed after restoration, with no clock
revision change. A private selector ambiguity was corrected for the game rerun;
it required no application repair. Fresh membership removal/restoration remains
local-only evidence.

The static nonproduction frontend is deployed at
[teamstats-nonproduction.pages.dev](https://teamstats-nonproduction.pages.dev).
The connected browser rendered its expected configured assets from `a9335a4`,
with legacy local tools hidden. A separate command-line fetch returned HTTP403;
remote byte-for-byte asset verification through that route remains unavailable.
The explicitly approved primary nonproduction deployment now enables Google
sign-in (`a9335a4`, configured asset `index-CflhPavP.js`); email stays hidden.
Actual Google sign-in passed with the intended owner: client/callback bindings and
basic identity scopes matched, the callback cleared, and the signed app confirmed
current server owner access. Trusted Auth readback independently confirmed the
Google identity belongs to the original verified owner UUID. No owner grant was
created. Google remains in Testing with one approved owner account; the Cloud
project has no linked billing account.

The owner completed private SMTP credential entry. Fresh server readback confirms
custom SMTP enabled with the Gmail host and port465; sender/username readback is
masked by the browser tool and is unavailable for direct comparison. The password
was not read. The existing email-enabled build is prepared, but its final primary
nonproduction deployment awaits specific approval because the earlier approval
kept email hidden. No sign-in email has yet been requested. The unchanged template
contains a confirmation link; same-browser callback and actual delivery remain
unverified. SMS, delivery workers and schedules
remain disabled. This is neither real-team acceptance nor release readiness.

## Plain-language task pass — 2026-11-12

The existing maroon ledger now uses task names such as Create team practice,
Restore my unsaved entries, and Assign recorder & clock operator. Device drafts,
team saves, review and publication remain distinct. Rule history stays available
under Rule used; printed practice plans no longer include internal identifiers.
Routine results use Makes, Attempts, Count and Time rather than stored field names.
No permissions, records, counting rules or provider configuration changed.

Save confirmations clear after further shared-stat or draft-settings changes, so
an earlier successful save does not imply the new edits are saved. Permission
recovery reports a recorded grant without claiming an expiring grant still works.
The calm Check scoring notice remains nonblocking and missing values remain
separate from explicit zero. Existing safe status checks and recovery actions stay
available; no blind retry or new diagnostic export was introduced.

TypeScript/Vite and16 unit checks passed. Twenty-three focused compiled Chrome
checks passed across390px phone,1024px tablet and1440px desktop views, with light/
dark and reduced-motion evidence. The existing24px-root-text/390×540px check
also passed: focused numeric entry, far-right roster columns, missing-value
placeholder fit, accessible text and Save stayed reachable. Signed isolated
services cover practice/shots,
separate clock assignment, manual-stat completion/review/publication, incomplete
values, interrupted administration and pending-save confirmation. Expired-grant
readback is simulated within an otherwise actual isolated-service check. The manual lost-reply/remount check also passed after its obsolete Account-
disclosure setup was corrected; readback retained values with one write only.

Independent source Standards/Spec review reported no remaining concrete findings;
the mechanical design detector returned no findings. Private synthetic screenshots
were inspected. Browser test setup was updated for login-first navigation and the
new labels. This is source/local acceptance only: the live nonproduction preview
remains the earlier Google-enabled build. No deployment or email test occurred.
Safari, actual mobile keyboards,200% text reflow, screen readers and physical-device
acceptance were not newly established by this pass.

## Finished-experience preparation — 2026-11-17

Prepared migration202611170001 closes the old active-member manual-write baseline:
statistics entry requires an explicit capability. Owner-applied coach/manager
presets give equal practice/statistics permissions; player presets remove those
web capabilities and reject conflicting remaining administration/delegation or
content authority. No existing grants are silently migrated. Owner-controlled
roster/account links use stable identities and do not grant permissions. Authorized
web self-verification and direct publication both retain the actual verifier;
historical approvals and correction ancestry remain unchanged.

The sign-in surface supports email/password signup, confirmation, password login,
recovery, continuing sessions and sign-out. Google and email-link options remain
optional. Recovery writes bind the freshly verified original account/session token,
not whichever account later occupies browser storage. The isolated signed Auth
journey passed signup mismatch, unverified-login denial, captured confirmation
email, unapproved-team denial, reload persistence, cross-tab switch/sign-out
concealment, reset, old-password rejection and replacement-password login. Local
SMTP is a synthetic capture, not evidence of hosted Gmail delivery.

Seventeen unit checks and the compiled build passed at the roles/Auth checkpoint;
permission SQL checks used Auth platform stand-ins and are separate from actual
signed local evidence. Further season/plan implementation remains in progress.
No hosted migration, permission assignment, provider activation or deployment is
implied. The public preview remains the older approved Google-only build.

## Shared plans and published game/season results — local preparation

Prepared migrations202611170002–0003 add explicit owner-named seasons/game
assignments and independently shared practice plans. No date range is inferred.
Results read the current accepted pointer for each game/dataset once, retain
missing versus zero, derive rebounds only from paired inputs, and calculate shot
percentages from matched makes/attempts. Ambiguous multiple published charts need
an explicit choice; chart points are never added to box-score points. Recorded
custom events retain their definition/version; clock readings are not summed.

Coach and manager plan permissions are identical. Both can share the saved
builder before practice results are accepted, or upload/validate and explicitly
share a private PDF. The projection excludes draft shooting/results. Earlier
builder/PDF versions remain inspectable; sharing does not accept statistics.
The PDF path reuses the existing capacity reservations, immutable Storage bytes,
strong native validator, hash readback and live permission checks. Lost upload
replies reconcile retained operations; definite refusals release controls. Browser
transport uses exact-origin preflight and exposes the verified hash header.

Local evidence:25 unit checks, build, ten compiled Chrome checks, actual signed
local Auth/PostgREST/official Storage/native-validator PDF uploads and retained
player reads, denied outsider/direct Storage access; phone390/tablet1024/desktop1440,
dark/light, larger text, hidden-indicator horizontal traversal and reduced-motion
layout. One root/header was confirmed in the DOM; full-page screenshot artifacts
were not treated as duplicate UI. Final sign-in-only spacing was rechecked. This
is not Safari, physical-keyboard/mobile-keypad or actual screen-reader acceptance.

A fresh isolated cluster replayed all24 source migrations and passed the existing
CI recovery/database integration checks plus the web role/season/plan RPC checks.
Relevant pgTAP suites passed: access81, statistics136, draft recovery37 assertions.
The older `stat_exports.sql` still calls a retired unfenced worker API: it fails
with42501 instead of its historical55000 expectation. Current fenced export queue
integration passes; no worker permission was weakened to make that old test pass.

No new contracts, file service, email feature flag or frontend were activated
hosted. The public preview remains the earlier approved Google-only build. The
PDF.js compatibility spike failed the existing active-object contract. An isolated
MuPDF alternative passed bounded synthetic graph/render cases; preparing its
separate AGPL service and licensing review is approved, but integration/deployment
and actual Free capacity/real-form acceptance remain gates. Local SMTP capture
continues to be distinct from hosted email delivery. Signup/admission requirements
confirmed afterward remain an active separate implementation slice.

Final independent review found two additional recovery paths: confirmed missing
pre-Storage bytes and season creation with a lost reply across navigation. Both
have focused browser regressions. The upload retains the old reservation and starts
a distinct new operation only after authoritative absence. Season requests retain
the original actor/team-scoped ID and frozen arguments; failed scoped readback
cannot release the uncertainty guard. The final four season/layout checks passed
after the guard repair. An explicit old-guard fault variant failed the same test;
exact source bytes were restored before the passing build.

The public standard-runner no-deploy workflow for source64cba91 completed
successfully: [GitHub Actions](https://github.com/nanu731/rps-bball-app/actions/runs/44180633949).
This is synthetic backend/recovery CI, separate from hosted application acceptance.

## Verified signup and owner-reviewed admission - local preparation

Prepared migration202611170004 adds one stable access request per verified Auth
identity. Signup collects first/last name and requested Player, Coach or Manager;
metadata is never authority. Until approval, the browser loads only its own request
status and a labeled data-free preview. Owner review confirms identity and the
selected role atomically. Existing approved accounts and owner authority are not
reset. Configured web admission also closes the older direct activation path for
unapproved/declined applicants; existing active memberships remain intact.

Applicant RLS excludes ineligible callers. Owner contact lookup works in the
Data API's read-only transaction. Approval holds current owner/applicant Auth
eligibility until commit; decline can remove access after the applicant loses
verification. Existing audit, grant revocation and revision behavior is retained.
Unknown review replies use the existing durable administration reconciliation.

Local evidence:28 unit checks/build,24 admission SQL assertions including actual
concurrent-ban blocking, and the compiled signed Auth/owner browser journey.
The browser verified email before requesting, retained one request across reload,
sent no protected team reads while pending, rendered390/1024/1440 at125% text,
and changed requested Manager to owner-confirmed read-only Player before access.
Recovery, old-password rejection, account switching and continuing sessions passed.
Screenshots were privately inspected. SMTP confirmation remains local capture;
Safari, real mobile keyboards, actual screen readers and hosted email are separate.

The private signup target defaults disabled/unset. The notification outbox is
prepared, but worker/retry execution and authenticated review links remain the
next slice; no actual owner-email delivery is claimed. No hosted migration,
account/grant changes, provider activation or frontend deployment occurred.

## Owner notification and authenticated review - local preparation

Prepared migration202611170005 and the server-only access-notice function now
supply fenced notification claims, persisted retry deadlines and explicit owner
recovery. Nodemailer10.6.0 is pinned by the verified official SHA-512; it adds
nothing to the frontend. Recipient and sender credentials stay private. The email
includes the verified request details and navigates to current authenticated
owner review; it never grants access or approves through GET.

Only known SMTP4xx refusals are replay-safe. A real local lost-DATA-reply test
initially exposed a misleading `CONN` error label; the adapter now treats unknown
network/cancellation outcomes conservatively. Expired claims and uncertain sends
require owner acknowledgment of possible duplicate email. A sent state establishes
mail-server acceptance, not inbox delivery. The saved application remains usable
when notification is disabled or unavailable. See the
[worker contract](../supabase/functions/teamstats-access-notice/README.md).

Final local evidence:29 browser-model unit checks/build, seven injected worker
checks, four actual TLS SMTP outcomes,33 admission/notification SQL checks, and a
fresh26-migration replay with the existing recovery/database CI checks. Actual
signed Auth/PostgREST/official local Edge/TLS capture proved one message and no
resend on repeated calls. Compiled Chrome exercised uncertain delivery, explicit
owner retry, the actual captured review link, role confirmation and read-only
player access. Local fixtures used only synthetic identities and separate loopback
services. One notification fixture used local admin-confirmed Auth; the distinct
signup journey exercised actual local captured confirmation links and recovery.
Neither establishes external email delivery.

The final390px/200%-text check exposed navigation and unbroken-contact overflow.
Responsive navigation wrapping and scoped owner-contact wrapping fixed the measured
449px document width to390px; text-range geometry confirmed complete contact text
inside its panel. The affected compiled journey passed with dark appearance and
reduced motion; the original phone/tablet/desktop account regression was rerun.
Large stitched screenshots were not used alone to infer clipping. Safari, actual
mobile keyboards, physical devices and actual screen-reader interaction remain
separate acceptance gates.

No hosted migration, SMTP credential configuration, provider activation, real
email, schedule or deployment occurred. The public preview remains the earlier
Google-only build. The separate AGPL PDF service remains prepared/disabled, with
licensing, full source offer, Linux limits and hosted capacity still unresolved.

A separate fresh local replay also passed the web role/plan/result and admission/
notification contracts on baseline13 plus21 plus prepared22-26, explicitly omitting
native migrations14-20. This19-file path is local compatibility evidence, not fresh
hosted drift verification or authorization to apply it. PDF delivery separately
needs its request-admission contract and all validator/licensing/capacity gates.

The standard public-runner no-deploy workflow passed for notification source
`3ba214d`: [GitHub Actions](https://github.com/nanu731/rps-bball-app/actions/runs/44199004490).
This executed the synthetic worker/recovery/database checks, including all26 source
migrations and admission/notification contracts. It did not test hosted Gmail,
activate any provider, deploy the frontend or establish device/release acceptance.

### Nonproduction activation preparation — 2026-11-17

Fresh read-only hosted inspection verified the previously trusted owner/team
binding and the expected13-plus21 migration history. All109 application function
definitions/effective execution permissions and29 application/private table
structures, policies, triggers and indexes matched the canonical baseline. The
separate managed RLS event trigger was inspected and preserved. Stored SQL was
absent for the first nine history entries; available later source evidence matched
its original reviewed transaction format. This is not a fresh signed-owner app
journey or permission to activate the prepared web changes.

Dashboard Data API settings and independent HTTP schema-profile probes confirmed
that private and migration-history schemas were not exposed. History client
access remained denied and authenticated private-schema usage for policy helpers
remained intact. Current public tables retained RLS and denied client writes.

A subsequent actual hosted read-only connector check matched all256 existing
public/private column read projections to the canonical baseline and reconfirmed
the original owner/team binding and exact13-plus21 history. The first nine stored
SQL bodies remain unavailable. No hosted activation or signed-user journey was
performed by that check.

Actual creator defaults exposed a preparation defect: newly created public tables
could inherit unwanted client privileges. Prepared migrations22–25 now explicitly
clear those privileges before restoring their intended read grants. The isolated
`web_table_acl_integration.py` regression checks both observed maintenance-level
and broad provider defaults, exact authenticated column projections, denied
anonymous/writing access and RLS. A populated13-plus21 upgrade to22–26 preserved
synthetic identities, publication history, missing/zero values and file/session
metadata; the original recovery database and cluster authority remained unchanged.
The existing no-deploy CI includes this regression. No previously installed
hosted migration was edited or reapplied.

The private guarded transaction remains a review candidate. Its isolated rehearsal
does not establish hosted upgrade or email-delivery acceptance. Signup destination
and notification activation, worker credentials/deployment, frontend deployment
and actual sender acceptance require separate reviewed actions. No hosted schema,
account, grant, application record or provider setting changed in this preparation;
no external email was sent. PDF delivery remains separately disabled and gated.

### Hosted database checkpoint — 2026-11-17

The owner executed the exact approved atomic SQL-editor transaction after browser
automation stalled. Independent authenticated server readback confirmed19 history
entries (13 plus21–26), all five installed source bodies,129 application function
definitions/permissions,36 table structures and313 column-read projections matching
the isolated rehearsal. Original owner binding, RLS, denied client writes,
private/history access protection and authenticated policy-helper schema usage
remain intact. No bootstrap or migrations14–20 were applied.

At this checkpoint signup remains disabled/unbound and notifications remain off.
No frontend/worker deployment, external email or PDF activation is established by
these database checks. Actual signed-user/deployed acceptance remains separate.

The owner subsequently approved the separate signup configuration. Authenticated
readback confirms verified access requests are enabled for the previously trusted
existing team, with owner binding unchanged and notifications still off. This
does not approve any applicant, grant a role, deploy the frontend or establish
email-delivery acceptance.

The owner approved installation of only the notification worker with sending
disabled. Hosted metadata confirms version1 with JWT verification enabled, and
provider readback matches both reviewed TypeScript files. The uploaded package
included its pinned lockfile; the provider's source readback did not return that
file, so provider lock enforcement is not independently established. Actual HTTP
checks returned503/disabled with a valid project JWT and401 without authorization.
No applicant record was requested and no email was sent. Private SMTP setup,
sending activation and actual signed-user delivery remain separate gates.

### Email-enabled nonproduction frontend — 2026-11-23

The approved static Pages build from `9586570` is live on
[`teamstats-nonproduction.pages.dev`](https://teamstats-nonproduction.pages.dev).
Cloudflare reported a successful deployment. The live page loaded the prepared
`index-x3Vm5Whl.js` and `index-BJIdNMaI.css` assets, displayed email signup,
reset and Google controls during session checking, and reopened the existing
signed-in team view with owner administration available.

Hosted Gmail delivery and sign-in from a new email link remain unverified.
This deployment requested no email, changed no backend settings and did not
enable owner notifications.


## Recording a shooting drill at practice

In the dated practice plan, select **12 minute shooting** or **25 minute shooting** from the reusable templates. Each manager opens the same drill, selects their own hoop and checks the players in shooting order. Tap **Start rotation 1**, then **Make** or **Miss** for each attempt. Use **Next shooter** on the coach's call. Save the hoop before handing it to another manager.

After staff save a hoop, approved team members can open the drill in **Practice timeline** for team totals and individual shot charts. Each planned occurrence keeps its own results. The [practice guide](../docs/team-practice-guide.md) lists every rotation and explains how to correct a shot.

Shared recording uses the existing hoop and activity migrations and the per-drill rules in `202611250001_web_practice_shooting_templates.sql`. Earlier Spot shooting records use the original four-rotation rules. The local PostgreSQL integration exercises two concurrent staff saves, stale writes, duplicate-player prevention, recorder handoff and practice submission. The LAN tablet preview uses sample data in one tab. Hosted acceptance requires the migrations, the matching web build and a two-account test in the approved nonproduction team.

## Statistics CSV exports

Only the owner and active coaches can download team, game, season or player CSVs.
Manager recording rights do not grant export access. The `web_stats_export` RPC
checks current team membership and the owner-confirmed coach role, then reads
fresh accepted results; `web_stats_export_access` controls button visibility.
Changing a role or revoking a session blocks a subsequent export request.

CSV rows identify individual game/player observations, player totals and team
totals separately. They retain source IDs, partial/coverage labels, DNP status,
explicit zeroes and blank unavailable values. Shooting uses the scorebook's
existing source precedence and makes/attempts totals. CSV text is quoted and
spreadsheet formula prefixes are neutralized. Keep downloaded team records private.

Source/local evidence: fresh isolated PostgreSQL replay of 53 migrations and
`web_stats_csv_export.sql` passed owner/coach success, manager/player denial,
cross-team scope denial, role downgrade, membership removal and session revocation.
All 57 web unit checks and the web build passed. Five routed browser checks passed
owner/coach game, season and player downloads, manager/player hidden controls,
a permission change after the button appeared, and the existing print scorebook.
SQL uses Auth/JWT stand-ins;
this does not establish hosted deployment, real-account or real-device acceptance.
