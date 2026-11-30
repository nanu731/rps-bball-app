# TeamStats testing and acceptance

Updated2026-10-17 for the shot/recovery/coverage continuation. Historical results
retain their original source/runtime; this is not a claim that every suite was
rerun or that a release was approved. Read
[ARCHITECTURE.md](ARCHITECTURE.md) for the source map and
[SECURITY.md](SECURITY.md) for boundaries that require denied-access tests.

## Evidence labels

Track implementation separately from verification environment:

| Label | Minimum evidence |
|---|---|
| Implemented | Identified source/migration exists; no runtime pass implied |
| Locally verified: fixture | Successful synthetic/model/HTTP-fixture execution; no real provider proof |
| Locally verified: actual loopback | Successful real isolated Auth/SQL/SDK execution against loopback services |
| Hosted verified | Actual authorized nonproduction endpoint exercise with recorded allow/deny results |
| Device/UI verified | Observed interaction in the identified app/device/runtime, not just compilation |
| Pending verification | Named check/environment not exercised successfully |
| Disabled / Planned | Inactive integration / requirement not implemented |

Every new result records date, revision, environment, test scope, outcome and
limitations. Relevant source/config changes can invalidate older evidence.
Model fixtures, actual local Auth/SQL/SDK integration, hosted API and physical UI
are different layers. Sign-in or trusted preflight does not prove team authority.

## Native test entry points

Open the existing Xcode project, select the shared **TeamStats** scheme and an
available simulator, then Product → Test. The test target is **TeamStatsTests**.
For agents, the equivalent command from the repository root is:

```sh
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcodebuild test \
  -project TeamStats/TeamStats.xcodeproj -scheme TeamStats \
  -destination 'platform=iOS Simulator,name=iPhone 17' \
  -derivedDataPath /private/tmp/teamstats-doc-test-derived
```

Select an installed destination rather than assuming iPhone 17 exists elsewhere.
This command template is not an executed test result. Xcode must be installed;
Command Line Tools alone cannot run it. Do not globally change developer settings
or install dependencies to conceal an environment failure. Existing approved SDK
resolution, simulator services and writable build caches must be available.

| Suite source | Public behavior under test |
|---|---|
| [LocalDraftTests](TeamStats/TeamStatsTests/LocalDraftTests.swift) | Local identities/storage/validation and missing versus zero |
| [AccountTests](TeamStats/TeamStatsTests/AccountTests.swift) | Configuration, session/callback/error state |
| [AdministrationTests](TeamStats/TeamStatsTests/AdministrationTests.swift) | Membership/grants/roster command state and failures |
| [ConnectedStatisticsTests](TeamStats/TeamStatsTests/ConnectedStatisticsTests.swift) | Shared commands, drafts/completion/recovery and response state |
| [GameStatisticsTests](TeamStats/TeamStatsTests/GameStatisticsTests.swift) | Reconciliation, metrics, missing/invalid/overflow cases |
| [PlaybookTests](TeamStats/TeamStatsTests/PlaybookTests.swift) | Geometry, revisions and recovery |
| [MediaResourcesTests](TeamStats/TeamStatsTests/MediaResourcesTests.swift) | Link metadata/review/recovery, not file transfer or playback |
| [PhotoDraftImportTests](TeamStats/TeamStatsTests/PhotoDraftImportTests.swift) | Bounded photo input, explicit mapping/confirmation and validation |
| [LocalServerIntegrationTests](TeamStats/TeamStatsTests/LocalServerIntegrationTests.swift) | Opt-in real loopback Auth/SDK workflows |

The opt-in suite skips without `TEAMSTATS_LOCAL_TEST_FIXTURE`. Only a privately
prepared synthetic loopback fixture is permitted. Do not put real users, privileged
keys or hosted endpoints in a test scheme/committed environment. A skipped check
is not a pass; a generated code is not real external delivery evidence.

## Backend and worker tests

Use a disposable local Supabase database with the ordered migrations applied.
[SQL suites](supabase/tests/) exercise team access, statistical/play/media versions,
recovery and export fences. They use synthetic Auth fixtures and rollback transactions.
Use the approved local pgTAP-capable runner; inspect TAP failures as well as SQL
exit status. Never run fixture SQL against hosted/student data or reset an existing
database as a test shortcut. See [backend verification](supabase/README.md) and
the [statistics](supabase/statistics.md), [export](supabase/exports.md),
[play](supabase/plays.md) and [media](supabase/media_resources.md) evidence sections.

[team_access_gateway.py](supabase/tests/team_access_gateway.py) exercises real
loopback Auth/REST/SQL, not invented JWT claims. It needs Python 3.11+, the already
approved CLI/runtime, local mail capture and disabled external providers. Its
`--cli` and `--runtime-home` paths are machine-specific private configuration.
Keep its loopback guard; do not adapt it casually for hosted use. Preserve unrelated
records and never log returned tokens/keys.

### Reproducible isolated native backend recipe

Command flags were checked against approved CLI 2.120.0 help and gateway source
on 2026-10-12; this documentation change did not execute a fresh stack or suite.
Prerequisites: macOS arm64, Python 3.11+, the approved CLI and previously verified
native service cache. Set private path parameters `TEAMSTATS_CLI` (executable)
and `TEAMSTATS_APPROVED_CACHE` (cache directory). Do not substitute an unapproved
tool, auto-download missing bundles, enable external providers or spend money.

Prepare a new workdir/project ID and physical runtime under `/private/tmp`, with
no spaces in the runtime path. Copy only repository `supabase/config.toml`,
`migrations/`, `tests/` and the verified service cache. Give the copied config a
unique `project_id`. Check copied SMTP/SMS/hooks remain disabled, local mail
capture remains enabled, and its API/database/shadow/mail ports are unoccupied.
If another stack uses those ports, stop here rather than stopping/reconfiguring it.
These are setup preconditions, not permission to reset an existing instance.

From the repository root, this prepares that copy without overwriting existing work:

```sh
set -eu
: "${TEAMSTATS_APPROVED_CACHE:?Verified service-cache path required}"
test -d "$TEAMSTATS_APPROVED_CACHE"
export TEAMSTATS_TEST_WORKDIR=$(mktemp -d /private/tmp/teamstats-test-project.XXXXXX)
export TEAMSTATS_TEST_RUNTIME=$(mktemp -d /private/tmp/teamstats-test-runtime.XXXXXX)
mkdir "$TEAMSTATS_TEST_WORKDIR/supabase" "$TEAMSTATS_TEST_RUNTIME/cache"
cp supabase/config.toml "$TEAMSTATS_TEST_WORKDIR/supabase/config.toml"
cp -R supabase/migrations supabase/tests "$TEAMSTATS_TEST_WORKDIR/supabase/"
cp -R "$TEAMSTATS_APPROVED_CACHE/." "$TEAMSTATS_TEST_RUNTIME/cache/"
python3 - <<'PY'
from pathlib import Path
import os, re, socket, tomllib
root = Path(os.environ['TEAMSTATS_TEST_WORKDIR'])
p = root / 'supabase/config.toml'
text = re.sub(r'(?m)^project_id = .*$', 'project_id = "' + root.name + '"', p.read_text())
p.write_text(text)
c = tomllib.loads(text)
assert c['project_id'] == root.name
assert not c['auth']['email']['smtp']['enabled']
assert all(not v['enabled'] for v in c['auth']['sms'].values() if isinstance(v, dict))
assert all(not v['enabled'] for v in c['auth']['hook'].values())
assert c['local_smtp']['enabled']
for port in [c['api']['port'], c['db']['port'], c['db']['shadow_port'], c['local_smtp']['port']]:
    with socket.socket() as s:
        s.bind(('127.0.0.1', port))
print('Copied synthetic configuration checked; ports free at preflight.')
PY
```

Port preflight cannot prevent a concurrent service startup; runtime identity and
listener checks after startup are still required. Do not continue on a failed check.
After preparing and checking that disposable copy, set `TEAMSTATS_TEST_WORKDIR`
and `TEAMSTATS_TEST_RUNTIME` to its private paths. Use the following command
structure (no actual machine-specific paths/credentials belong in this document):

```sh
set -eu
: "${TEAMSTATS_CLI:?Approved CLI path required}"
: "${TEAMSTATS_TEST_WORKDIR:?New disposable project path required}"
: "${TEAMSTATS_TEST_RUNTIME:?New disposable runtime path required}"
export SUPABASE_HOME="$TEAMSTATS_TEST_RUNTIME"
export SUPABASE_EXPERIMENTAL_STACK=1 SUPABASE_TELEMETRY_DISABLED=1
"$TEAMSTATS_CLI" --workdir "$TEAMSTATS_TEST_WORKDIR" start
"$TEAMSTATS_CLI" --workdir "$TEAMSTATS_TEST_WORKDIR" db push --local --dry-run --skip-vault
"$TEAMSTATS_CLI" --workdir "$TEAMSTATS_TEST_WORKDIR" db push --local --skip-vault
```

Verify the started project/runtime belongs to this run and its listeners are
loopback-only before fixture writes. Startup applies ordered migrations; local
dry-run/push checks for unapplied files without seed/Vault changes. Order is
001 access → 002 statistics → 003 exports → 004 plays → 005 media → 006 play
recovery → 007 media resume → 008 media lineage → 009 statistics recovery.
Stop on schema/history/health failure; no reset, history repair or hosted flags.

For the previously exercised pgTAP runner, set `TEAMSTATS_PG_PROVE` to the approved
bundle's `bin/pg_prove`. Configure `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE` and
`PGPASSWORD` privately from this runtime's connection settings. Keep passwords
out of arguments/logs. Confirm loopback host and copied config's database port;
never paste or display full CLI status output, which can include keys.

```sh
: "${TEAMSTATS_PG_PROVE:?Approved bundled runner path required}"
: "${PGPORT:?Verified disposable database port required}"
: "${PGUSER:?Private local database user required}"
: "${PGDATABASE:?Private local database name required}"
: "${PGPASSWORD:?Private local database password required}"
case "${PGHOST:-}" in
  localhost|127.0.0.1|::1) ;;
  *) echo 'Stop: verified loopback database required' >&2; exit 1 ;;
esac
python3 - <<'PY'
import os, pathlib, tomllib
c = tomllib.loads((pathlib.Path(os.environ['TEAMSTATS_TEST_WORKDIR']) / 'supabase/config.toml').read_text())
assert int(os.environ['PGPORT']) == c['db']['port'], 'Stop: database port differs from disposable config'
PY
"$TEAMSTATS_PG_PROVE" "$TEAMSTATS_TEST_WORKDIR"/supabase/tests/*.sql
python3 supabase/tests/team_access_gateway.py \
  --cli "$TEAMSTATS_CLI" --runtime-home "$TEAMSTATS_TEST_RUNTIME" \
  --workdir "$TEAMSTATS_TEST_WORKDIR"
```

Require exit zero, no TAP `not ok`/failed plans, successful suite summaries and
gateway PASS checks. Plain `psql` exit zero is insufficient for TAP assertions.
SQL fixtures roll back; gateway-created synthetic records can persist within the
disposable runtime. The gateway itself checks local endpoints/disabled providers.
No email-provider, Google or device evidence follows from these local checks.

For native opt-in checks, add the gateway's `--client-config` with a new ignored
private destination. It writes synthetic loopback configuration and refuses
overwrites. Supply that JSON privately as `TEAMSTATS_LOCAL_TEST_FIXTURE` to the
native test target; never commit its contents/scheme environment. Confirm those
checks ran rather than skipped. Keep revision/date/environment/scope with evidence.

Stop only the newly started project without removing its data:

```sh
"$TEAMSTATS_CLI" --workdir "$TEAMSTATS_TEST_WORKDIR" stop
```

Do not use `--all` or `--no-backup`. Preserve directories/evidence until deletion
is approved. This is an explicit recipe, not evidence it was rerun for this edit;
unavailable prerequisites are blockers, not reasons to modify hosted/original data.

### Synthetic export-worker checks

The synthetic export-worker suite uses Python's standard library:

```sh
python3 -m unittest discover -s supabase/tests -p test_sheets_export.py
```

It uses local HTTP fixtures. Passing does not establish Google worker access,
Sheets delivery, quotas or permissions. Keep real Google delivery disabled until
separately authorized/configured within the $0 budget.

## Current evidence and open gates

2026-10-12 local media tooling: owner-approved CLI2.120.0 prepared Storage1.79.36-r0,
Edge Runtime1.77.4-r0 and Imgproxy3.26.0-r0 in a separate synthetic native stack.
All three archive and manifest SHA256 values were independently matched to the
official pinned catalog. Installed license notices and the official SPDX2.3 assets
are retained privately; this is not an exhaustive dependency/legal certification.
Additional official upstream/distributor Poppler26.05.0 checksums and GPL notices
were verified for the already bundled renderer; it is not shipped in the iOS app.

