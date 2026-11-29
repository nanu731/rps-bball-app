# Recovery preparation

The coach is the backup custodian. School IT will provide restricted school-owned
Google shared storage. The selected schedule is nightly plus after each game.
The runner, failure alerts and restore verifier are prepared locally and disabled.
The school destination, inbox delivery and school restore have not been tested.

## School backup and restore handoff

**The coach** keeps the recovery contact current and tells IT if an alert arrives.
**School IT** controls the Drive, encryption key, runner and alert delivery.
**The TeamStats administrator** identifies the correct project/team, arranges
source access privately, and checks restored basketball records with the coach.
Players and managers use the app as usual. A saved End game confirmation is
enough to trigger the backup without anyone leaving an iPad open.

### What IT needs to supply

1. The restricted Shared Drive and its dedicated, flat backup folder link. IT can
   give the shared drive ID if it is not apparent from the folder link. Confirm
   the school owns it, external/public sharing is disabled and unused capacity
   is within the existing school subscription. Confirm who may read backups,
   that the runner is the only writer, and that a restore operator can download.
2. A school-managed automation identity that can list, create and read back
   **all** files in that folder. Configure its short-lived Google access token
   helper privately on the host. A folder link alone grants no access.
3. An existing, always-on school machine with encrypted temporary storage, and a
   separate existing monitoring host/service that can notice if the first stops.
   The monitoring host needs only Drive read access and an alert route. Confirm
   both fit existing capacity without paid compute, storage, API overages or
   paid email. The TeamStats administrator also checks source database and Storage
   transfer quotas before activating. If costs cannot be bounded at $0, keep it off.
4. IT's public RSA encryption certificate, the name of the person holding the
   matching private key, and a time when they can decrypt one rehearsal archive.
   Keep the private key in the school's secret manager, separate from Drive.
   Retain older keys while backups encrypted for them remain in retention.
5. An approved school email sender or relay, the coach's and IT's alert addresses,
   and an isolated place and time for a restore test using made-up records.
   Exchange credentials using the school's private process. No passwords or
   private keys belong in chat or Git. The first restore can use synthetic data
   before the school decides how long to keep real backups.

### Install only after school handoff

- Use one trusted Linux/macOS host with Python 3.11+, PostgreSQL 17 client tools
  compatible with the server, OpenSSL 3 and New York timezone data. Keep the
  executable, token helper, config and environment protected from other users.
  Store the state directory and staging space on an encrypted disk with room for
  dumps, attachment bytes, the tar and encrypted copy. A hard stop may leave a
  private staging directory for IT to clear after examining the job.
- Copy `supabase/backup.example.json` outside the repository. Pin both Drive IDs,
  the dedicated Supabase project ref/team UUID, public certificate and recipients.
  `drive_token_command` is an absolute executable plus optional arguments that
  prints one short-lived access token. In the restricted folder the identity
  needs listing and download access even for files created by a previous identity.
  The example's 100 MB per-archive ceiling is a starting limit; choose a measured
  value that fits free transfer headroom. The folder stops accepting new archives
  at the configured cap (at most 10 decimal GB). Failed uploads never trigger deletion.
- On the writer only, set `PGSERVICE`, `PGSSLMODE=verify-full`, trusted CA and
  private libpq credentials for the exact source. Use a direct or session-mode
  connection that supports exported snapshots. The database identity needs full
  **read** coverage of the archived tables and sequences, including private and
  RLS-protected rows. Install the Storage read credential in
  `TEAMSTATS_STORAGE_KEY` through IT's secret store if attachments exist. If the
  SMTP relay needs login, set `alert.user` and inject `TEAMSTATS_ALERT_PASSWORD`
  privately. Avoid passing secrets on the command line.
- First point the writer at a **dedicated synthetic source** and a restricted
  rehearsal folder. The archive covers a whole project's accounts. The runner
  refuses a source with another team or additional/public Storage buckets.
  Verify the source has only the intended identities and the corresponding
  private object store. Keep any real or mixed-team pilot out of this rehearsal.
- After verifying free allowances, set `free_only_confirmed` and `enabled` in
  the **external rehearsal config**. Example user-crontab entries below assume
  the repository is installed at `/opt/teamstats`, the host already provides
  the service environment, and `PATH` includes the required tools. Install
  the first on the writer, the second on an independent monitor after baseline.
  Existing school monitoring can perform the equivalent checks.

