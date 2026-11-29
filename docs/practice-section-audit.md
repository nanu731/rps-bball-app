# Practices audit

**After implementation, the same five reviewers scored Practices 98.2/100.** [Final scores and test evidence](#implementation-retest)

**Original audit, 60.6/100 at `33d2219`.** The manager’s fastest interaction is already the right one. Once the hoop and shooters are set, one tap records a make or a miss and advances the expected spot. The biggest gap comes after the last activity. Nobody can end the practice and open a single finished report.

The brief used for scoring was to create a practice, enter its activities, record 12 minute and 25 minute shooting, see shooting percentages and shot charts, and end practice with a report of what actually happened. A practice consisting entirely of ordinary activities must work. Historical product requests such as printable plans explain some current controls. The recommendations below use the narrower brief.

## Five independent scores

Each reviewer traced the whole path, scored independently, then received the five anonymized findings for a Council challenge. The role describes the reviewer’s emphasis. Everyone scored the same product on the same scale. Each kept their original grade after the challenge.

| Review perspective | Create /10 | Actual activities /15 | Record shooting /20 | Percentages and charts /15 | End and report /20 | Simplicity /20 | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| Coach planning and running practice | 10 | 11 | 18 | 8 | 6 | 5 | **58** |
| Manager recording at a hoop | 10 | 11 | 19 | 10 | 6 | 8 | **64** |
| Player reading the day’s results | 10 | 12 | 18 | 8 | 7 | 7 | **62** |
| Reviewer looking for avoidable choices | 10 | 10 | 18 | 8 | 6 | 6 | **58** |
| Reviewer checking whether results can be trusted | 10 | 10 | 18 | 8 | 4 | 11 | **61** |

The manager valued the one-tap recorder and Undo. The player found that closing a drill’s results can leave the first drill displayed. The coach found that the most prominent activity button only schedules it. The simplicity reviewer found that typing “Free-throw conditioning” can open an extra recording mode. The report reviewer identified the most consequential issue. Starting a hoop saves its lineup and puts the drill in the practice timeline before anyone records a shot. A final report built by renaming Results would inherit that mistake.

## Action-by-action decisions

The inventory covers the signed-in staff and reader paths, older data formats, and conditional actions for failed saves. Controls in the same row serve the same user decision. **Keep** means the action serves a required job. **Combine** means keep the behavior through a simpler entry point. **Only when needed** means the control earns its space in a specific state. **Remove from daily use** means take it out of the ordinary practice flow while preserving existing records.

### Find and create a practice

| Current action or element | What it does | Decision |
|---|---|---|
| Practices in the sidebar, dated practice rows, open a practice, Back to practices | Find today’s practice or revisit an earlier one. | **Keep.** One list should take staff and players to the same dated practice. |
| Next practice summary, plan preview, Open next practice, same item in list | Find the next session quickly. | **Combine.** Highlight the relevant row once. A second card and button can send the user to the same destination. |
| All, Upcoming, Past | Narrow the date list and reopen earlier sessions. | **Only when needed.** Keep past reports easy to reach. Default to today and recent dates. |
| Assigned-work or return-to-hoop shortcut | Take a returning manager back to the correct station. | **Only when needed.** A single Resume action is valuable when that manager has a hoop. |
| Refresh practices, status and retry feedback | Fetch changes from another device. | **Only when needed.** Refresh on opening and retain a visible retry after failure. |
| Add practice, date, optional name, Create, Cancel | Create a shared practice. Date defaults to today and the roster is available. | **Keep.** A date is enough. A title or attendance form would slow this down. |
| Existing practice warning, open existing practice, confirm creating another | Prevent a duplicate while allowing two genuine sessions on one date. | **Keep on collision.** |
| Repeated “Practice”, status and open labels on each row | Identify the row and whether the team can see it. | **Combine.** The practice name and date are sufficient unless the status changes a decision. |

### Plan and log the day

| Current action or element | What it does | Decision |
|---|---|---|
| Plan, Shooting, Activity stats, Results | Ask the user which tool to enter. | **Combine.** Open one activity list. Put Record on the relevant shooting activity and open the report from the practice. |
| Type activity name, choose suggestion, Add activity or press Enter | Append a planned activity and get confirmation. | **Keep.** Offer ordinary text plus the two named shooting options. Explicitly distinguish a scheduled activity from one performed. |
| Edit a planned name, move earlier or later | Correct the name or order. | **Keep under Edit.** Preserve separate occurrences if the coach repeats an activity. |
| Minutes, coach’s instructions and practice notes | Add detail to a plan. | **Only when needed.** Keep existing details readable. None should be required to enter or run an activity. |
| Practice timeline, Log a completed activity, suggested name, type name, Log completed activity | Add something the team actually did. Planned rows and actual records are separate. | **Combine.** Give each planned row a **Mark done** action and keep **Add activity** for an impromptu activity. Staff currently have to find a disclosure and enter the name again. |
| Receipt or validation after logging, save pending plan first | Explain whether entry succeeded and protect an earlier edit. | **Keep the protection.** Let staff log an activity without having to understand that two pieces of the screen save differently. |
| Correct a completed activity entered by mistake | A typo or wrong selection should be repairable. | **Missing from the completed-activity list.** Provide a contextual correction or Undo. Repeating a name can be intentional. |
| Record buttons above the plan, on Shooting, and on applicable shared plan rows | Open the same drill recorder. An unplanned start defaults to 12 minute shooting. The 25-minute route uses a saved plan occurrence. | **Combine.** Offer both formats from Add activity and one **Record** or **Resume** action per occurrence. |
| Add roster player to practice, select player, check uncertain addition | Let a manager include a late addition without losing prior shots. | **Only when needed.** Offer this at shooter selection if someone is missing. |
| Shared practice plan, Refresh shared plan, Share saved plan, shared version and earlier versions | Read another copy of the plan or reconcile an older saved plan. | **Combine.** Read one current plan. Keep recovery and older versions available where existing content depends on them. |
| Print / Save PDF, print shared plan, copy plan to a new date | Print the coach’s sheet or reuse a plan. | **Remove from daily use.** A single optional print action on a saved plan suffices if the coach still uses paper. |
| Upload PDF, enter title, choose file, save or share validated draft | Distribute the coach’s document. | **Remove from daily use.** An existing attachment can remain accessible on its practice. |
| Open, retry or download a specific PDF version | Read a previously supplied plan. | **Only for an existing attachment.** |
| Check shared-plan status, retry same share, retry upload reservation, check upload status, restart after confirmed failure | Recover an uncertain file or plan operation without duplicating it. | **Only on failure** if file sharing is retained. These are recovery actions, not steps in recording a practice. |
| Copy practice link, add date to calendar | Send a shortcut or export an event. | **Remove from daily use.** Neither records an activity nor affects the report. |

### Record at a hoop

| Current action or element | What it does | Decision |
|---|---|---|
| Select hoop, select players in shooting order, Start rotation 1 | Establish who and where the manager is recording. Players already at another station are identified and unavailable for double selection. | **Keep.** Other managers must be able to work in the same practice at different hoops. |
| Rotation preview, current shooter, rotation number and next spot | Tell the manager whose attempt the next tap records. | **Keep the current state prominent.** The full rotation description belongs at setup. |
| Make, Miss, automatic spot alternation, last attempt and counts | Record one shot and immediately confirm who took it and where. | **Keep.** One ordinary shot should take one outcome tap. |
| Choose shooting location manually | Correct the next spot if the player breaks the expected order. | **Keep nearby.** The routine alternating sequence needs no location tap. |
| Next shooter, Next rotation, Finish drill | Follow the coach’s call and finish a station after four or seven rotations. | **Keep.** Make the scope clear with **Finish this hoop** wherever the action only finishes one group. |
| Edit group, add or remove a shooter, Resume rotation where group editing is offered | Handle an unexpected personnel change. | **Only when needed.** Preserve earlier shots under the original player. |
| Undo last attempt | Fix an accidental tap without stopping play. | **Keep beside Make and Miss.** |
| Correct totals by player and rotation, adjust makes or misses, select a shot, move it to another player | Repair missed entries and wrong-player credit. Some corrections carry an estimated location. | **Only when needed.** Keep it one step away and retain the estimated-location label. |
| Run selector, start another run, resume earlier hoop run | Distinguish repeat drills and older recordings. | **Only on a real repeat or an existing older run.** Keep each occurrence distinct within the report. |
| Station ownership, change recorder, take over | Prevent two devices editing the same station and handle a handoff. | **Only on a conflict or handoff.** A routine practice-wide Assign recording staff form is unnecessary for choosing a hoop. |
| Save hoop to practice, check last save, count held changes, Back to practice | Make this device’s recording available to teammates. Later shots can be held on the recorder until saved. | **Keep unmistakable save feedback.** Surface held changes when leaving and when finishing. |
| Download held hoop entries, recover hoop entries, use the saved hoop, retry an uncertain save | Recover a manager’s work after interruption. | **Only on failure.** The option to preserve unsaved attempts is necessary. |

### Read results and end the practice

| Current action or element | What it does | Decision |
|---|---|---|
| Timeline of actual activity entries and shooting runs | Reconstruct the order of practice. A recorded setup event currently qualifies a drill for the timeline. | **Keep the timeline and fix its meaning.** A lineup alone cannot establish that the drill was performed. |
| View shooting results, Close shooting results, first run shown by default | Inspect one occurrence. On Results, closing the selection falls back to the first run. | **Combine.** Show a summary for each occurrence and expand or collapse its details truthfully. |
| All included players or individual player, team totals and per-player makes, misses and attempts | Find how a group or an individual shot. | **Keep.** Display a percentage beside the underlying makes and attempts. |
| View shot chart for a player, Back to totals | Inspect the marks from that player’s attempts. | **Keep.** Link from the player’s row in that drill’s results. The broader Stats area can continue serving cross-practice comparisons. |
| Court, make/miss marks and key, estimated marks, Previous marks / More marks, table of makes, misses and attempts by spot | Read location and outcome, including crowded charts or users who read a table. | **Keep.** Show paging when needed. Add per-spot percentage next to its denominator. |
| Notice about how percentages are calculated | Suggests that percentages are present. The two requested drills show counts in the dated results and chart table. | **Replace with the actual number.** For example, 3/5 is 60%, 0/4 is 0%, and zero attempts gets a dash. Aggregate makes divided by aggregate attempts gives the team rate. |
| Save to team, saved version, save receipts, staff-only draft on applicable older flows | Share or recover the latest entries. | **Keep saving separate from declaring practice complete.** Staff can share while practice is underway. |
| Reload saved entries, download or restore unsaved entries, retry the same change | Recover unsaved session edits and reconcile an uncertain result. | **Only on failure or when unsaved work exists.** Never discard held entries to simplify the page. |
| End practice and reopen a finished report | Tell the team that practice ended and show everything performed that day. | **Missing.** Add one staff action and a stable report readable by players. Include every performed activity and every recorded drill occurrence, even when there are two runs of the same format. |
| No shooting, no attempts, or an unfinished hoop | Explain why a report has activities without results or has incomplete results. | **Required report behavior.** An activities-only practice is complete. For a shooting activity with no recorded attempts, show that fact. Identify known unfinished hoops and show the confirmed totals available. |

### Features outside the five jobs

| Current action or element | What it does | Decision |
|---|---|---|
| Activity stats tab, Create a stat to track, name, type, “What counts?”, add tracking rule | Build custom measures for activities. | **Remove from new practice entry.** A new activity needs only its name unless it is one of the two shooting formats. |
| Choose a player or team and a template, enter count, makes/attempts, timed value or note, save observation | Collect structured observations for custom activities. A drill with a familiar name can also receive a generic observation outside its shot recorder. | **Remove from new practice entry.** Route the two shooting templates to the hoop recorder. |
| Rule used, correct or cancel an observation, withdraw, undo last observation change | Manage generic observations. | **Only for relevant existing data** if historical correction is supported. The live shot recorder keeps its own Undo. |
| Other activity results and empty generic observation sections | Show legacy or custom measures in practice results. | **Show historical data when present.** Omit the empty panel on an ordinary practice. |
| Nine-spot shooting toggle, player, named spots, makes/attempts, percentage | Use an older recording format. | **Historical reading only under this brief.** Neither current drill needs nine spot names. |
| Free-throw conditioning tab, player, makes/attempts and percentage | Opens another recording format for historical data or when a plan uses this activity name. | **Remove the name-triggered editor.** The coach can still log free-throw conditioning like any other named activity. |

## Smallest workflow worth building

1. **Create or open today’s practice.** Date defaults to today. Staff see the activity list immediately.
2. **Add activity.** Type any name, or tap **12 minute shooting** or **25 minute shooting**. Mark a planned activity done once. Log an impromptu activity from the same place.
3. **Record** on the selected shooting activity. Pick hoop and shooters, then tap Make or Miss. Each hoop saves independently. Retain Undo, corrections and a visible save receipt.
4. **End practice** opens **Practice report**. Show actual activities in order, with shooting results attached to the corresponding occurrence. If a known hoop is unfinished, identify it and let staff decide whether to finish with the confirmed results available. A server cannot know the exact count of attempts held offline on another iPad.
5. **Reopen the dated report** from Practices as staff or player. Show a makes/attempts percentage for the team and each shooter, with each player’s chart one tap away. Limit correction actions to authorized staff.

**Acceptance checks before calling the simpler design complete**

- A coach plans two activities, skips one, and logs a third on the fly. The report includes exactly the two performed activities in order.
- An activities-only practice ends normally and reopens for a player without an empty shooting panel.
- Starting a hoop and entering no shots never presents the drill as confirmed complete. Staff can still log that a drill happened without charting it.
- Two managers record at different hoops. Confirmed counts, corrections and Undo reconcile across devices. An outstanding hoop is identified before ending. Returning to a recorder preserves entries awaiting save.
- Both formats and two separate runs of the same format stay distinguishable. Four rotations finish 12 minute shooting and seven finish 25 minute shooting. Finishing a single hoop leaves practice open.
- A player can reopen the report, see each occurrence, read percentages including zero and no-attempt cases, open a player chart, and return to the same place.

## Verification

Five read-only source reviews used Matt Pocock’s research approach, ECC click-path auditing and an LLM Council peer challenge. The shared evidence includes signed-in hosted browser checks and seven local Chrome checks. The grades are judgments about fit to the five jobs, not a percentage of tests passed.

On the existing nonproduction TEST ONLY practice, an authenticated owner opened Plan, Shooting, Activity stats and Results. A separate read-only viewer opened the practice and its results. Both opened a player chart with the column headings Spot, Makes, Misses and Attempts. Closing shooting results left a chart button visible for both. The owner had no End practice button. These were read-only checks at an emulated iPad viewport.

Seven local browser checks passed on the audited source or its bundled preview. They covered plan entry/save/reopen and print UI, simulated team sharing, planned versus performed activities, player-specific charts, alternating locations and corrections, quick recording with Undo, and separate hoop groups in the earlier preview. The last check is specific to the prototype. The dedicated signed multi-account test for both formats was inspected in source. A live two-iPad finish, a physical iPad, actual PDF delivery and a new hosted practice write were outside this audit.

**Implementation evidence** · [Practice list, staff actions and save controls](../web/src/WebSessions.tsx) · [Activities, timeline and Results](../web/src/Practice.tsx) · [Shared plans and PDF paths](../web/src/PracticePlans.tsx) · [Four- and seven-rotation formats](../web/src/practice-shooting.ts) · [Hoop recording and corrections](../web/src/SpotShooting.tsx) · [Cross-device saving](../web/src/SharedSpotRecorder.tsx) · [Chart and location table](../web/src/SpotChart.tsx) · [Signed multi-account integration scenario](../web/tests/shared-local.spec.ts)

## Implementation retest

The original five reviewers used the original six categories and weights. Grades measure how closely the practice section serves the requested jobs.

| Perspective | Create /10 | Activities /15 | Recording /20 | Stats /15 | End and report /20 | Simplicity /20 | Before | After |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Coach | 10 | 14 | 20 | 15 | 20 | 20 | 58 | **99** |
| Manager | 10 | 15 | 19 | 15 | 20 | 19 | 64 | **98** |
| Player | 10 | 15 | 19 | 15 | 20 | 20 | 62 | **99** |
| Simplicity | 10 | 15 | 20 | 15 | 20 | 18 | 58 | **98** |
| Data integrity | 10 | 15 | 20 | 15 | 18 | 19 | 61 | **97** |

The main remaining usability deductions concern the open practice. Planned activities and impromptu completions are grouped separately until the chronological end report appears. The activity input offers two actions and two shooting shortcuts. Early hoop finish sits behind a disclosure. A hoop must start online and can hold up to 100 changes before the recorder needs to save.

### What was exercised

- A signed-in coach created a practice with only a date. Two staff marked the same planned activity done concurrently and could continue logging. The second staff member corrected a completed activity. The practice ended with an activities-only report.
- The signed shooting flow ran four rotations for 12 minute shooting and seven for 25 minute shooting. Separate occurrences retained their own totals and charts.
- With one made shot saved, a coach ended practice while another tablet held a miss offline. The player’s report identified the pending hoop and showed 1/1 (100%). A different tablet using the same account could not sign off. The original tablet reconnected and saved. The same open player report updated to 1/2 (50%) and offered team and individual charts. An unperformed planned drill stayed out of the report.
- The production build, 52 unit tests and 38 default browser checks passed. That browser configuration skipped 48 conditional checks. Four signed practice journeys were run separately against a disposable local database. The database integration suite also exercised permissions, concurrent registration, late saves and correction history.

These were local browser and database checks. A physical iPad and the hosted release still require testing. A permanently lost recording tab can leave a hoop marked pending; its unsent shots cannot be recovered from the server.