CLI endpoint metadata alone did not establish safe binding. Eager activation
revealed internal Functions/PostgREST/Storage listeners on all interfaces. Separate
physical launcher copies apply documented `--ip=127.0.0.1`,
`PGRST_SERVER_HOST`/`PGRST_ADMIN_SERVER_HOST` and `SERVER_HOST`/`HOST` settings.
Upstream archives, original launchers and actual binaries remain unchanged.
Lazy activation also timed out while Imgproxy's direct health was healthy;
state-preserving stop/start with `--eager` resolved it. All seven services then
reported healthy; three media health probes and all15 actual current listeners
passed loopback checks. These are isolated-tooling results, not private-object,
hosted or native-player acceptance. Recheck sockets after every service activation.

Source snapshot `737ca4a` includes the local checkpoint and polish work recorded
in [WORKFLOW.md](docs/archive/native/WORKFLOW.md) and subsystem documentation. No acceptance suite
was rerun to author these documents.

| Area | Recorded evidence | Still required |
|---|---|---|
| Native/local backend | Fixture suites and actual local Auth/SDK/SQL workflows recorded | Relevant regressions after source changes |
| Account hosted setup | Owner-confirmed sign-in/UUID comparison; trusted identity/session preflight | Distinct-user signed hosted permission tests |
| Hosted activation | Owner-observed execution; independent16 hosted SQL checks,3 permission denials/2 unverified-role zero-row reads; Data API excludes history | Signed owner/nonmember, admission, delegation/revocation and workflow tests; SQL role probes are not signed API evidence |
| New UI/polish | Simulator builds and model regressions recorded | Both-device dirty navigation, delayed/failed Save, denied-content recovery, accessibility |
| Photos | Synthetic Vision and proposal checks recorded | Representative marked forms and picker/Apply/Cancel interaction |
| Google export | SQL/worker fixtures recorded; actual delivery disabled | Trusted sender/worker access and versioned Google readback |
| Media/scouting | Actual isolated signed storage/validation/review/delivery, native player and two-process retained playback passed (later checkpoint below) | Hosted capacity/worker/signed access, rendered picker/viewer and full app/Auth offline reopening; real Hudl rights |
| Release | Simulator builds and an unsigned archive recorded | Actual lowest supported OS, physical devices, signing, service setup and explicit release approval |

This checkpoint is a dated snapshot. Verify current runtime/schema before new
work; do not replace a pending entry merely because the provider project is open.

## Device acceptance checklist

Use TEST ONLY games, synthetic roster/users and authorized nonproduction targets.
On iPhone/iPad, include portrait/landscape, larger Dynamic Type, VoiceOver and
light/dark appearance. Check keyboard-visible final fields and Save/Back, warning
readability, empty versus loading/error, first permitted action, immediate pending
feedback, duplicate taps, failures and Retry.

Exercise partial forms, Keep editing/explicit discard, background/resume and
approved retained-draft attachment. Confirm authority is not optimistic. Test
revocation and transient reload failure without exposing denied snapshots.
Force termination differs from ordinary backgrounding; do not promise restoration
without observing it. Record slow-network/low-power/physical-device behavior
separately. Existing historical manual checks do not verify newly changed screens.

## Maintenance and safe reporting

Update this entry point when suites, prerequisites or acceptance gates change.
Keep precise private setup/evidence in approved private storage; public reports
contain sanitized revision/environment/scope/outcome only. Commit explicit paths,
preserve personal Xcode staged/working files, and avoid repeating passed checks
unless changes or unresolved concerns warrant it. Documentation completion never
authorizes spending, hosted activation, production migration or release.

## Hosted activation readback — 2026-10-12

The owner reports executing the exact reviewed secured transaction and observing
all four activation results true. That execution evidence is owner-observed.
Independent trusted read-only hosted SQL at source `55b9249` then passed16 checks:
exact nine migration versions/names; metadata RLS with no policies; no PUBLIC or
anon/authenticated history access; RLS on all20 app tables; denied direct client
writes/anonymous reads; expected authenticated read grants; private export
payload fields; client roles without RLS bypass; fixed-search-path definers;
verified owner identity, active membership and exactly one bootstrap audit.
Data API settings independently show only public/graphql_public exposed; history
is excluded. Save remained disabled and no settings changed.

A separate read-only rollback probe produced3 actual permission denials (history
reads by anon/authenticated and anonymous team read). An authenticated role with
empty verified claims saw0 team and membership rows. These are trusted SQL role
probes, not distinct-user signed API tests. No activation/bootstrap was rerun,
accounts/grants changed, local records uploaded or external delivery enabled.
Signed hosted owner/nonmember/admission/delegation/revocation acceptance remains
pending; creating credentials/security-sensitive grants requires human action-time
confirmation. Other ready local work continues under the strict$0 boundary.

At source revision `93cac9a` (2026-10-12), scouting input preparation uses real synthetic native PDF documents in
`ScoutingReportDocumentTests` (8 passed on iPhone17/26.4, final iPad build passed).
At that dated preparation-only checkpoint no report upload/navigation was added; client parsing is not trusted server PDF
validation or malicious-document sanitization. Actual file-provider/picker/UI and
storage/transfer/cost acceptance remain unverified. Original8 local JSON hashes
and both personal working/staged files survived the run unchanged; container
paths may relocate during native tests, so compare device/file identities too.

Independent source review: Standards found one missing tested-revision label,
now repaired; optional sharing of the two bounded file readers is deferred.
Spec found no blocking defect for source-only preparation. A synthetic macOS
PDFKit probe accepted a corrupt compressed stream with one page: parser acceptance
is not comprehensive content/readability validation. This probe is neither an
iOS26.4 check nor provider acceptance. That checkpoint did not implement trusted validation; the later checks below supersede that limitation.

## Integrated private files — 2026-10-12

Source through e7b119e plus native UI09bb6e2. Independent Standards/Spec slice
reviews were repaired and rereviewed. Actual isolated SQL69 checks and signed
Auth/Storage/worker67 checks passed; fixtures use distinct synthetic identities.
The trusted validator passed20 actual native fixtures and the gateway25 checks,
including portrait media, external MP4 reference rejection, malformed PDF rendering
and timeout/process cleanup. The Functions relay passed7 contract tests plus actual
signed PDF lifecycle/hash delivery. These are local checks, not hosted activation.

Native account26, retention5 and file-model7 fixture cases passed across affected
runs. One actual native SDK integration passed interrupted reservation recovery,
new immutable upload, full trusted H264/AAC validation, same-ID metadata revision,
authorized publication, complete hash-verified delivery and AVPlayer ready/time
advancement. Cached reuse avoided another delivery request in the fixture check.
Recreating the retention object alone does not establish app relaunch acceptance.
A separate two-test-host offline playback check passed: distinct process IDs,
same app-relative file/version/hash, player ready/time advancement, zero observed
HTTP in both playback windows. Xcode relocated the data container; this verifies
retained bytes across test processes, not a stable literal absolute path. Full app
startup/Auth/offline UI remains pending.

Native clip preparation also passed5 synthetic macOS fixtures and rejected a
remote input; iOS compilation passed. This does not substitute for actual iOS
picker/codec preparation or real marked-sheet OCR accuracy. All26 audited local
runtime listeners were loopback-only after state-preserving binding repairs.
All8 original local JSON files, temporary identities and personal Xcode bytes/index
entries passed the preservation guard. New synthetic files are test fixtures.

At that checkpoint UI control was blocked by the locked Mac; repeated identical attempts stopped.
New Team/file/player/PDF screens still require rendered iPhone/iPad light/dark,
rotation, large text, VoiceOver, keyboard Save, pending/failure/dirty navigation,
known revocation and full app termination/offline reopening checks. See the private
manual checklist. The previously verified owner activation/bootstrap is not rerun.
Hosted001/002/003 follow-up migrations, signed hosted access, media capacity/worker,
Google delivery, sender, real Hudl rights, branding,26.0/physical/signing/release
acceptance remain separate gates under the strict$0 budget.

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

## Rendered acceptance continuation — source4da97b6,2026-10-12

Current signed isolated POLISH TEST build passed and installed in place on iPhone17
and iPadA16/iOS26.4. Both apps launched; original app/container and test JSON were
preserved. Representative screenshots remain private. No source repair was made:
failed automation transitions do not establish an application defect.

| Acceptance | Result and precise scope |
|---|---|
| Preservation | Passed: both personal working/staged snapshots, unrelated project change,8 original JSON files and temporary identities unchanged from this turn's initial snapshot; prior snapshots retained. |
| Local rendering | Passed: both empty local-games screens; local/shared guidance; maroon/system surfaces; representative light/dark, five text-size increases and settled landscape inspection. These are local forms/details, not whole-app acceptance. |
| iPad Save | Passed: clearly labeled synthetic game, software keyboard visible, Save dismisses and saved details show correct metadata. |
| iPhone form | Passed: semantic Add opens required-opponent/disabled-Save form; large-text native scroll reaches footer with toolbar visible. Typing and enabled Save not verified in this run. |
| Input automation | Failed/unresolved: entry/tab presses do not activate on iPad; Account-tab presses and typing do not take effect on iPhone. Fresh window binding/keyboard forwarding did not resolve it. Native menus/Add/scroll actions worked; no resets or app/container deletion. |
| Remaining device flows | Blocked: warnings/counters, connected Team/Manage team, completion/review/correction/dirty recovery, court/playback, clip/PDF upload/viewing, actual player controls/retention/full-app offline startup, known revocation, VoiceOver and Reduce Motion. Prior model/provider evidence remains separate. |
| Hosted prerequisites | Existing dashboard lists nine baseline migrations; three follow-up versions are unrecorded. Edge Functions shows first-deployment empty state. No distinct synthetic hosted credentials, trusted worker/Google/sender setup or fresh$0 capacity evidence exists in authorized configuration. No activation/bootstrap, grants or deployments changed. |

The proposed separate SQL snippet was rejected because it would persist dashboard
content without explicit approval. The existing migration-history page provided
a safer read-only alternative; no snippet or SQL execution was needed/performed.
Follow-up migration history is not proof of current signed-user permissions.
The local bounded capacity window is expired; no quotas/charges/history were changed.
This does not block local rendering. It must be refreshed only for the isolated
fixture before new file-transfer checks, never treated as hosted cost evidence.

Text-size increases were reversed and appearance restored after captures. Full
app/Auth offline startup remains unverified; two-test-host clip playback is earlier
separate evidence. Actual26.0, physical devices, real marked forms/Hudl rights,
branding/roster, signing/distribution and release remain unverified. Stop repeated
failed automation; the private manual checklist records exact actions/expectations.


## Recovered acceptance and hosted follow-ups — 2026-10-13

Current status PARTIAL. The dated2026-10-12 input failure above is historical;
isolated native XCUITest now performs real interactions without resetting devices
or deleting containers. `scripts/run_native_ui_tests.py` copies the existing project
into ignored private storage and installs only the separate UIAcceptance bundle.
Original project/index files are unchanged. Fixtures are opt-in ignored synthetic
configuration; ordinary app-host setup and rendered UI remain separate. Use explicit
journeys on an already booted simulator. Unconfigured-state checks require the
separate app to be unconfigured; no helper wipes a configured container to achieve it.
Timeout/nonzero results remain failures even when cleanup succeeds. Screenshots,
source hashes, logs and result bundles stay private.

| Evidence | Actual result and limitation |
|---|---|
| Hosted follow-ups | Applied reviewed Hudl/contact/private-file follow-ups and domain-conflict migration13;22 app tables retain RLS, private history ACL/unexposed schema retained, SMS off and hosted capacity disabled. |
| Signed hosted users |45 checks passed with five verified controlled synthetic accounts, including ordinary/outsider/pending denial, bounded grants/revocation, stale revisions, distinct review and corrections. Existing22-table aggregate counts preserved independently; no row-content proof. |
| Domain-conflict repair | Five native regressions failed before repair; six focused conflict/legacy cases passed after.547 affected pgTAP assertions passed in isolated rollback; gateway regression passed.26 function pins/34 changed raises reviewed; actual hosted stale commands now return409. |
| Actual Google formula | Private fixture passes multiple group projection, late older rows, correction isolation,20-digit version preservation and retry without duplicate rows.20 worker protocol tests passed. Automatic OAuth/runtime delivery remains unavailable. |
| Native local entry | iPhone/iPad26.4 new-game keyboard Save/details; paint blank/explicit0/+/-/invalid/clear/save/edit/relaunch; explicit Keep editing/discard retain unsaved/saved values. XXXL text, not maximum accessibility size. |
| Actual local connected UI | Local email/PKCE/GetUser verification and restore; iPhone server-confirmed Team selection, protected Manage team, routine roster, shared/local separation and authored movement. Adaptive play controls inspected after repair. |
| Retained media | Actual local validated/published20-second synthetic clip retained through app-host setup; saved-list/viewer navigation rendered. Full-app cold startup with exact actual backend stopped opens the retained viewer with unknown-rights disclosure; restart retains exact video bytes. This is not native play/pause/scrub acceptance. |
| Remaining automation gaps | Native video Play/timeline absent from the actual hierarchy after bounded attempts. iPhone paired bottom-field Save/relaunch passed; full scoring/table and iPad opponent-field keyboard focus remain open. Do not infer a product defect or repeat unchanged attempts. |
| External/device gates | Hosted worker/capacity, automatic Google export and team-email sender; real forms/Hudl rights, roster/branding; full changed-screen accessibility/Reduce Motion, actual 26.0, hardware, performance and distribution. |