```cron
*/5 * * * * /usr/bin/python3 /opt/teamstats/supabase/team_backup.py /etc/teamstats/backup.json
17 * * * * /usr/bin/python3 /opt/teamstats/supabase/team_backup.py /etc/teamstats/watch.json --check-nightly
```

The first verified copy is the baseline. A nightly backup is due at 1:15 a.m.
America/New_York. Each tick processes one due generation. After an outage it
captures the latest available state. Each game with a new box-score or shot-chart
confirmation gets a copy; simultaneous confirmations for the same game are
covered together. A later confirmation triggers another copy. Retries reuse the
same encrypted file and Drive ID. A successful upload requires matching Drive
folder, byte count and SHA-256. The runner sends a data-free failure email and
retries. Persistent failures repeat at most hourly after SMTP accepts the email.
The independent hourly check alerts if no nightly/baseline archive captured in
the past 26 hours appears in Drive. Configure IT's existing monitoring to flag
missed scheduler runs or failures to deliver alert emails.

### First restore acceptance test

1. TeamStats prepares a known synthetic player, game, practice and attachment.
   Run baseline and nightly, finish the test game, then confirm a separate game
   file is present. Capture its Drive file ID and SHA-256 independently of the
   download (Drive API file metadata). Force a rehearsal-only failure, verify
   coach and IT receive an actual alert, then verify a successful retry.
2. IT downloads that file from the school folder to a private encrypted test host.
   With school credentials and private keys kept local, run
   `python3 supabase/verify_team_backup.py ARCHIVE PRIVATE_KEY TEAM_UUID DRIVE_SHA256 NEW_DIRECTORY`
   under an operator-owned 0700 parent. Only a successful decryption, manifest,
   member checksums and readable dump indexes produce the verified directory.
3. The technical operator prepares a fresh isolated PostgreSQL/Supabase target
   with matching platform schemas/versions, extensions and role definitions.
   Keep outbound app jobs, emails and external integrations off. In the disposable
   target reserve the app schema names for the archive (PostgreSQL's default
   empty public schema may already exist). Restore `managed-rows.dump` first,
   then `application.dump`, each with `pg_restore --exit-on-error --single-transaction`.
   The first contains user, identity, MFA factor and bucket rows. App schemas,
   permissions, migration history and app records are in the second. Do not
   blindly replay these commands against an existing hosted project.
4. Recreate the app's restrictive Storage policy from the matching migrations.
   Restore each verified object using its manifest key/content type through the
   isolated Storage service. Download it again and compare its bytes and digest.
   Separately provision trusted Auth/SMTP/provider config, secrets and role
   definitions from school-managed references. Device drafts, active sessions,
   external films and third-party credentials have separate recovery boundaries.
5. The administrator compares the game and practice numbers, roster link,
   permissions and attachment with the originals. Record the backup ID, elapsed
   recovery time, verification outcomes and **actual** alert receipt. The coach
   confirms the report reads correctly. Only then decide on real-data activation.

## Recoverable inventory

