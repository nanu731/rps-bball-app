# TeamStats redesign and announcements checklist

Planning brief · November 23, 2026. The owner requested a new UI and a place for coaches and managers to post announcements. The layout, editorial rules and sequence below are recommendations to prototype.

## Choose a reference

Start with a **team bulletin**. A player opening the app before practice can read what changed and open the plan in one visit. Make the first screen recognizable as Rutgers Prep basketball through a maroon team masthead, clear dates, strong score typography and restrained dividers. An upcoming practice and the latest team message deserve more room than navigation. A player opening the same app after a game can reach the box score directly from its result.

Two other viable starting points are a **scoreboard** with the latest game and links into player statistics, and a **session workspace** with the active practice or game and a large recording action. Use the scoreboard for Results and the session workspace inside an event. A scoreboard-first home is less useful on a practice day, while a recorder-first home spends players’ attention on tools only staff can use.

## Reference board

| Reference | Observed pattern | Decision for TeamStats |
| --- | --- | --- |
| [TeamSnap team playbook](https://helpme.teamsnap.com/article/1864-how-to-manage-what-information-displays-on-team-rosters) | The classic team Home includes manager announcements. | Primary home template. Put the latest staff message where approved players land. |
| [Spond posts](https://help.spond.com/app/en/articles/118471-posts) and [Spond Home](https://help.spond.com/app/en/articles/765343-home-screen-spond-app) | A post has a title and body. Upcoming events and posts have distinct places. | Use a short composer and keep the next session visible beside or below a notice. |
| [sportsYou coach guide](https://help.sportsyou.com/en/articles/5599528-get-started-quick-guide-for-coaches) | Feed posts, calendar and chat serve different jobs. | Keep announcements readable as a staff bulletin. Defer chat, reactions and comments. |
| [Rutgers Prep basketball](https://www.rutgersprep.org/athletics/rutgers-prep-athletic-teams/winter/rutgers-prep-boys-basketball) | Upcoming events identify opponent, time, venue and home/away. Recent scores form a separate section. | Follow the school's terminology and the owner's maroon reference. Show only confirmed session details. |
| [MaxPreps Rutgers Prep](https://www.maxpreps.com/nj/somerset/rutgers-prep-argonauts/basketball/) | Final scores lead directly to the box score. The same page also mixes in editorial recaps. | Give each published result one clear route to its numbers. Keep public news coverage outside the team workflow. |
| [NBA box score](https://www.nba.com/game/0042400407/box-score) and [Rutgers University box score](https://scarletknights.com/sports/mens-basketball/stats/2026-27/bryant/boxscore/16510) | A game has a stable identity across detail views. Team totals, player lines and specialized comparisons appear at different levels. | Keep the game header when switching between box score and shot chart. Start with the columns people look up most. |
| [WNBA team profile](https://www.wnba.com/team/1611661324/minnesota-lynx) and [Rutgers University roster](https://scarletknights.com/sports/mens-basketball/roster/2026-27) | Jersey number anchors each player's row. The college roster also links names and offers richer bios. | Keep one roster list. Use jersey, name and optional team photo, with a path to player results. |
| [GameChanger basketball scoring](https://help.gc.com/hc/en-us/articles/360051504411-Basketball-Full-Stat-Scorekeeping) and [editing plays](https://help.gc.com/hc/en-us/articles/30557078509709-Edit-Plays-Basketball) | Recording starts within a game. The scorer can undo the last play and correct an earlier one. | Keep player selection, court, Make/Miss, latest attempt and Undo together on iPad. |
| [MOJO practice planner](https://mojosports.zendesk.com/hc/en-us/articles/38888559411987-How-do-I-edit-an-existing-practice-plan) | A scheduled practice opens an ordered list of drills with duration controls and an explicit Save. | Players read the agenda. Staff edit from the same practice. |

Method: compared public pages and official guides across team communications, school identity, basketball results, roster lookup and courtside recording. Firecrawl and Exa were unavailable, so research used web search and direct page reads. The prior ESPN screenshot remains a visual reference for compact tables. Confidence is high in the documented patterns and moderate in their fit for this team until representative users try them.

## First prototype

On a phone, show team identity, latest announcement, next practice or game, then latest published result. Let the title and message carry the visual weight. Use one text link to the announcement archive. On a wider screen, place the bulletin and next session side by side. If no announcement exists, move the next session up; staff can still find the posting action. If there is no upcoming session, keep the roster and results reachable. Use a distinct Practice or Game label and a date so users can tell them apart without relying on color.

Retain the signed-out sign-in page and the data-free awaiting-approval preview. Signed-in staff should be able to resume an existing recording directly from its session. Use Taste for art direction, composition, typography and screenshot critique. Use the established Impeccable, Apple Design and UI/UX Pro Max workflow for dense editing, focus, touch feedback and accessible navigation. Keep both light and dark appearances. No purchased template or new dependency is needed for the prototype.

The [interactive preview](team-home-preview.html) uses synthetic data in one browser tab. Two Chrome journeys check phone posting and tablet-sized recording. Actual shared devices and hosted permissions remain separate checks.

## Work checklist

- [x] Compare team bulletin, scoreboard and recording references. Select a primary template for each task.
- [x] Prototype Team Home on phone and iPad with one player view and one staff view. Use synthetic fixtures, including a long notice, no announcements, no upcoming session and no published results.
- [x] Prototype the announcements loop. Coaches, managers and the owner see **Post announcement**. Use a title, message and one Post button. Show posting feedback, then the actual published post with author and date. Preserve text on failure and prevent duplicate submissions on retry. All approved members can open **All announcements**, newest first.
- [ ] Confirm editorial defaults before implementation. Proposed: authors can correct their own posts, the owner can withdraw any post, ordinary players read only. Start with in-app delivery. Only add pinning or outbound alerts if the team needs them.
- [ ] Implement private, team-scoped posts with existing server-confirmed roles. Verify coach, manager and owner posting; player read-only; pending, removed and other-team users denied. Verify a post appears for a second signed-in member on another device. Keep roster editing limited to coaches and owner.
- [x] Prototype **Practice → Spot shooting** on iPad using the [four confirmed rotations](../PROJECT_DIRECTION.md#confirmed-new-direction). Choose the hoop and its players once. Keep the hoop and current rotation visible. For paired spots, offer two labeled locations; for rotation 4, select the top of the key automatically. Let the manager tap Make or Miss beside the shooter's name, see whose attempt was recorded and Undo a mistaken tap. Advance rotations explicitly.
- [ ] Replace nine-spot setup in the new-practice flow with the fixed Spot shooting template. Prototype one active shooter per hoop, 60-second turns on the coach’s call, alternating locations, player reassignment and corrected totals. Keep older records readable.
- [ ] Support a pre-uploaded plan and a name-only **Add activity** action during practice. Show the practice as an ordered list of completed activities. Open Spot shooting results from its row; support a separate second run if needed.
- [ ] Extend the current single-recorder session contract to accept independently authorized hoop recordings. Test two managers saving from separate devices in the same shared drill, including retry without duplication, a two-player hoop waiting for a three-player hoop, and combined results. Verify each attempt stays with the right player, hoop, rotation and spot, including an elbow used in two rotations. Check that switching rotations preserves earlier attempts and that each player's makes and misses match the practice results.
- [ ] Apply the new navigation and styling to practice agendas, games, roster and results. Preserve direct access, existing drafts, score/shot-chart distinctions and all working permissions. Redesign the recording screen last, with a saved attempt and Undo as regression checks.
- [ ] Test three real tasks: a player finds the latest notice and practice plan; a manager posts a change and resumes recording; a coach opens a player's shot chart from a game. Exercise phone, iPad and desktop, keyboard navigation, enlarged text, dark mode, denied access, slow saves and failure recovery. Record observed trouble before broad rollout.
- [ ] Review the finished screens and test evidence. Stage any database change and frontend deployment separately under the existing nonproduction approval process.