Independent source Standards and Spec reviews report0 actionable findings for the
repair slices. Earlier151 executed/4 skipped broad tests retain their original scope;
unaffected suites were not repeated. The private manual checklist specifies the
remaining user actions and differentiates rendered, model, local and hosted evidence.


### Additional native results and audit limitation — 2026-10-14

Per-case passes: iPhone paired blank/zero/independent-record/bottom-field keyboard
Save/relaunch and sign-out concealment; iPad actual Auth setup; both families'
Scouting/Hudl/accepted-statistics destinations and published PDF open/Close. Actual
local synthetic two-page PDF upload/validation/submission/approval/hash readback
preserves the prior missing operation/history and earlier media digests. iPhone
scroll/zoom/Close passed; iPad scroll/zoom-out passed, zoom-in confirmation pending.
The new `ConnectedScoutingAcceptanceTests` is opt-in, uses actual saved published
bytes and records explicit skips when PDF text is not exposed; a skip is not zoom
acceptance. Screenshot comparison supplements gesture execution.

Game-list contrast audit failed before and after the narrow primary-text repair,
although the repaired text renders darker. Its handler exempts only partially
occluded static content, reveals it and re-audits; visible contrast and description
failures are retained. Do not call the whole accessibility audit green. iPad video
controls likewise remain absent from the actual hierarchy after one independent
attempt; no repeated unchanged attempts or custom player changes are justified.
Settings-based Reduce Motion tests must record/restore the actual initial value;
a killed test needs manual verification/restoration before another attempt.

### Controlled account-switch journey — 2026-10-14

Actual iPad UI sign-out and fresh local email/PKCE verification of a distinct viewer
passed. Its saved library was empty, the former actor's clip title was concealed,
and server-confirmed membership did not expose Manage team. Explicit Keep created
one new actor-scoped copy; the former actor's exact clip bytes were unchanged.
Viewer-only signed removal preserved the owner, older memberships/grants and all
older audit-row digests. The first rendered denial attempt stopped before the
rights request because a duplicate iPad tab control left Account selected; it is
not denial acceptance. The bounded retest selected the inner native control, confirmed selection and
passed actual request/denial/title concealment. Auth-session revocation is separate from this membership test.

Direct iPhone entry verified live lower-bound/exact mismatch, incomplete-state banner
removal, derived rebounds and explicit0. Desktop relock blocked the later Save;
no persistence claim is made from that buffer. Maximum-text/dark setting commands
alone did not visibly change its captured screen and are not layout acceptance.

Actual subsequent viewer sign-out and original synthetic-owner PKCE/GetUser restore
passed. The restored owner's retained-title case passed even though the same bundle's
maximum-text rotation case failed; outcomes are retained per case. Actual dark/max
rendering is confirmed by screenshot, but control reachability initially failed
because the helper scrolled the sidebar. The corrected detail-scroll adapter passed dark/max portrait reachability. Both
captures were still portrait; a subsequent actual-shape assertion failed820×1180.
Rotation remains unverified despite a successful orientation command. The test
records/restores the initial orientation and cannot silently credit rotation.

Final continuation evidence: maximum accessibility text/dark iPad play-control
reachability is a portrait-only pass. The stricter rotation check failed because
its window remained820×1180; no unchanged retry or app defect inference. Both
simulators' light/large settings were restored and read back. Standards/Spec reviews
resolved their findings; private screenshots/failures and current manual checklist
remain retained. Physical testing remains owner-deferred; full acceptance PARTIAL.

## Native design/readiness continuation — 2026-10-14

The full isolated model run executed 168 tests, 7 skipped, 0 failed; five backup
checks cover identities, optional/zero round-trip, private-file exclusion, corrupt
store failure and duplicate/invalid games. File-protection tests cover new saves
and unchanged legacy bytes; physical protection assertion skips on Simulator.
Final existing-project simulator build passed. No unchanged hosted bootstrap,
RLS/Retry or full model suite was repeated to manufacture new evidence.

Actual UI cases passed independently of other failures in mixed bundles: phone
scoring/two-player table/save/relaunch; pad shared game keyboard Save/completion;
phone drawing/recovery and actual Reduce Motion; both saved-record presentation;
pad guide/export native Cancel returning to guide. Explicit local export file
creation at a chosen destination remains unverified; Cancel is not a saved export.

Maximum-text phone reached15 fields and saved with software keyboard visible;
receipt plus cold storage readback preserved explicit0 and missing values. Final
maximum-text UI reopening/short-footer recapture was interrupted (exit-15; incomplete
xcresult), not passed. Actual landscape/VoiceOver/physical26.0 remain pending.
Date native contrast audit still fails despite a measured7.46:1 opaque crop; repaired
light Scoring header now measures18.82:1. This is not whole-app contrast certification.
Photo Cancel/Apply and repeatable native AVKit controls remain bounded automation
gaps; observed tablet playback/Pause/scrub is a subset, not a full repeatable pass.
Private screenshots, result logs, source fingerprints and precise owner checklist
are retained outside the public repository. Original records/identities unchanged.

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


## Approved native game ledger —2026-10-16: PARTIAL

Acceptance follow-up to f294c61. Installed isolated app: **TeamStats UI TEST**,
bundle `com.narayanlekhi.TeamStats.UIAcceptance`, version1.0(1), minimum26.0.
The final universal simulator binary supports both device families; installed and
launched on iPhone17 / iPad(A16), both26.4. This is not actual26.0 runtime evidence.

Rendered defects repaired: insufficient maximum-text iPad roster space, oversized
derived headings, and a phone Review photo label fragmented into character-sized
lines. Native page sizing, scaled caption headings and relocated swipe guidance
recover space. A native adaptive label uses the photo symbol when the full action
label cannot fit; its complete player-specific accessibility name and minimum
44-point target remain. No font cap, custom app gestures, data/validation change,
dependency or redesign. Standards0 open findings; Spec0. A missing post-tap saved
receipt assertion in the landscape test was corrected; that test is not accepted.

| Check | Actual result |
|---|---|
| Final build |Universal simulator build/install/launch passed. Both devices ran the same final repaired app binary. |
| Final iPhone, dark, maximum text |2 cases passed: keyboard-visible contradictory draft Save with actual receipt (119.913s); all5 player identities traversed through their jerseys and fully visible adaptive actions (324.031s). Before/lower captures inspected. Tall names require vertical scrolling. |
| Final iPad, light, maximum-text roster |Passed all5 identities and lower actions (130.530s). Captures show wrapped names/jerseys and fitting photo icons through player5. |
| Final iPad keyboard |Normal-font coordinate Save tap dismissed the floating number pad but produced no saved receipt; case failed (29.178s). Maximum-text case stopped at notice AX-hittability (59.924s), before Save. Screenshots show the notice/Save visibly in bounds; visibility is not successful activation. No further retries or app keyboard workaround. |
| Final column access |Not accepted. Phone bounded pans reached Free throws made; the final numeric field remained outside the viewport. Alternate replay hit its300s limit. Final iPad journey stopped at the initial Save check. All numeric/derived columns, far-right edit and reopen still need the manual check below. |
| Latest full scoring journey, before final adaptive-label repair |Phone passed partial/exact checks, appearance/removal, two-player disclosure, mode-shared unsaved edits, counter1→0, negative blocking, draft Save and relaunch (243.477s). Not relabeled as a final-build replay after the last repair. Final phone maximum-text Save independently confirms discrepant drafts remain saveable. |
| Shared entry |Earlier actual local-service iPad capture showed calm Check scoring with points4/threes7→at least21. Phone alternate stopped reaching Threes made. Shared mode switching and server Save remain unverified for this slice; no hosted pass inferred. |
| Rotation |Simulator bezel rotated but content stayed sideways portrait; native Settings reproduced it. No settled landscape or app-specific defect inferred. Portrait restored. |
| VoiceOver |Unavailable in the installed Simulator/accessibility API. Actual iOS screen-reader acceptance requires an authorized unlocked physical device, previously deferred. AX labels are not a VoiceOver pass. |
| Reduce Motion |Desktop and alternate native Settings interaction did not enable it; switch remained0. No On-state app pass. Unchanged attempts stopped. |
| Horizontal indicator |Axis-specific suppression retained. Still captures after panning and sampled retained pre-adaptive-repair video frames show no bar. Final-build absence during active panning remains manual; native video capture failed with SimRenderServer code2. |
| Earlier model/storage checks |8 executed,1 simulator file-protection skip,0 failures. Not repeated: storage, arithmetic and missingness logic did not change. |
| Preservation |174 original JSON-file hashes, stable temporary identities, protected Xcode working bytes/index entries unchanged. Original apps never reset/uninstalled. Current personal UI-state bytes and older snapshots retained; no guessed restoration. |

Private results, recordings, screenshots, source fingerprints and preservation
snapshots remain ignored under `.scratch/`. Final affected phone evidence is the
044916657743Z run; final iPad evidence uses that same universal binary. Final phone
dark / iPad light captures were inspected; other appearance/rotation combinations
are not final-build passes. Phone light appearance and iPad connected-hardware-
keyboard behavior were restored. No bootstrap repeat, original upload, backend
activation, dependency or paid action. Local/shared separation and current-authority checks are unchanged.

### Two-check diagnosis —2026-10-16 (baseline c1ada8d)

Both original failures are resolved. The scoped changes are in BoxScore.swift
(saved-status presentation only) and LocalAcceptanceTests.swift. No storage,
validation, identity, authority or notice-activation behavior changed.

- **iPad floating keypad:** `PopoverDismissRegion` consumes the first outside tap
  at Save. It dismisses the system popup, retaining0 and Unsaved changes; it does
  not invoke Save. Explicit Save afterward produces the receipt, enables Done
  and survives cold launch. The adapter now dismisses the popup deliberately
  before testing Save, never treating dismissal as success or blindly retrying
  a write. The destination-specific probe skips iPhone rather than requiring an
  iPad-only popup there.
- **Maximum-text Check scoring:** a tap-point assertion was inappropriate as the
  sole static-text readability check, especially behind a modal keypad. Acceptance
  now checks full accessible labels, overlapping visible bands below the navigation
  overlay and actual screenshots. Failed reset gestures previously began under
  that overlay; corrected gestures stop if they make no progress.
- **Additional demonstrated phone defect:** after Save, the long two-line receipt
  compressed the visible header to about35 points, clipping enlarged glyphs.
  The visible receipt is now “Saved locally”; its full “Draft saved on this device.”
  accessibility label remains. Before/after native replay failed/passed respectively.
  Inspected final bands show every complete enlarged glyph line, including the
  entire title, explanation, player and partial lower bound4→at least21. Nothing
  became tappable, urgent, modal or blocking.
- **Horizontal columns:** the adapter anchors to the active editor header rather
  than a background viewer/short label. Offscreen static heading hit testing threw
  an invalid-activation-point error; static traversal now uses geometry plus
  inspected captures. Numeric inputs still require actual hittability. Both devices
  reached/edited the last free-throw-miss field, saved0, cold-reopened0, and reached
  readable Total rebounds and Points check. The app's native scroll code is unchanged.

Final repaired-build evidence (actual26.4, minimum target26.0):

| Device | Focused journey | Result |
| --- | --- | --- |
| iPhone17 | Maximum text: visible keyboard and confirmed keyboard-closed full notice traversal, editing/Save, saved/reopened4/7 | PASS188.001s |
| iPhone17 | Final numeric0, Save/receipt, relaunch0 and derived columns | PASS152.418s |
| iPad(A16) | Maximum text: full notice after popup dismissal and after keyboard Done, editing/Save, saved/reopened4/7 | PASS95.514s |
| iPad(A16) | Final numeric0, Save/receipt, relaunch0 and derived columns | PASS99.610s |
| iPad(A16) | Floating-keypad first-tap dismissal preserves0, explicit Save, cold reopening0 | PASS37.109s |

Final build commands passed; five final focused journeys passed, no failures/skips.
Screenshots and private QA crop indexes were inspected; originals remain unchanged.
iPad popup dismissal hides numeric keys while retaining focus/toolbar: it is not
claimed as full traversal through an open modal keypad. Phone full traversal with
visible keys was verified. Current captures use light appearance; earlier dark,
rotation/shared/Reduce Motion evidence is not relabeled as final-build execution.

Installed: **TeamStats UI TEST1.0(1)**, isolated bundle
`com.narayanlekhi.TeamStats.UIAcceptance`, iPhone/iPad26.4. Both installed builds'
app-code fingerprints match; executable signing bytes may differ. Private source
fingerprints tie the repair to this commit. Result bundles are retained under
`.scratch/teamstats-native-two-checks-20261016/`.

Direct JSON readback confirms unique game/player keys after repeated Save/edit,
reopened4/7 and explicit0, and unchanged pre-existing isolated games/scores and
other existing draft stores. All174 original JSON hashes, temporary identities,
and protected Xcode working/index entries are preserved. The current personal
UI state differed by2 bytes from the retained older snapshot at task entry; both
versions were retained without guessed restoration, with no further task drift.
iPad hardware-keyboard connection restored. No reset, uninstall, original upload,
provider activation, dependency or paid action.