| Domain | Required state | Boundary |
| --- | --- | --- |
| Saved local drafts | Application Support `games.json`, `box-scores.json`, `possessions.json`, `player-paint-touches.json`; game UUIDs, temporary-player strings, possession UUID/team/number, optional counts and unanswered turnovers | Version2 `LocalDraftBackup` also includes saved local shot journals; version1 remains readable. Excludes unsaved input, shared caches, credentials and media. No automatic upload or conversion to real players. |
| Saved local shot journals | Application Support `shot-local-GAME_UUID.json`; game/session/event/change IDs, temporary roster snapshot, normalized FG coordinates/baskets, pending outcomes, sparse FT answers and correction/Undo history | Version2 local export only. Excludes shared preparations, outboxes and separate failed-save recovery copies; no authority import. |
| Team identity/authority | `teams`, `team_memberships`, `delegation_envelopes`, `capability_grants`, `roster_entries`, `roster_entry_revisions`, `team_audit_events` in `public` | Preserve UUIDs, revisions, expiry/revocation and history; never infer owner authority from email/phone. |
| Games/statistics | `games`, `stat_datasets`, `stat_versions`, `stat_edit_requests`, `stat_user_preferences` in `public` | Preserve draft/completed/published distinctions, accepted pointers, optional values and covered historical roster. |
| Export state | `stat_export_outbox`, `stat_export_snapshots`, `stat_export_destinations`, `stat_export_deliveries` in `public` | Preserve accepted-version binding, queued/uncertain/delivered facts and attempts. Restoring does not authorize redispatch. Sheets is not a backup. |
| Plays/media metadata | `plays`, `play_versions`, `media_resources`, `media_resource_versions`, `file_resources`, `file_resource_versions` in `public` | Preserve game/play/version relationships, immutable review targets and accepted pointers. Hudl films remain external. |
| Private file operations | `team_private.file_budget`, `file_uploads`, `file_deliveries` | Preserve reservations, uncertain transfers and charged capacity; do not release allowance merely because an operation expired. Unknown hosted capacity stays disabled. |
| File request admission | `team_private.file_request_windows` | Preserve current actor/window/count; restoration does not authorize manual allowance refunds. Normal window expiry is distinct from historical file/storage charges. |
| Database enforcement | Schemas, functions/owners/search paths, triggers, constraints, RLS/policies, grants, extensions and `supabase_migrations.schema_migrations` | Table/ACL/policy coverage is recorded in each synthetic drill receipt as source evolves. Migration history stays inaccessible to clients and outside the exposed Data API schemas. |
| Auth | Verified user UUIDs and linked provider identities/verification/MFA state needed for account continuity; current authorization and revocation boundary | Real managed Auth recovery is not implemented/tested here. Device sessions, refresh tokens, PKCE and offline actor stamps are not portable authority. Require fresh sign-in and trusted UUID reconciliation; do not silently remap owners. |
| Uploaded object bytes | Every retained `teamstats-private` object key with version binding, byte count, SHA256, content type and corresponding file metadata; include pending/rejected/uncertain bytes that still occupy capacity | Database dumps contain metadata, **not object bytes**. Inventory and recover objects separately; missing bytes are a failure, not an empty bucket. |
| Explicit retained device clips | Account/team/version manifest and complete verified bytes, if owner policy elects to preserve them | Not an authoritative media backup. Copied sessions/stamps must not revive access. Remote originals and known revocation must be reconciled. |
| Configuration / secret references | App/project/bundle/version and public endpoint/key references; Auth redirects/provider/sender settings; exposed schemas; bucket privacy/limits; worker tool pins/capacity gates; export bindings | Version source/configuration where safe. Privately inventory references to database credentials, signing material, server-role credentials, SMTP/OAuth credentials, `TEAMSTATS_EXPORT_SERVICE_TOKEN` and `TEAMSTATS_GOOGLE_ACCESS_TOKEN`. Never place their values in Git, backup logs or client exports. |

Provider-managed Auth/Storage schema versions, signing and delivery configuration
need a separate verified provider procedure. The isolated drill uses clearly marked
platform stand-ins, not a complete copy of those services. A full database archive
may contain highly sensitive Auth material; the isolated recovery drill cannot export an
existing database. The separate school runner requires explicit configuration.

## Minimal $0 approach

Use an explicit, quiescent saved-store export for device drafts. Validate it before
recovery; four independently valid files do not establish a cross-store snapshot.
The Foundation recovery seam reuses the actual models/loaders, rejects unsupported
versions, broken game relationships and occupied destinations, stages privately,
then publishes all validated stores with one sibling-directory move. It is offline
tooling, not an in-app import screen; app startup never calls it. A process death
may leave a clearly named `.partial` staging directory, not a completed destination.

For shared data, plan an independent logical database backup plus separate object
inventory/bytes and private configuration references. Keep schema/roles/constraints,
RLS and retained history together. Verify provider-managed prerequisites before any
real export, and verify transfer/storage fits free allowances before downloading.
Never dump real records merely to test this procedure. Git/revision history and
Google Sheets cannot replace these backups.

The existing app export is plaintext. Synthetic drill artifacts are private local
files/directories, **not encrypted backups**. The selected school Drive still needs
provisioning and a verified free storage/retention arrangement
before real operational backup. SHA256 checks detect corruption; they do not
authenticate an untrusted backup author. No external destination or encryption
service has been configured.

## Executable synthetic proof

- `LocalDraftBackup.restore(_:toNewDirectory:)` and `LocalDraftBackupTests` restore
  a hand-authored fixture and reopen all four actual stores. They check identities,
  metadata/relationships, missing/zero, historical unanswered turnover and refusal
  without publishing partial data or changing an occupied/symlink destination.
- `supabase/recovery_drill.py` requires PostgreSQL17 tools, an explicitly confirmed
  isolated loopback cluster, and a new private output folder. Source migrations now include cluster-wide role preparation. It first refuses
  any occupied cluster: only template0/template1/postgres, expected synthetic roles,
  no non-system objects or role memberships are allowed. Operator confirmation of
  a newly created synthetic cluster is still required; loopback alone is insufficient.
  It then creates two new `teamstats_recovery_*` databases from `template0`; it never
  dumps, resets or drops an existing database. A loopback hostname alone is not proof of isolation: the
  operator must verify the owned local service, not a tunnel to a real project.
- The source gets all ordered source migrations and synthetic records (see the latest TESTING receipt). An actual custom
  `pg_dump` archive is restored using single-transaction, exit-on-error `pg_restore`
  into the second new database, **without reseeding it**. All fixture tables,
  policies and effective ACL/RLS/function-security properties are compared. SQL
  assertions test existing rows, relationships, immutable history, live/missing
  synthetic session references, allowed members, denied outsiders and private bytes.
  Synthetic claims are database-policy evidence, not signed Auth-service recovery.
- Object source → separate backup → fresh restored directory is a second round
  trip. Keys/lengths/hashes match restored Storage metadata. Invalid/missing bytes,
  traversal, symlinks, duplicate keys and occupied destinations fail. Interrupted
  copies have no complete receipt; retry refuses that destination. No Storage API,
  actual PDF/video validation, authorization activation or hosted retrieval is proved.
- Only a final `receipt.json` marks a complete database drill; `plan.json` identifies
  retained new databases if a stage fails. Object recovery requires a valid
  `recovery-complete.json` and verified manifest bytes. Earlier failed/partial
  artifacts remain available. No worker, scheduler or provider is started.

Database success must never hide a failed/missing object artifact. Before enabling
any recovered service, recheck current grants/revocations and authenticate afresh;
restored old sessions/grants must not resurrect withdrawn authority. Restore into
an isolated destination first, fence outbound delivery, and reconcile queued or
uncertain exports/uploads with actual external state before any explicit replay.

## CI and cost boundary