The final strict signature check diagnosed a stale Assets.car seal from the
preceding phone build after the incremental destination switch. The generated
artifact was retained, then re-signed locally with existing metadata. App code,
assets and other resources stayed identical; both isolated installations passed
strict signature verification and launch, with all saved JSON bytes unchanged.
This packaging repair does not relabel unrelated UI checks as passed.
Independent final reviews: Standards0 remaining findings; Spec0.

### Supported accessibility testing options

Installed Xcode26.4/Simulator26.4 menus have no VoiceOver toggle and installed
XCTest headers expose no VoiceOver controller. Accessibility Inspector is installed;
its target menu and navigation/speak controls were inspected. Apple documents
[Simulator reading-order inspection and spoken descriptions](https://developer.apple.com/documentation/accessibility/inspecting-the-accessibility-of-screens).
These and XCTest accessibility exposure are useful partial evidence, not actual
VoiceOver gestures, focus recovery or announcement acceptance. Apple's
[assistive-technology guide](https://developer.apple.com/documentation/accessibility/performing-accessibility-testing-for-your-app)
describes physical VoiceOver testing; newer toolchains may add Simulator support,
so hardware is not asserted as a universal prerequisite. No toolchain download or
system VoiceOver activation was attempted in this bounded task.

### Remaining manual checks at6713efe

The later remaining-native-acceptance checkpoint below supersedes this checklist.

Use only **TeamStats UI TEST** and clearly labeled TEST ONLY games. Preserve the
original app/data; do not reset or uninstall anything to recover automation.

1. Rotate native Settings first and confirm content settles in landscape. Then
   rotate the test app on each device: inspect header, notice/disclosure, both
   modes, columns and keyboard Save; return to portrait. Sideways portrait is not
   a pass. Check the hidden horizontal indicator while actively panning; current
   captures/source establish the modifier and reachable columns, not every frame.
2. With actual isolated local services and the verified synthetic account, open
   the dedicated TEST ONLY shared scoring game → Player box scores. Enter
   points4/threes made7, other makes blank: expect at least21. Switch modes,
   confirm4/7 remain and require server Save confirmation. Do not complete/publish.
3. Turn Reduce Motion ON and visibly confirm it; repeat entry navigation,
   counters, scrolling and Save. Expect usable native controls. Restore the
   previous setting afterward.
4. Use a supported VoiceOver-capable Simulator/toolchain or separately authorized
   physical test build for actual screen-reader acceptance: player/stat/value
   labels, missing versus zero, counter bounds, reading order and disclosure.
   Editing must retain focus without repeated notice announcements; discrepancies
   stay saveable. Inspector speech alone does not pass this check.

Actual26.0 and physical-device testing remain deferred. No release-readiness claim.

## Remaining native acceptance —2026-10-16, app source6713efe

**PARTIAL: this UI slice is not fully accepted within the tested Simulator scope.**
No application source changed. The closed floating-keypad Save and maximum-text
notice checks were not reopened. Only native acceptance adapters and evidence changed.

Installed on iPhone17 and iPad(A16): **TeamStats UI TEST1.0(1)**,
`com.narayanlekhi.TeamStats.UIAcceptance`, minimum26.0, actual runtime26.4;
Xcode26.4 build17E192. Both installed signatures verify strictly. Private fingerprints
confirm application source matches6713efe, including the earlier saved-receipt repair.

| Remaining check | Final evidence | Acceptance |
| --- | --- | --- |
| Actual rotation, both devices | Settings retained portrait402×874 on phone and820×1180 on iPad after landscape requests; native request reported orientation3. Desktop menu/toolbar rotated the iPad bezel while content stayed sideways. An additional awake iPad preflight still refused landscape. | BLOCKED; app landscape checks skipped, underlying system cause unknown |
| Shared entry, iPad | Actual signed local-service account/membership, individual4/7 lower-bound notice, shared unsaved mode switch and server-confirmed draft Save passed. Stored draft has one unique game/player record, revision2, points4/threesMade7, no published version. Captures inspected. | PASS, local integration only |
| Shared entry, iPhone | Native queries lost a virtualized field snapshot. After unlock, desktop AX controls and keyboard mode switching reached the actual signed local editor. Points4→5 updated the lower-bound notice immediately; roster mode retained5, decrement restored4, and Save received server confirmation. Reopening retained4/7; direct readback confirms one draft record, revision3, no publication. | PASS, local integration only |
| Reduce Motion, iPhone | Real Settings On captured; counters, vertical scrolling, both entry modes, far-right field, keyboard Save and saved-ledger expansion passed. Original Off restored in teardown and independently read back. Captures inspected. | PASS for functional On-state usability |
| Reduce Motion, iPad | Native On-state counters, vertical scrolling and first Save passed before event/query failures. After unlock, desktop individual/table counters0→1→0, both Saves, reopening and saved-details disclosure passed on the existing synthetic draft. Full rightward traversal did not respond to desktop scroll/drag; no unchanged retries. Original Off restored and independently read back. | PARTIAL; functional checks passed, full On-state pan remains open |
| Transition-motion observation | Absolute output paths fixed capture: private movies from both devices were decoded and sampled at100ms. Settings On, editor presentation, mode changes and disclosure endpoints were inspected. Captures include intermediate transitions and do not establish acceptable timing or a clean comparison with Off; Mac locked again before further capability inspection. | PARTIAL; capture works, temporal acceptance remains open |
| Actual screen reader | Installed Simulator Accessibility settings omit VoiceOver; installed XCTest headers expose no VoiceOver controller. Earlier menu/Inspector capability inspection remains applicable to this unchanged toolchain. | BLOCKED; no actual VoiceOver interaction performed |

The two demonstrated test defects were corrected: shared navigation now waits for
its asynchronously inserted entry link before scrolling, and Reduce Motion
restoration runs in XCTest teardown. A native event-synthesis abort bypassed the
previous Swift defer; the final failed iPad probe demonstrably ran the new cleanup.
No product defect was established, so no persistence, layout, authority or
completion behavior was changed. Draft discrepancies remain saveable; the shared
game stayed draft-only, without completion, submission or publication.

The owner unlocked the Mac and desktop controls recovered, closing the phone shared
journey and extending iPad motion evidence. The native bridge still lost system
snapshots; its interrupted post-unlock replay is not a pass. Exposed AX Scroll Down
and standard keyboard mode switching provided supported alternatives to unreliable
coordinate actions. Desktop horizontal scroll/drag did not establish full traversal.
The Mac subsequently locked again; further desktop attempts stopped. Retained
power logs show sleep/wake cycles; temporary process-scoped wake assertions did not
establish full recovery and have ended. Durations affected by this environment are
not performance evidence. The earlier relative-path recording errors are superseded
by successful absolute-path captures, not an ongoing recorder outage.
Selected phone motion and iPad shared tests passed individually; mixed commands
also contain failures/skips and are **not** reported as a green overall suite.

Independent final reviews: Standards0 documented breaches/actionable smells; Spec0.
Final native builds passed. Private result bundles, captures, source/signature
receipts and data readbacks are under
`.scratch/teamstats-native-remaining-20261016/`. All174 original JSON hashes,
temporary identities and three protected Xcode working/index entries are preserved.
The personal UI-state file already differed from the previous task at entry;
current bytes and older snapshots were retained, with no further task drift.
Known older isolated rows and independent possession/paint stores remain unchanged.
Full available local-server readback shows only the dedicated synthetic draft
updates and appended audit events; original grants, memberships and audit rows
remain intact. Three export tables correctly denied direct reads rather than being
reported empty. No original app reset/uninstall, automatic upload, provider
activation, physical-device work, dependency or paid action occurred.

### Exact remaining prerequisites and checks

1. Unlock the Mac again and keep it awake for desktop Simulator control. Diagnose system
   rotation first: confirm the existing Simulator's rotation-lock control and that
   Settings itself settles into landscape. Preserve apps/containers; do not reset
   anything. Only then inspect actual app geometry, game header/viewer, both entry
   modes, vertical/horizontal scrolling and keyboard Save on each device; return
   to portrait. The active-pan hidden-indicator observation remains unverified.
2. On the isolated iPad, record Reduce Motion's current setting and enable it. In
   the existing TEST ONLY motion ledger's roster table, pan to Free throws missed,
   Total rebounds and Points check, then back. Confirm labels/controls and Save stay
   reachable without a visible horizontal indicator. Counters, Save and viewer
   disclosure already passed; do not repeat them without new evidence. Inspect the
   actual navigation/presentation/mode/disclosure transitions on both device families,
   checking Simulator animation options before attributing timing to the app.
   Restore the recorded setting. Both settings are currently restored to Off.
3. Actual VoiceOver needs a supported screen-reader-capable Simulator/toolchain,
   or separately authorized device work outside this task. Test real focus/order,
   labels/values, missing versus zero, editing/disclosure and Save announcements.
   [Inspector reading order and spoken descriptions](https://developer.apple.com/documentation/accessibility/inspecting-the-accessibility-of-screens)
   are separate evidence, not VoiceOver gesture/focus acceptance. No universal
   hardware-only claim is made.

Provider limits remain separate: shared rendered evidence here uses actual isolated
local services; hosted UI/provider delivery is not accepted by it. Hosted media
capacity/worker, Google export and email/SMS prerequisites are unchanged, with no
activation. Physical-device work remains deferred. Actual iOS/iPadOS26.0 remains
unverified (installed iOS runtimes are18.6 and26.4). No release-readiness claim.

## UI gates and reliability preparation —2026-10-16, baseline c55063b

**UI acceptance remains PARTIAL.** One operator inspected Simulator's current
system Settings/Motion and Features menu before TeamStats. Reduce Motion remained
Off. Features exposes no VoiceOver option. Menu dismissal did not take effect,
subsequent elements were stale (`-10005`), and a supported screenshot returned
unavailable. Unchanged control attempts stopped. No new landscape, iPad far-right
On-state pan or transition-timing pass is claimed. The exact three-item checklist
above remains open; prior accepted shared/Save/maximum-text checks were not repeated.
Inspector/AX evidence is separate from actual VoiceOver. Physical and actual26.0
remain deferred; hosted/provider prerequisites are unchanged.

[RECOVERY.md](RECOVERY.md) inventories all four draft stores, authoritative
tables/history/permissions, Auth boundaries, separate object bytes and private
configuration/secret references. It records owner TODOs and nondestructive release
rollback/forward-fix boundaries. No real records or existing database were exported.

| Evidence | Actual result | Limit |
| --- | --- | --- |
| Native recovery build/tests | Red: restore unavailable; green/final:8 tests,0 failures. Hand-authored backup reopened through all four actual loaders, preserving metadata/IDs/relationships, nil/zero and unanswered turnover. Unsupported/corrupt/orphan/duplicate/negative/occupied/symlink cases refused without a published partial directory. | Separate `com.narayanlekhi.TeamStats.RecoveryAcceptance` host on iOS26.4; no in-app importer or original-container installation. UI acceptance app remains the earlier6713efe artifact. |
| Object-byte recovery tests | Red then green;5 tests passed, including interruption/no complete receipt, wrong/missing bytes, key/path/symlink checks and no overwrite. | Filesystem synthetic bytes, not hosted Storage service or valid PDF/video recovery. |
| Actual synthetic database round trip | PostgreSQL17;13 migrations applied before backup, custom pg_dump restored to a second new database without reseeding. All30 fixture tables/policies/effective ACLs, RLS and function-security properties matched; allowed/denied access, immutable data, queued outbox and identity/missing-value assertions passed. | Auth/Storage platform stand-ins; no real login/JWT/provider recovery. No outbound worker started. |
| Post-restore regressions |343 existing pgTAP checks passed: access81, stats136, draft recovery37, administrator identities20, private files69. Rollback-only suites left restored rows/security unchanged. | Actual local PostgreSQL policy behavior; not hosted or signed Auth-service acceptance. |
| Portable CI commands locally | Export20 passed; gateway25 ran,1 skipped because platform hard resource limits are unavailable; relay8 passed; recovery5 passed. | Full native media tests need their configured validator/renderer/fixtures. An initial broad unconfigured discovery failed; it is not reported green or included in portable CI. |
| CI configuration | No earlier local/remote workflow. YAML parsed; public-only standard Linux runner, read-only token, pinned official action/image, no secret/cache/artifact/deploy or privileged PR trigger. Public visibility/Actions enablement and current public-runner $0 policy verified. | Configuration and local checks are distinct from the actual remote run recorded below. Native CI deferred until toolchain availability is established. |

The stronger ACL check initially distinguished explicit owner-only ACL arrays from
equivalent PostgreSQL defaults; it now resolves defaults before comparison and
retains real permission-denial assertions. pgTAP exposed missing stand-in Auth
fields/helper-schema usage; only the synthetic platform fixture was corrected.
No production app permissions or RLS were weakened to pass a test. Failed artifacts
and newly created drill databases were retained; none was reset or dropped.

Final native builds use the reviewed UI with only the offline backup helper changed;
UI/navigation source is unchanged. Protected Xcode working/index entries and174
original JSON hashes are checked separately. Private evidence lives under the
ignored `.scratch/teamstats-reliability-20261016/`. Synthetic restoration is not an
operational backup, encrypted destination, hosted disaster-recovery proof or release
readiness. Owner destination/retention/RPO/RTO/reporting decisions remain open.

### Reviewed push and actual remote CI

Independent reviews of c55063b...7d1090e returned Standards:0 documented breaches/
0 actionable smells; Spec:0 actionable findings. Commit7d1090e was pushed to
`codex/teamstats-completion` and remote HEAD verified. The actual
[GitHub Actions run38990992635](https://github.com/nanu731/rps-bball-app/actions/runs/38990992635)
on that source completed successfully: export20, gateway25(1skip), recovery5 and
relay8;13 migrations plus actual synthetic database backup/restore, permission
assertions and separate object-byte recovery passed in the pinned container.
This is actual CI execution, not YAML-only evidence. The343-check post-restore
pgTAP suite and native8 checks were local, not this job. No deployment, provider
activation, managed Auth/Storage recovery or completed UI acceptance is implied.

## Bounded network/session/abuse pass —2026-10-16, baseline b5a0d6c

No unchanged Simulator UI probes repeated. Actual landscape, iPad motion traversal/
transitions and actual VoiceOver stay open. Recovery/CI infrastructure was reused.

| Evidence | Result and scope | Limit |
| --- | --- | --- |
| Native build/regressions | Isolated NetworkAcceptance host on26.4:117 tests passed across AccountHTTP, Account, administration, connected statistics, plays, media and private files. | Synthetic URLProtocol/provider replies, not hosted Auth/device acceptance. Final117-test run also covers every pinned SDK retry status through the account seam. |
| Red→green signals | Lost OTP reply and HTTP503/520 each reproduced2sends; fixed to1. Token-provider refresh denial initially retained authority; now clears it. Server-Date Retry-After case reproduced early retry; fixed. Slow continuous provider/export bodies exceeded intended budget; now stop. | Tests distinguish typed unavailable/denial from false success; no claim that cancelled writes rolled back. |
| Native session cases | Expired credentials rotate; concurrent requests share1refresh; rotated credential persists. Reused refresh/403 conceal context/offline authority. Prior account client gets denied anonymous fallback; cancelled verification publishes no late sign-in. Existing lost-write/draft recovery tests passed. | SDK shared refresh cancellation can await its bounded flight. No immediate waiter-return or exhaustive racing-device guarantee. |
| Worker/relay/TLS | Gateway28 tests passed(1platform resource-limit skip); export21 passed; relay10 passed; actual synthetic trusted-localhost TLS1 passed. Existing recovery5 passed. | Loopback/external-provider fixtures. TLS fixture uses existing OpenSSL only; actual Google/hosted transport remains disabled. |
| SQL |14migrations applied only to new synthetic source/restored DBs;31table/security snapshot equality and new rollback-only admission assertions passed. Existing343 post-restore checks passed. New isolated clone admitted exactly30of40 parallel calls, persisted denial across connections, isolated another actor and preserved unrelated rows/security. | SQL synthetic claims, not signed hosted enforcement. No existing Auth database/schema or hosted migration activation. |
| Actual isolated Authv2.197.0 | Fresh synthetic confirmed accounts, no email/SMS: sign-in, credential rotation, concurrent reuse, old-grandparent rejection after10s, explicit recovery and sign-out/refresh rejection passed. Additional11s after rejected reuse produced child denial. | Strict immediate family-lockout assertion failed: child refresh initially returned200. Both receipts retained; running rotation=true/reuse10 verified. No signing-key rotation; actual access-token expiry unverified because no signing secret exported. |
| CI | Same public-only/read-token/pinned no-deploy workflow extended with TLS and concurrent admission checks. Local commands pass; no deployment or provider credentials. | Actual reviewed-source CI run38994907823 passed, recorded below; local/native/actual Auth evidence is separate from CI. |

NETWORK.md owns exact request/deadline/retry/uncertainty contracts and remaining
Auth/ingress/direct-RPC/cost activation gates. Admission precedes worker body reads,
not relay buffering. Accepted-socket90s is not whole-worker cancellation; work may
commit after a client/relay disconnect. Historical failed probes/receipts remain in
ignored .scratch/teamstats-network-20261016; they are not reported as green.

App test host: `com.narayanlekhi.TeamStats.NetworkAcceptance`,1.0(1). The existing
UIAcceptance artifact remains UI source6713efe and was not replaced. Physical
devices/actual26.0/hosted recovery/release remain unaccepted. Protected Xcode working/
index entries, original JSON/temporary identities and retained files are preserved.

### Final reviewed source and remote execution

Source7bc8811: final native build/117 tests passed, including every pinned SDK Auth
retry-status response through the account seam. Independent Standards:0 breaches/
actionable smells; Spec:0 actionable findings. Reviewed source pushed and remote
HEAD verified. [Actual CI run38994907823](https://github.com/nanu731/rps-bball-app/actions/runs/38994907823)
passed export21, gateway28(1skip), TLS1, recovery5, relay10 and the14-migration
synthetic database/object restore plus concurrent admission30of40 checks. No
private fixtures/artifacts or provider credentials were published. The343 SQL and
117 native tests are local evidence; actual Auth timing probes are separate.

Final preservation checks retain3protected Xcode working/index entries and174
original JSON hashes unchanged; no retained media or original app container was
changed. NetworkAcceptance1.0(1) uses7bc8811 source; UIAcceptance remains6713efe.

## Bounded performance pass —2026-10-16, baseline1f3b7f3

See PERFORMANCE.md for fixture sizes, individual query evidence, sample counts,
first/warm separation and timing variability. Private diagnostics remain ignored.

- Final affected native build/regressions:24ConnectedStatistics +10PrivateFiles
  passed. Game-scoped request regression first failed against the old broad query;
  fixed tests cover eight relevant records and101 across two pages. File tests
  preserve exact1/10MiB bytes and retained reuse without a second delivery.
- Private measurement suite38 total executions passed (34 regressions/four
  measurement cases); a separate completed original-loop baseline and final memory/
  storage observations passed. An earlier deliberately interrupted slow baseline
  remains archived, not a passing suite. No flaky time threshold was added to CI.
- Actual new isolated Postgres/PostgREST:30-game season plus synthetic recovery
  baseline;60SQL plans and actual API plans retained. Scoped corrections return the
  same eight records/deny anonymous reads, reducing three response bodies99,114B
  to one3,790B. No real Auth proof is inferred from stand-in claims.
- Structured executor-only file repair: comparable sampled1MiB warm median17.818s
  before/0.330s after (three/four samples); uninstrumented repaired warm0.102s.
  Size, cancellation, integrity, denial and no automatic retry contracts unchanged.
- Actual isolated process launch/readiness check passed, five measured responsive
  frame values2.573–18.019s,64.3%relative deviation. It is an unstable Debug Simulator
  observation, not an accepted startup baseline or a source-defect diagnosis.

App: isolated `com.narayanlekhi.TeamStats.PerformanceAcceptance`,1.0(1), iPhone17/
26.4. Only this new app receives labeled synthetic local season records. Original
UIAcceptance remains6713efe. Original records/temporary identities, retained files
and all three protected working/index entries are preserved. No reset/uninstall.

No hosted performance, release-build/physical-device/actual26.0 or real-form memory
acceptance. Actual landscape, iPad Reduce Motion traversal/transitions and actual
VoiceOver stay open without repeated probes. Auth's failed immediate family-lockout
assertion and passed extra-grace rejection remain distinct. Migration14, hosted file/
Google delivery and dependent services remain disabled. Recovery owner policy and
hosted disaster recovery remain TODOs. No monitoring/scheduler/release work included.

### Reviewed source and actual CI

Performance source12a5bc6 was pushed and remote HEAD verified. Actual
[CI run38997258805](https://github.com/nanu731/rps-bball-app/actions/runs/38997258805)
passed the existing pinned, public-only no-deploy worker/relay/recovery and
14-migration synthetic restore/concurrent-admission checks. Native34 and private
performance measurements were local, not that Linux job. Independent final
Standards0/Spec0 actionable findings. Canonical PerformanceAcceptance1.0(1)
source matches12a5bc6; original UIAcceptance remains6713efe. Protected3working/
index entries and174original JSON hashes remain unchanged. No hosted activation
or release acceptance is implied.

## Bounded operational diagnostics —2026-10-16, baseline623d2ca

OPERATIONS.md defines safe envelopes, inspection, volatile/output bounds, passive
worker availability and incident handling. No provider, support export/interface,
crash service, alerts, scheduler or security-audit changes were added.

- Integrated isolated native build/83tests passed. After review caught a transport
  classification gap, a new real retrieve403/lost-upload503 test first failed;
  typed classification was corrected and the final affected build/17tests passed
  (12PrivateFiles,5Diagnostics). The unchanged Auth/account/shared suites passed
  in the integrated run. No original application/container was installed over.
- Actual native unified log inspection found62 closed JSON envelopes in this
  task's captured window. Formatter, hostile-content exclusion, account-generation
  reset, cancellation, buffer/TTL/emission caps, concurrency, sink/storage failures
  and an actual successful draft save with a blocked/failing diagnostic sink passed.
  OS metadata and platform retention are separate from the safe message envelope.
- Five synthetic Debug Simulator samples of10,000 validation events: baseline
  6.66–6.84ms, instrumented88.49–99.16ms (roughly8–9microseconds added/event).
  A1000-event concurrent burst with a blocked sink took12.72ms. These are local
  samples, not production percentiles or proof of every device's performance.
- Python diagnostics6tests passed: actual stderr/CLI envelopes, bounded growth,
  cancellation/fail-open export, blocked sink, disabled/missing prerequisites,
  recent failure versus stale observations. The readiness invalid-request masking
  regression failed before the correction and passed afterward. A1000-event
  blocked-sink burst took12.9ms in one local sample.
- Actual synthetic loopback HTTP health/output and lost-admission downstream status
  passed. The earlier full gateway run28tests passed(1opt-in validator skip); a
  final local rerun retained2process-cleanup errors: macOS returned PermissionError
  for killpg(group,0) in existing monitor-failure tests. This is a local execution
  limitation, not a passing final full suite or evidence to change parser policy.
  Remote Linux execution is recorded separately after push.

Isolated installed test app: com.narayanlekhi.TeamStats.DiagnosticsAcceptance,
1.0(1), iPhone17/iOS26.4/Xcode26.4. Original UIAcceptance remains source6713efe.
No UI acceptance gate was retested or closed. Protected3working/index entries and
174original JSON hashes are unchanged; retained files/temporary identities preserved.
Both local Auth reuse findings, source-only migration14, disabled hosted delivery,
backup-policy/hosted-recovery, physical/actual26.0 and remaining UI/VoiceOver gates
remain open. Final Standards0/Spec0 actionable findings. CI evidence follows.

Existing local regressions on final source: export21, deadline1, recovery5 and
relay10 passed. Installed DiagnosticsAcceptance executable matches the final
tested build; all copied Swift source/test bytes match the checkout.

### Reviewed source and actual CI

Diagnostics source266ac77 was pushed and remote HEAD verified. Actual
[CI run38999837943](https://github.com/nanu731/rps-bball-app/actions/runs/38999837943)
passed: Linux export21, gateway28(1skip), deadline1, diagnostics6, recovery5,
relay10 and fresh14-migration synthetic database/object restore plus concurrent
admission30of40. The two macOS cleanup permission errors remain recorded above;
the Linux run passed those existing checks. Native83+final17 and overhead/system-log
inspection are local evidence, separate from this job. Independent final
Standards0/Spec0 findings. Installed DiagnosticsAcceptance1.0(1) matches266ac77;
original UIAcceptance6713efe and all protected3working/index+174JSON unchanged.
No hosted monitoring, crash reporting, alerts, provider activation or release
acceptance is inferred. Final documentation checkpoint does not change app source.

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

[READINESS.md](docs/archive/native/READINESS.md) is the consolidated remaining-work list. Scheduler
activation and real Google delivery remain disabled. Migration14/15 were not
applied to existing application/hosted databases; bootstrap untouched. Auth's
immediate reuse-lockout failure and extra-grace rejection pass remain distinct.
UI landscape/iPad Reduce Motion/VoiceOver, physical/actual26.0, hosted recovery,
provider/budget and owner policy/content/release gates remain open. Native source
unchanged; no native build or Simulator probe repeated. Final preservation and
actual remote CI receipts are recorded after the scoped push.

### CI-exposed shutdown repair

Sourcebacb567's first actual [CI run39004159248](https://github.com/nanu731/rps-bball-app/actions/runs/39004159248)
failed after export21/scheduler7 had passed: a diagnostic daemon held Python's
buffered stderr lock at interpreter shutdown (exit134). An isolated local subprocess
reproduced the same abort(-6) with a blocked buffered output. The default sink now
writes its closed JSON envelope directly to descriptor2; it retains the existing
queue/emission bounds and fail-open behavior. Final diagnostics7 and worker28 local
tests pass, including actual emitted-output inspection and bounded shutdown-fixture
synchronization. This repairs a demonstrated termination defect, not a monitoring
activation. The failed receipt remains recorded; repaired remote CI follows.

### Reviewed source and actual remote CI

Preparationbacb567 plus shutdown repair6b2d778 were pushed and remote HEAD verified.
Actual [CI39004381040](https://github.com/nanu731/rps-bball-app/actions/runs/39004381040)
passed on6b2d778: export21, scheduler7, gateway28(1opt-in skip), deadline1,
diagnostics7, recovery5, relay10; actual15-migration synthetic restore/object checks,
concurrent file admission30of40, and new export upgrade/queue/worker integration
including1of8 claims and timeout-applied/lost-ack recovery. The earlier failed
CI39004159248 remains recorded above. Final Standards0/Spec0 remaining findings.

All3protected Xcode working/index entries and174original JSON hashes are unchanged;
retained files and temporary identities preserved. Native source/app unchanged;
no device/UI gate was retested or passed. Migration14/15, scheduler activation and
real Google delivery remain disabled on existing application/hosted environments.
READINESS.md is the five-category remaining-work reconciliation; no release claim.

## Dependency readiness2026-10-17

All seven cached native package revisions match Package.resolved with clean tracked
checkout contents. Ten root LICENSE/NOTICE texts are retained verbatim in the app;
actual isolated Simulator build contains the exact resource bytes. Independent
Standards review's archive-qualification finding corrected; Spec0 findings. No
SDK/runtime upgrade. DEPENDENCIES.md records affected cached Storage/Imgproxy
advisories and a periodic official-source review procedure. Hosted versions, signed
artifact/linked-component license review and full transitive coverage remain open.
No provider/external service was activated.

## Defensive compatibility2026-10-17

Exact synthetic cross-resource publication-pointer regression first failed because
the client accepted a version belonging to another parent; corrected parent checks
passed19 media tests. An initial invalid fixture was corrected before the exact red
signal; its failed receipt is retained separately. JWT denial journeys then exposed
301/302/303 as server errors across statistics, administration, plays, media links
and private files. Minimal classification repairs passed84 affected native tests;
a separate final build passed3 finite compatibility-matrix tests. The matrix covers
malformed required enum/field/type, missing mandatory RPC/table, optional missing
export RPC, signing configuration failure, additive fields and explicit recovery.
No mutation replay or guessed success, no source schema/provider change. Independent
Standards0/Spec0 actionable findings. These are isolated SDK/model fixtures, not
new hosted Auth/security evidence.

### Additional iPad native observations

Existing TeamStats UI TEST1.0(1), com.narayanlekhi.TeamStats.UIAcceptance, UI source
6713efe, iPad(A16)/26.4: actual Reduce Motion On verified in Settings. Native
accessibility-directed scrolling exposed Free throws missed, Total rebounds and
full Points check while Save remained visible; a private screenshot was inspected.
Mode switching worked without changing counts. Direct horizontal scroll/drag did
not move the table through this automation, so manual pan and active-pan hidden
indicator/transition-timing acceptance remain open. This is not VoiceOver evidence.
Settings restored Off. Toolbar rotation and explicit system Landscape Right both
rotated the bezel while Apple Settings stayed sideways/portrait; returned Portrait.
No speculative app layout repair. Actual landscape and screen-reader interaction
remain unverified; no repeated closed Save/scoring checks.

## Account-deletion request intake2026-10-17

Source-only migration16 adds one immutable, self-readable request receipt per
verified account. This is intake preparation, not a deletion executor or promised
processing service. Existing/hosted databases were not migrated. Native entry
requires explicit confirmation; account changes conceal receipts, failures never
acknowledge success, and uncertain replies require readback before another request.

Actual isolated PostgreSQL16-migration creation/restore matched rows and policies.
Eight concurrent requests returned one receipt; reconnect/readback retained its
identity/time. Other-account, anonymous, expired/missing session, banned/deleted
account and direct table writes/reads were denied; nonmembers/removed members could
request their own account. Review exposed a concurrent revocation race: the exact
red fixture allowed revocation to finish before request commit. Shared account and
session locks plus rechecks fixed both session/account revocation cases. Unrelated
Auth/team/grant/history fixtures were unchanged. No deletion executed.

Native integrated197 tests passed with1 expected Simulator complete-file-protection
skip. Actual Task cancellation after the fixture recorded the request concealed
late success; explicit Reload recovered the same receipt without replay. Standards
and Spec findings were repaired and independently re-reviewed with0 remaining.
These SDK fixtures do not prove hosted JWT verification or hosted intake activation.

Separate rendered TeamStats UI TEST1.0(1), bundle
com.narayanlekhi.TeamStats.AutonomousRender, uses production request view/model
with a private synthetic HTTP adapter, not a real account. iPad(A16)/26.4 maximum
SwiftUI text passed confirmation, Cancel, recorded receipt, unavailable server and
actual Reload recovery; screenshots inspected privately. iPhone17/26.4 confirmed
Cancel/record/receipt at maximum SwiftUI/UIKit text. Its full-frame error assertion
failed because large automation swipes overshot a651-point label in a672-point
viewport; the recording shows wrapping and reachable Reload, not clipped text.
A targeted smaller-drag test still could not reposition that label; no further
unchanged retries were made. iPhone error/readback interaction remains unverified:
at maximum text, scroll through the complete unavailable message, enable the test
server and reach Reload, then confirm the same receipt returns. The first test's
failed assertion and corrected test's failure are retained separately. No app repair was inferred
from this test failure. Mac lock blocked desktop controls; supported native tests
continued. Actual VoiceOver, landscape/manual pan/transitions, physical devices and
actual26.0 remain separate open gates.

## Export-only authority and recovery isolation2026-10-17

Source-only migration17 and explicit worker credential mode prepare the existing
four-command export boundary. Native source remains d253216. Separate API-key/
bearer transport first failed, then passed; backend denial after an applied write
first continued another RPC, then passed with immediate stop and renewed-authority
readback without a second provider batch. Explicit configuration, no broad-token
fallback, unexpected401/403 bodies and separate Google401/403 handling passed5
synthetic HTTP tests. Actual sanitized diagnostics showed only export category,
unconfirmed/denied or succeeded outcomes, duration and attempt count.

Actual fresh isolated PostgreSQL17.11 creation and17-migration archive/restore
matched rows, policies and security properties. A new clone verified exactly4
application RPCs, denied configure/resume/legacy/other app commands and direct
SELECT/INSERT/UPDATE/DELETE, absent schema CREATE/inherited authority, authenticator
SET without privilege inheritance, ordinary-user role denial, bounded malformed/
expired claim denial, concurrent1of8 claim and legacy service compatibility.
An expired acknowledgement after a loopback provider applied its write remained
uncertain; lease/backoff and renewed authority recovered the same reservation via
readback with1 batch total. Stale claims and exact role-name collision were denied.
SQL claim fixtures do not verify signed JWT ingress, hosted mapping or Google.

Independent Standards review found two gaps, both corrected: column-only PUBLIC
grants could bypass the guard; the pre-review synthetic candidate accepted them,
while the final migration refused atomically without retaining a role/membership.
The repeatable regression uses a unique synthetic role name and transaction
rollback, with a clean control before injected column access. Recovery migrations
can now alter cluster-wide roles, so the tool refuses nonfresh database/role/object/
membership inventories before mutation. Six recovery tests and an actual occupied
synthetic-cluster refusal verified preservation. Prior synthetic clusters/bytes
were retained; existing application services/grants were never changed.

A local queue regression exposed a DST boundary: civil7days in New York could be
169elapsed hours. The still-unactivated source migration15 now uses168hours. A
fixed DST-fallback fixture passed the expiry fence. Final actual queue/worker,
account-request/revocation and file admission regressions passed; admission30of40,
concurrent queue1of8, retry/restart/late-worker/manual-review/readback included.
Existing source snapshots stayed unchanged. No existing/hosted migration activated.

Final local no-deploy commands passed export21, scheduler7, credential5, gateway28
(1 opt-in skip), deadline1, diagnostics7, recovery6 and relay10. An earlier overly
broad test discovery included an unconfigured native-media-validator suite and
failed21 cases because its binary environment was absent; this was not a product
failure or a passed media check. The intended configured CI commands above passed.
Actual remote CI for request-intaked253216 passed
[39008209659](https://github.com/nanu731/rps-bball-app/actions/runs/39008209659).
Final scoped worker source review and remote CI receipts follow separately.

Migrations14–17, scheduler activation and real Google delivery remain disabled on
existing/hosted systems. Signing/issuer/renewal/revocation, patched media deployment,
hosted recovery, owner policy/content, actual VoiceOver/landscape/manual traversal,
physical devices and actual26.0 remain separate gates in READINESS.md.

### Final signed local boundary and actual CI

Reviewed worker preparation4954d79 is pushed and remote HEAD verified. Actual
[CI39008933352](https://github.com/nanu731/rps-bball-app/actions/runs/39008933352)
passed the configured portable/relay tests plus17-migration synthetic restore,
queue, account-request, admission and new worker-identity integration. Final
Standards0/Spec0 remaining actionable findings. Earlier review/test failures remain
recorded above rather than overwritten by the final pass.

Actual approved PostgREST16.4 was then started once on loopback against a new clone
in the task-created PostgreSQL cluster. Fresh test-only HS256 material, synthetic
login/roles and an authenticated audience were used; no existing/hosted signing
key, account credential or provider was accessed. The four execution RPCs worked
through actual signed HTTP. Ten negative requests covered wrong signature, expiry,
audience/role/SQL lifetime/type bounds, direct table/inspection and resume denial.
The actual Python worker completed through PostgREST with a timeout-applied
loopback Google fixture and one verified batch. Source snapshot unchanged; the
owned gateway stopped afterwards. This verifies local signed role mapping, not
hosted issuer trust, signing-key rotation, renewal/revocation or Google delivery.

Installed TeamStats UI TEST1.0(1), com.narayanlekhi.TeamStats.AutonomousAcceptance,
has35 production Swift files matching d253216 and an executable matching the tested
build. The separate com.narayanlekhi.TeamStats.AutonomousRender harness matches34
production files from d253216 plus its private synthetic root/HTTP adapter; its
installed binary also matches its build. Existing rendered far-right observations
used UIAcceptance source6713efe. Native source has not changed since d253216; worker
and documentation commits do not constitute new rendered full-app acceptance.
All3 protected working/index entries and174 original simulator JSON hashes were
unchanged at final inspection; no guessed restoration or original-app reset.

## Shot-capture foundation —2026-10-17

Isolated ShotAcceptance simulator tests exercise the new versioned journal through
its public storage/recorder interfaces: mixed FT1/2 and pending answers, explicit
2/3 results, corrections/Undo, stable identities after atomic save/reload, repeated
answers, sparse large attempt counts, invalid/overflow bounds, rejected malformed
or unsupported documents, symlinks, bounded reads, preserved history, stale writes,
concurrent editors, failed-save Retry, actual task cancellation after a committed
write and account-context concealment. New captures do not change the four legacy
stores. Whole-second provenance timestamps survive ISO8601 round trips; journal
revision establishes edit order, never game time. Court flip/normalization tests
establish coordinate math only, not actual device rotation. Rendered courtside,
shared authority, charts and hosted acceptance are separate pending gates.

### Native courtside local capture

The isolated ShotAcceptance iPad26.4 app passed actual court/result/FT/Undo actions.
Saved-file inspection confirmed a made three-pointer and FT1 made/FT2 pending
following Undo. Independent review identified ambiguous flipped-basket labels,
location-correction targeting after Undo, missing FT count correction and stale-save
recovery. Targeted repairs retain canonical/displayed basket labels, bind movement
to one event, validate count corrections without dropping answers, and preserve a
separate recovery copy before reopening newer disk data.

A rendered regression reproduced FT1 becoming unreachable after reducing an
11-attempt series on page2 to2; resetting pagination fixed it. Two subsequent iPad
interaction tests passed, including invalid-count feedback. The stronger maximum
accessibility-text flow passed our3PTMake/opponent2PTMiss, mixed FT, Undo and cold
relaunch. Its first attempt had the test pan away from a button above the viewport;
the corrected direction passed without a product repair. Private screenshots were
inspected; accessibility-tree evidence is not actual VoiceOver. Source preflight
and final-device receipts are recorded below when complete. Actual landscape,
physical devices, iOS26.0 and hosted shot authority remain separate unverified gates.

Storage-limit review subsequently reproduced an unsaveable pending candidate at
the10MiB boundary. The same encoder now preflights eligibility off the UI actor
before pending installation, freezing concurrent edits during validation. The
rejection leaves durable data/navigation/editing available. Final local foundation
run passed15shot tests plus8legacy-backup tests (23total); the boundary fixture
accounted for approximately11seconds of that synthetic suite. This is not a normal
entry latency measurement. Standards0 remaining; Spec findings repaired and
re-reviewed. Actual no-deploy CI39065829407 passed foundation2374ac2 separately.

Final-source iPad maximum-text capture/relaunch rerun passed79seconds after
preflight and visible-label changes. Both teams, frozen pending attribution,
3PTMake/2PTMiss, FTMake/Miss→UndoPending and reopened values were asserted through
actual native interactions. This does not accept iPhone charts or shared submission.
Protected3Xcode working/index entries and174original simulator JSON files remain
unchanged. Installed test identity: com.narayanlekhi.TeamStats.ShotAcceptance,
TeamStats UI TEST1.0(1); its build uses this local recorder source slice.

Final Standards review also found preflight errors could remain behind the FT setup
sheet. The sheet now displays the same wrapping error/progress inline and retains
the attempt text. This source fix is built; the rare byte-limit error was exercised
at the recorder seam, not claimed as a rendered near-capacity-sheet test. Final
Standards0/Spec0 remaining source findings are separate from the open UI gates.

## Shared shot preparation2026-10-17

The final local recorder iPhone maximum-text journey passed both-team attribution,
3PTMake/2PTMiss, mixed FT answers, Undo to pending and cold relaunch. The prior
failures were test assumptions about an offscreen court point and lazy native Form
rows; corrected visibility/scroll helpers passed. Private screenshots were inspected.
The iPad keyboard test found a keyboard accessibility element and reached Start,
but its screenshot does not visibly show the keyboard; visual keyboard acceptance
is therefore not inferred from that assertion. Actual landscape and VoiceOver gates
remain open.

Shared source includes separate current designation/review/publication, immutable
snapshots/receipts, retained recovery/adoption, prepared cold-offline continuation
and frozen deferred commands. Synthetic native tests cover preparation restart,
expiry/corruption, environment/account isolation, stale unlock, lost reply/readback,
forged receipt, exclusive reservation, cross-game denial, mounted concealment and
retained rejection. SQL lifecycle checks use new guarded clones only. Actual signed
PostgREST16.4/local PG17 requests verify outsider denial, overlapping same-batch
one-receipt, lost-reply readback, stale409, grant/session revocation and unchanged
source fixtures. Auth tables in this gateway test are synthetic platform stand-ins;
this is not hosted Auth/PKCE or production evidence. Fresh18-migration synthetic
backup/restore passed. Hosted migration18 remains inactive. Shared rendered
interaction, final integration and charts are tracked separately until performed.

Shared native final review regression: a fresh authorized published viewer clears
an expired recording-only deadline; it still cannot record. Recovery also preserves
the entire divergent device branch before an explicit switch to the selected server
head. Final source review findings are resolved; test receipts below distinguish
this from rendered shared-device acceptance. Portable existing CI commands pass
locally with required loopback permission; actual remote CI passed for d200762.
Final shared native suite:11tests passed on the isolated iPhone26.4 Simulator;
15local-journal tests passed in the preceding affected regression run. Independent
Standards/Spec rereviews report zero remaining source findings. This is not a claim
of hosted activation or rendered shared acceptance.

## Shot charts, independent references and final integration —2026-10-17

Source ticket05 adds team/player charts, separate makes/misses/attempts, pending
lower bounds, schematic basket-relative FG bands, FT summaries without dots and
independent saved-source comparisons. No source is added to another or overwritten.
Matching points cannot establish attempt coverage. Coverage signoff remains an owner
policy decision; no automatic Coverage complete state is provided.

Migration19 adds append-only independently confirmed score references under current
stats.review authority, separate from shots.record/review/publish. Either team's
score may remain NULL; explicit0 remains0. Source notes, expected revisions and
stable receipt IDs preserve corrections and uncertain-result recovery. Cancellation
or known authorization denial during independent reads does not grant a continuation
permit. Dirty score forms retain input when native cancellation is chosen.

Final synthetic model checks are recorded below. Meaningful cases include identical
points with different misses, pending FT attempts that are not misses, unknown2/3
values, team/player filtering, corrected/undone observations, basket-relative bands,
missing/zero independent counts and checked overflow. These are domain/seam tests,
not whole-game coverage or real team results.

Fresh19-migration PostgreSQL archive/restore and both shot SQL integration entry
points passed in a new task-owned cluster. Signed local PostgREST tests covered
separate actors, one receipt under overlapping commands, lost replies, stale409,
current designation/grant/session denial and unchanged independent stat records.
Synthetic JWT/Auth stand-ins exercise actual SQL/HTTP authorization; they are not
hosted Auth/refresh proof. Existing portable CI checks passed locally with authorized
loopback access. The first sandbox-only socket-bind failures remain environmental
failures, not passed tests. Actual remote CI results are recorded separately.

Rendered shared integration used a private isolated root/injected synthetic identity
with actual signed loopback HTTP and SQL. iPad actions prepared a synthetic shared-roster fixture with stable server IDs,
entered FT1 Make/FT2 Miss, explicitly saved the shared draft and obtained a receipt.
Actual readback retained one stable FT event/revision3 and two registration/save
snapshots. A separate our-team official-reference1 with opponentNULL was confirmed;
legacy official statistics remained unchanged. Native iPad confirmation popovers
omit the cancel row: the initial test expected a Keep editing button incorrectly.
Supported desktop outside cancellation then verified unfinished fields remained;
actual keyboard-visible score confirmation and subsequent refreshed values passed.
Concealing the synthetic identity hid chart content. No hosted provider was used.

Final maximum-text iPad chart traversal passed140.6seconds through the observations
section. Private screenshot inspection confirmed the full court at intended0.65
proportions, readable legend and pending/coverage hierarchy. A failed ratio assertion
measured the full List accessibility row (780×676.5), not its actual drawing
(420×646.5); it was corrected to center the drawing for visual inspection. The
source modifier order was also corrected after earlier visual stretching: aspect
ratio precedes the width constraint. These facts are distinct from actual rotation.

Actual landscape, VoiceOver interaction and physical/iOS26.0 testing remain open.
Existing iPad Reduce Motion manual pan/transition limitations are not retested or
accepted here. FT typed/count-start checks passed, but the earlier screenshot did
not prove a visible FT software keyboard; visually confirm that specific Start
interaction separately. The independently visible score-reference keyboard does
not close it. Original apps/records were never reset or uninstalled. The separate
local-draft export still excludes shot journals. Hosted migrations14–19, actual
shared handoff/review with provider Auth, real Google/media delivery, backup/recovery
and release/distribution remain separate gates. Scheduler and SMS remain disabled.

Final analysis/shared model run:18tests passed (13SharedShotCaptureTests,
5ShotAnalysisTests). The prior15journal/8legacy-backup checks remain accepted;
unchanged model cases were not rerun as substitutes for rendered evidence.
The focused signed iPad chart-readback/concealment test passed49.7seconds: our
independent reference agreed with captured1, opponent remained unavailable, and
identity concealment removed content. Private screenshots were inspected. Its
injected TEST ONLY banner can overlap the navigation title; this is private root
fixture decoration, not production layout. Actual no-deploy CI39070914909 passed
shared sourceaecd7f9; the final chart/reference commit's remote execution is evaluated
separately after push, never inferred from local tests or configuration existence.

Final integrated iPad run: court/FT/Undo/relaunch passed71.0seconds and the updated
maximum-text chart traversal passed103.3seconds, including the explicit Temporary
roster status. Screenshots were inspected privately. The strengthened software-
keyboard FT Start test skipped because no visibly sized on-screen keyboard was
available; its earlier accessibility-only result is not promoted to visual proof.
Exact remaining manual check in the isolated TEST ONLY app: open a synthetic game's
Shot recorder → Free throws → Other positive whole-number attempts; show the software
keyboard, type2, reach Start free throws while the keyboard remains visible, then
verify FT1/2 and FT2/2 can be answered. Do not substitute an original game or reset
an app to make automation work.

The final isolated iPhone guide journey passed28.1seconds: Local drafts → Using
TeamStats, with reachable coverage, explicit submission/current-authority and
manual-pilot guidance. This verifies the revisitable guide's content/reachability,
not the underlying authorization protocol. A phone maximum-text chart attempt
failed before scrolling to its team picker: screenshot/tree showed the native List
status/coverage rows filling the viewport and the offscreen picker not yet created.
The test was corrected to scroll coverage→picker before assertion; no product
repair was justified by that failure. Its corrected result follows below.

The corrected phone maximum-text traversal then passed128.7seconds through the
final observations section. Screenshot inspection found a separate small visual
defect: the native player's selected-value summary was ellipsized at accessibility
sizes. A wrapping full selected-name/number label now appears below that picker
only at accessibility Dynamic Type sizes; filtering, identities and authority are
unchanged. Both independent reviews found0 remaining findings in this narrow repair;
its final phone/iPad rendered receipts follow below.

A bounded supported desktop alternative displayed both floating and full iPad FT
software keyboards with Start visible. One stale accessibility reference (-10005)
and focus/key-routing inconsistencies prevented reliable verification of activation
while that keyboard remained visible. No further unchanged attempts were made.
The entered synthetic count2 was subsequently saved as two pending attempts with
no keyboard present, preserving that fixture input; this does not pass the outstanding
keyboard-visible Start interaction. Existing original records were never selected.

Final presentation-repair builds passed maximum-text chart traversal on iPhone
(120.2seconds) and iPad (89.7seconds), including the full selected-player label and
all comparison/observation sections. Private screenshots were inspected; native
picker abbreviation no longer hides the full visible selection at accessibility
sizes. Both installed isolated apps are TeamStats UI TEST1.0(1), bundle
com.narayanlekhi.TeamStats.ShotAcceptance, built from42 production Swift
files exactly matching this slice’s source. Installed binary/source fingerprints are private.
Actual runtime is26.4; minimum-target26.0 metadata is not an actual26.0 test.

All five shot source tickets are complete within this local/synthetic scope.
Standards0/Spec0 remaining. Hosted activation/acceptance, real roster/input evidence,
actual landscape, iPad Reduce Motion pan/transitions, actual VoiceOver, physical
hardware, iOS26.0 and keyboard-visible FT Start activation remain distinct open gates.
No release readiness is claimed. All3 protected working/index entries and174 original
simulator JSON files matched their snapshots at final inspection. Test-owned
loopback gateways/databases were stopped with all data/diagnostics retained; no
existing application/provider was stopped or reset.

### Continuation unit07: actual software-keyboard FT Start —2026-10-17

Closed the earlier activation gap using the isolated normal TeamStats UI TEST1.0(1)
iPad A16 on26.4 (application source e2137bf; current docs2ecc4e3). Supported Simulator
hardware-keyboard routing plus the software-keyboard toggle exposed both the floating
number keypad and full software keyboard. Entered custom3 with the visible keypad.
The first outside tap dismissed its native popover; a subsequent Start tap while
the full software keyboard remained visible created exactly one three-attempt series.
Answered Make/Miss/Make; each atomic local save displayed Saved on this device.
Cold termination/relaunch and saved journal readback confirmed two stable event IDs,
revision5, the new2/3 series and the prior two unanswered attempts still pending.
No app defect or source repair demonstrated. This is local iPad evidence, not hosted
submission, physical hardware or an actual26.0 runtime check. Private readback receipt:
ft-visible-keyboard-saved.local.json; original apps/records were not selected.

### Continuation unit08: local shot-journal recovery

The new actual-loader tracer failed before implementation because the restored shot
file was absent, then passed with version2 export/restoration. Independent Standards
and Spec reviews identified a v1 decode/re-export incompatibility; its regression
failed before version-aware encoding and passed after repair. Final native build and
26tests passed (11backup +15journal;10.99seconds) on isolated iPhone17 Simulator26.4.
Evidence covers v1 restoration/re-export, pending FT/interrupted FG, exact session/event/
change identities and correction history, missing versus zero, duplicate/shared/orphan/
malformed/truncated rejection, occupied/symlink destination refusal, unchanged source
bytes and absence of partial destinations. Both independent re-reviews:0findings.
Actual hosted DR, encryption/destination/retention policy and automatic restore are
not established. No original app records or shared preparations were imported.

### Continuation unit09: version-bound attempt coverage

Fresh isolated20-migration restore/security comparison passed (39tables), followed
by shot capture, independent score and coverage SQL suites. Twelve actual signed
synthetic PostgREST checks passed: distinct manager/reviewer authority, stale and
unauthorized decisions, applied-reply recovery/replay, competing approvals and
revocation concealment. These use a local test issuer, not hosted Auth verification.
Final native build and46tests passed (15shared capture,15journal,11backup,5analysis).

Rendered isolated iPad26.4 passed confirmation→awaiting review→approval→saved charts
→FT correction→shared save→renewed coverage required (26.94seconds). At maximum
Dynamic Type on iPhone26.4, manager confirmation, reviewer approval and chart
inspection were observed in earlier runs; the focused correction/save/refresh
continuation passed96.81seconds. Private screenshots were inspected. Several prior
test failures concerned List virtualization, stale scroll containers and incorrect
scroll direction, not demonstrated app clipping. Static information was tested for
readability and viewport intersection rather than tappability. Final saved-record
readback retained4historical attestations,4capture snapshots and unchanged2stat
versions, with no approval inherited by the edited head. This is draft capture,
not completion/publication or hosted acceptance.

A genuine UUID-casing interoperability defect appeared during the first rendered
correction: independently valid lowercase saved UUIDs and Swift uppercase UUIDs
were treated as rewritten history. A failing native-prefix SQL tracer reproduced
it. Migration20 now compares only the conventional typed UUID paths case-insensitively
across versions, preserving original documents, raw digests and strict fact/history
checks. Existing migration18 remains unchanged. Negative mutation/Undo/recovery
regressions and the three affected SQL suites passed. A separate receipt regression
failed before UUID parsing and passed afterward. Independent Standards0/Spec0.
All migration changes were tested only in newly created synthetic databases; no
existing application/hosted database, grants, bootstrap or provider was changed.

### Continuation unit11: minimum pilot dependency check

A newly created synthetic database applied only the first13 source migrations.
Read-only catalog assertions passed for20required core administration/statistics
RPCs (authenticated execution, anon denial), public-table RLS, private-table client
denial and migration-history schema/table denial. Optional shot RPCs were absent.
Initial overbroad test assumptions were corrected: authenticated team_private USAGE
is required for existing policy helpers, and three private file tables use revoked
client ACLs rather than RLS. No permission or source repair was made. A prepared
read-only preflight and checksum receipt are private; no hosted query was executed.
Standards0/Spec0 after correcting the plan to name all four statistic datasets.
The proposed zero-pending-migration core lane still requires hosted compatibility
and authorized synthetic lifecycle acceptance, plus owner/device/recovery gates.

### Continuation unit10: available native acceptance and exact limits

Normal application source c2db392 built successfully for both isolated devices.
Installed TeamStats UI TEST1.0(1), bundle com.narayanlekhi.TeamStats.ShotAcceptance,
now matches all42production Swift files and the final built binary on iPad A16 and
iPhone17. Runtime26.4, target26.0; no actual26.0 or physical-device test. Private
coverage-harness roots were replaced by the normal application without uninstalling.

The iPad system Settings initially displayed upright landscape after a desktop
rotation. The subsequent supported XCTest run verified Settings and app landscape
window geometry, single-player vertical entry, native horizontal header drags to
FT misses, typed0 and successful draft saves. That entire method is NOT a pass:
it failed afterward because its keyboard-dismiss helper required an action even
though no keyboard was visible. The following setup verified portrait geometry.
Screenshot inspection also exposed disagreement between the desktop device shell
and raw device orientation, including in Settings. Direct menu orientation restored
upright portrait but did not establish repeatable upright landscape. A focused
iPad court attempt stalled on native screenshot lookup after the system baseline
failed; only its task-owned coordinator was interrupted, with artifacts retained.
The independent iPhone system-first attempt skipped because Settings stayed portrait
(23.35seconds,1skip, not a rotation pass). No speculative app repair/reset followed.
Overall visual landscape acceptance remains open on both devices.

With actual iPad Settings Reduce Motion0→1, the native touch test traversed the
roster header to FT misses, entered1 and saved successfully; final rendered readback
showed Saved locally and the expected field. Its later keyboard-dismiss assertion
failed for the same absent-keyboard assumption, so that full method is not green.
A supported desktop continuation then inspected the saved value, expanded player
details, opened the editor and dismissed it unchanged. Actual settled/mid-dismissal
views were inspected with Reduce Motion on; Prefer Cross-Fade Transitions remained
off. Source adds no custom motion. Original Reduce Motion0 was restored and verified.
Desktop mouse drag and horizontal-wheel attempts did not visibly move the saved
table; manual pan/active-pan appearance remains separate from the passing synthesized
native touch traversal. No new product defect was established by these control limits.

Actual VoiceOver remains unverified. Installed Xcode26.4 exposes native accessibility
audits but no VoiceOver driver was found in its public XCTest interfaces, Simulator
Features or the runtime Settings Vision controls. This is toolchain-specific, not
a universal physical-hardware requirement: Apple's [WWDC26 accessibility lab](https://developer.apple.com/videos/play/wwdc2026/8005/)
describes Simulator VoiceOver support with newer Xcode27 testing APIs. No toolchain
upgrade was installed. Inspector/tree/audit evidence is not screen-reader acceptance.

Remaining exact acceptance: establish consistent upright Settings landscape first,
then verify court/entry layout, scrolling and actions in both app orientations;
check manual iPad header pan to the last statistic with Reduce Motion on; use a
working compatible VoiceOver setup to read/navigate the court alternative, explicit
2/3results, FT controls, draft feedback and calm scoring notice. Physical hardware
and actual26.0 remain deferred. Approved court/maroon/scoring/hidden-indicator source
was preserved. All3protected working/index entries and174original JSON hashes
matched this continuation's startup snapshot; no new unexpected drift. The earlier
personal UI-state difference from the preceding handoff remains preserved, not restored.
Source CI39082969941 passed the20-migration synthetic workflow; this is not hosted
activation, real Google delivery, configured disaster recovery or release acceptance.

Independent final documentation reviews: Standards0/Spec0. No new UI source change
was required for these control limitations. Source CI39082969941 and pilot-plan
checkpoint CI39083650601 completed successfully. Task-owned gateways and synthetic
database processes were stopped; every fixture/database/pending record was retained.

### Read-only hosted core preflight —2026-10-17, baseline1a08444

Actual authorized nonproduction inspection used three exact-source-verified
BEGIN READ ONLY/ROLLBACK transactions with bounded statement timeouts and six
bounded GETs. No application RPC was executed, no application/statistical records
were exported, and no account, grant, migration, bootstrap or provider was changed.
Original local suites and builds were not repeated; application source staysc2db392.

Verified current project/dashboard account continuity; trusted existing owner Auth
UUID/prior-contact match and account flags; exact intended-team owner binding, active
membership and retained bootstrap event. These are current server records, not a
new signed-in-device session or hosted workflow pass. A server session row alone
does not prove current JWT/session refresh behavior.

History contains exactly13 expected versions/names. An initial full-source checksum
assertion failed because it assumed every row stored the complete migration file.
Reviewed original activation stored only version/name for1–9: full hosted source
provenance is unavailable there, while retained private local pins still match.
The three10–12 stored sources omit only outer transaction wrappers; exact checksums
against that reviewed preparation passed. Migration13's full-source checksum passed.
No retrospective history repair was attempted.

All20 actual client RPC contracts (19core plus owner export-status read) match
signatures, input argument names and return types. A diagnostic probe incorrectly
expected JSONB for roster save; source/client require UUID, and the corrected check
passed. No product repair was justified. All44 relevant function bodies/security
modes/fixed search paths match source. Core13 tables retain RLS;13 policy identities,
roles and expressions were inspected against source, including published/author/
review/edit visibility. Effective authenticated SELECT/EXECUTE, anonymous denial,
direct-write denial and private-table/helper restrictions passed. Authenticated
team_private USAGE needed for policy helpers remains present and unchanged.

Dashboard Data API settings selected only public/graphql_public; actual requests
for both private/history profiles returned406/PGRST106. An anonymous limit0 table
request returned401/42501, without returning rows. Actual service-role OpenAPI
metadata includes the20 RPCs and selected client columns; the named correction FK
and recovery lineage column match. This is metadata/cache evidence, not execution
of writes or authenticated workflow behavior. The existing private publishable-key
configuration was accepted by Auth settings: email enabled, phone disabled.

No unresolved core drift was established. Core synthetic acceptance can be planned
without migrations, but needs separately authorized existing-user signed sessions.
No owner login, refresh, new test account or synthetic hosted data was created.
Shared shots, delivery, schedules/SMS, hosted recovery and release acceptance remain
outside this task. Private prepared queries, sanitized receipts and checkpoint are
retained; no privileged configuration or real records are in the public evidence.

### Actual hosted synthetic manual-statistics acceptance —2026-10-17

Base5ec4b19/applicationc2db392. Prior preflight CI39092730765 passed; compatibility
inspection was reused. Actual Auth refresh/user and signed team_access verified
four existing synthetic accounts/current authority. One prior contributor refresh
returned400/refresh_token_not_found; no account recreation or credential loop.
Expired access probes initially received numeric403 responses; a harness guard
assuming newer string error codes repeated GETs without refreshing. After explicit
approval, exactly one refresh per existing tester was attempted; four succeeded.
This is not signing-key rotation, new signup or a fresh revocation test.

Actual hosted HTTP phases passed: one new labeled synthetic game, existing labeled
shared roster identity unchanged, four datasets with stable IDs/draft revisions,
missing vs0/paint clearing, independent paired possession counts, unanswered-turnover
blocking, explicit numeric-zero completion, scoring contradiction draft saves and
completion denials, reload/reopen, independent completion, submission, distinct-owner
review, unauthorized publication/review denial, accepted-only ordinary-member views,
outsider concealment and correction lineage. Final4datasets/5versions/5publication
generations; old acceptance stayed visible during correction and unchanged afterward.
Authenticated readback matched saved responses. No uncertain write remained pending.

Pre-existing rows in nine scoped synthetic-team tables retained their hashes,
including membership/grants/delegation/roster. Five export delivery rows are queued,
attempts0, delivered_atNULL; no provider write or schedule was invoked. Fixtures are
retained privately. No real-team rows or privileged credentials were used by the application journey.
No accounts, memberships or grants were created or changed; no migration or bootstrap ran.

Pre-execution independent reviews corrected two private harness errors: expecting
no delivery rows despite automatic queued rows, and aliasing a retained correction
receipt while preparing an edit. Completion readbacks explicitly check unchanged
possession IDs/counts, confirmed zeros and optional box/paint missing values.
These were test defects, not product defects or hosted drift.

One focused native integration test passed on iPhone17 Simulator26.4 through the
current Supabase SDK and ConnectedStatistics model, using actual hosted owner,
author/reviewer, ordinary-member and outsider credentials in memory only. It verified
fresh Auth identity, five retained versions/four accepted pointers, correction base,
missing/zero decoding, owner-only outbox exposure and repeated read-only reload.
The outsider's game list remained empty. This is actual native-client hosted readback,
not rendered interaction or the intended real owner's persisted device session.
Isolated app com.narayanlekhi.TeamStats.ShotAcceptance1.0(1), sourcec2db392/42Swift
files, built and passed; no app source changed. An initial private test compile
failed because it used enum keys for a String-keyed dictionary; corrected harness
passed. No product defect was inferred from that test error.

Native UI limitation: original iPhone app opened as older/local-only; current isolated
UIAcceptance app opened. Screenshot/AX observation succeeded, but Account input
failed twice with -10005/noWindowsAvailable, once after rebinding. No further unchanged
input probes, resets, uninstalls, owner sign-in or Keychain overwrite. Actual intended
owner-device session and hosted rendered entry/review remain unverified. Synthetic
SDK/HTTP identities do not close that gap. Existing local UI results are not relabeled
hosted; fresh revocation, landscape/VoiceOver, physical/iOS26.0 and release remain
separate. Exact next check: on a working current isolated nonproduction build,
Account → Check session again, verify intended owner against its trusted Auth UUID,
then exercise the retained synthetic game's shared forms/Save/reopen/completion and
review controls. Do not alter existing grants to recover access.


## Hosted native gap follow-up —2026-10-18

Owner-confirmed physical session/UUID/server-owner check passed. Native XCTest
recovered iPad Account recheck, current synthetic team access, retained TEST ONLY
game navigation, four author correction requests and four distinct-owner reopening
approvals. The ordinary member opened all four accepted versions with no review or
submission actions (1test/0failures); accepted summary screenshot inspected.
Tests use HostedManualAcceptance1.0(1), initial sourcec2db392 and final repaire2c5691,
with41 source-matching app Swift files plus one private memory-only AuthLocalStorage
adapter, iPadA16/iPhone17 Simulator26.4.
No normal Keychain-persistence or automated real-owner physical-device claim.

Actual iPhone box-form discrepancy Save/reopen/correction/completion used initial
sourcec2db392. It exposed a product defect: status selected older published history
instead of the just-completed correction. Repaire2c5691 retains active proposal
selection; the regression first failed4 assertions, then31 connected-statistics
tests passed, including two completed proposals. Independent Standards/Spec reviews
resolved all findings; CI39096294965 passed. Final-source UI verified the correct
completed revision/Submit, paired Save/reopen/independent completion/submission,
paint1→blank→0 persistence/completion/submission, four iPad owner publications and
ordinary-member accepted viewing. Passing final author/owner/member phases each
ran1selected UI test/0failures; resumed earlier actions have individual receipts.
Final signed readback passed24 identity/value/pointer/lineage checks;9versions,
4datasets and9queued undelivered jobs, all attempts0. Original5jobs/history unchanged.

Private harness fixes addressed cursor placement, grouped static labels, switch
thumb targeting, virtualized rows, enabled-state waits and sidebar/detail targeting.
Coordinate drags did not move the iPad list; bounded native app swipes passed owner
review. Static informational text was not made interactive. Earlier failed runs
remain evidence, not passing suite results. No uncertain write was blindly retried.

Manual-only iPad Save check: prepare a permitted synthetic working revision using
existing author/owner accounts and normal edit-request approval if needed; type one
count, manually tap Save with the keypad visible, confirm the response, leave/reopen
and reconcile the saved value/revision. Tested automation saw enabled visible Save
but could not activate it; signed readback showed no mutation. This remains unknown,
not an app persistence failure or passed iPad Save check.

Private evidence retains actual UI receipts, screenshots and signed readbacks.
Original174 simulator JSON files and all protected staged entries are unchanged.
The personal Xcode UI-state working bytes changed unexpectedly during tooling;
start/current snapshots are retained, no guessed restoration or staging performed.
Other protected working bytes remain unchanged. Prior physical/iOS26.0, rotation,
VoiceOver, provider and release gates are separate and were not rerun.