No previous workflow existed. `.github/workflows/checks.yml` uses a standard
`ubuntu-24.04` GitHub-hosted runner only when the repository is public, a SHA-pinned
official checkout action with persisted credentials disabled, and a digest-pinned
official PostgreSQL17 test container. Repository visibility and existing Actions
enablement were verified2026-10-16; no billing/payment/settings change was made.
[GitHub's current billing policy](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
states standard hosted runner use is free for public repositories. The job skips
before runner allocation if visibility becomes private. No larger/self-hosted
runner, cache, artifact upload, deployment, secret or privileged PR trigger is used.
Container credentials are public synthetic fixtures, valid only in that job.

The pipeline runs existing portable export/gateway/relay tests, object recovery
tests, fresh migrations and synthetic database restoration. It does not claim
full pgTAP, native media parser, Xcode, real Auth/Storage, Google or hosted recovery
coverage. Native26.4 CI remains deferred until its runner/toolchain is established.
Local command results, YAML validity and actual remote execution are separate in
TESTING.md. PostgreSQL uses the PostgreSQL license; official image-build scripts
and checkout use MIT. Container OS packages retain their upstream licenses. No new
development-tool dependency was installed on the owner's Mac.

## Release rollback / forward fix

1. Identify the app build/source, backend migration tip, configuration revision,
   affected records and last known good artifacts. Preserve current bytes, errors,
   permissions/history and unsaved work. Fence outbound workers; do not erase data.
2. Determine compatibility before replacing an app binary. Prefer additive backend
   fixes that support both installed clients; preserve RPC shapes, UUIDs, nil/zero
   semantics and expected-revision guards. If a prior app cannot read current local
   or shared schemas, stop that downgrade and prepare a compatible forward fix.
3. A Git revert changes code, **not database or local records**. Do not run destructive
   down migrations, recreate a team/owner, reset a provider or restore an old database
   over current state. Data repair/recovery is separately reviewed, owner-authorized
   and rehearsed in an isolated destination with identified divergence/loss.
4. Before reopening access, verify row/object completeness, UUID relationships,
   accepted pointers/history, missing/zero, RLS/grants and current revocations. Check
   fresh sign-in, denied/stale commands, draft Save/reopen and the affected UI path.
   Reconcile external Sheets/object effects before explicitly resuming a worker.
5. Record tested scope and remaining limits. Obtain separate release/production
   authorization; this runbook or a green synthetic job grants neither.

## Owner decisions still open

- School-owned restricted Shared Drive selected; coach is custodian. Folder, IT access and verified $0 capacity are pending.
- Owner storage amendment2026-10-17: existing Google storage may allocate at most
  10GB to private encrypted backup generations, leaving room for personal files.
  This is a budget cap, not configured uploads, media hosting or tested hosted
  recovery. Measure encrypted versions/capacity and preserve headroom; no automatic
  old-copy deletion is authorized while retention remains unresolved.
- `TODO_BACKUP_RETENTION`: retained versions and expiration/deletion policy. Nightly and after-game frequency is confirmed.
- `TODO_RECOVERY_RPO_RTO`: acceptable data loss and downtime, including authorization changes.
- Contact route selected: happybuddha1008@gmail.com. The coach is the custodian. IT contacts,
  additional handlers, response commitments and recovery authority remain as
  separately documented; choosing an email does not grant database restore access.

No defaults were invented. [Supabase's backup guidance](https://supabase.com/docs/guides/platform/backups)
distinguishes database backups from Storage bytes and recommends independent Free
project exports. Its [CLI recovery procedure](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
requires provider-specific handling; this synthetic drill does not verify it.

Account-deletion request receipts are authoritative account metadata in the private
database schema, linked to Auth UUIDs; they are separate from the four local stores.
Migration16 adds their schema/permissions to the synthetic archive/restore proof.
Request integration checks durable receipt readback through new connections, not
hosted disaster recovery or restored real Auth sessions. Actual deletion/receipt
retention and handling remain unresolved; no backup cleanup or data reversal occurs.

Worker-role preparation adds a cluster-wide recovery boundary. Database archives
retain object ACL references, not global role definitions/credential issuance.
Source role definitions and authenticator membership must be separately reviewed
and provisioned in a genuinely isolated destination before relevant archive restore.
The synthetic drill uses one fresh cluster for source/restored databases; it does
not prove cross-host role recovery, hosted secrets/Auth recovery or operational
revocation. Preserve trusted issuer/configuration references separately; never
include bearer/signing secrets in a public backup or diagnostic export.

## Shot captures (local preparation)

Shot-capture journals are separate version1 JSON documents. They preserve session,
event and correction identities plus pending outcomes. Copy/reload tests validate
an isolated destination against its expected context; failed validation leaves
source bytes intact. This is synthetic local recovery evidence, not hosted DR.
The explicit Using TeamStats → Export saved local drafts action now writes version2
with saved `shot-local-GAME_UUID.json` journals and the original four stores. Recovery
also accepts original version1 backups (which contain no shot journals). Validation
preserves session/event/change IDs, temporary roster identities, coordinates/baskets,
sparse pending FT answers, interrupted FG values/outcomes and all correction/Undo history.
Only validated local contexts whose game exists in the backup are eligible. Duplicate
game/session captures, shared contexts, malformed/truncated journals and occupied or
symlink destinations fail without replacing existing files. Restoring twice to the
same directory fails; it never merges journals or grants server authority.

Recovery tooling publishes to a new isolated folder only after staged actual loaders
validate every store; no in-app import or automatic upload is added. Quiesce editing
before exporting: individually atomic files are not a multi-file transaction. In-memory
unsaved input, separately preserved failed-save recovery copies, shared preparations,
outboxes, server attestations and credentials are excluded. Preserve those recovery
copies separately using their existing explicit action; never promote one silently.
The JSON export is not encrypted. Choose a private destination deliberately; the selected
encrypted Google10GB budget does not configure a destination, retention or cloud backup.

A local shot save failure offers explicit preservation of the pending document in
a separate atomic recovery file before reopening the newer saved capture. The copy
is not merged automatically and can be exported deliberately to a private location.
An oversized successor is rejected before becoming pending, because the ordinary
copy mechanism cannot preserve an over-limit document. Tests retain original bytes
and event IDs in both the reopened capture and isolated recovery copy.

Migration20's private append-only shot coverage attestations belong with authoritative
shot sessions/snapshots, assignments, decisions and receipts in database recovery.
They are never imported from a device backup. Recovery must preserve exact snapshot
and confirmation links, actor UUIDs and historical approvals; restored data alone
does not grant current recording/reviewer authority. No hosted restore was performed.
