# TeamStats product context

## Positioning

One high-school basketball team's practice-and-game planning, capture and review
workspace. PROJECT_DIRECTION.md records confirmed direction and pending owner
questions; it is the current planning source of truth.

## Team hub

Game stat tables initially rank players by points + rebounds + assists (PRA), highest first. Column headers reverse the sort. Per-game averages exclude DNPs and distinguish missing values from recorded zeroes. In My stats and Team stats, game trends start at points and run in date order through charges drawn. Every approved member can view trends. Only the owner and active coaches can download game, season, and individual-player CSVs.

Announcements is the signed-in home. The side menu lists Announcements, Games, Practices, Stats and Roster, followed by Settings. My profile sits at the bottom. Narrow screens use a Menu button. Settings holds appearance, staff assignment reminders and authorized team management. My profile holds verified account details, team switching and sign-out.

Players open Games for box scores and shot charts, Practices for the plan and drill results, Announcements for team messages, or Roster. Staff open Games for Results or Record stats. Game shot recording opens from the selected game. Coaches and managers can post team announcements; approved players can read them. Stats opens to My stats for linked players and Team stats for everyone else. A linked player sees their own averages, totals, shot charts and recent game reports. An unlinked player can open My stats for linking guidance. Linked players can also choose View my stats in My profile to open the same Stats page. The existing Games → My stats shortcut also works. Account approval and access recovery stay available to the owner. Stats shows each player’s per-game averages, player and team totals, and filterable game shot charts from published results. Drill recording and team results live inside the dated practice. Inside Stats, Game stats and Practice shot charts are separate. Every approved member can view the team’s practice chart and filter by player, shooting drill and practice date. My stats limits the same chart to the linked player.

## Operating context

Coaches prepare practices and choose collection priorities. Managers record practice
shooting and selected game observations; players and coaches view the latest saved results. The confirmed primary product is a responsive React/TypeScript
web app for phone, iPad and desktop with existing Supabase; Swift remains legacy.
The pilot includes practice plans/PDFs, two reusable shooting templates (12 minute shooting and 25 minute shooting),
game shots, coach-selected events and player box scores. Possessions and paint touches are historical or game-specific.
In a court-recorded game, one Make or Miss supplies both the shot chart and the player’s shooting line. Undo and corrections update both. Official entered totals take precedence where an independent box score already exists. Our-team shots are player-attributed; opponent shots are team-only. New games select the full roster by default. Shot charts start in Quarter 1 and the recorder can advance the quarter without tracking time. Simple reusable collection templates are confirmed. Future coach-selected drill protocols remain unresolved.
The web pilot is implemented under web/ with local and signed isolated-service
checks documented in web/README.md. SwiftUI/Supabase remains preserved legacy work.
Source and local evidence do not establish hosted deployment or device acceptance.
Budget: strictly $0. Do not activate services based on assumed free allowances.

## Confirmed finished web experience — 2026-11-17

Email/password accounts require email verification and owner-approved team access,
with password recovery, sign-out and continuing sessions. Players view their own,
other players' and team statistics/shot charts, practice plans and practice stats.
Both individual-game views and season totals are required. Coaches and managers
save practice plans, practice results and game stats directly to their team. A correction takes effect on the next Save. Keep the author and history of each saved version. Coaches and managers have identical plan and
statistics permissions, including access to saved practice plans and attachments. The owner retains every
capability while also serving as a manager.

Signup collects first and last name and a requested Player, Manager or Coach
role. All new signups request the owner's existing Rutgers Prep team in the
current nonproduction project, using its trusted, privately configured identity.
After email verification, applicants wait on a clearly labeled preview
with feature guidance and no real team data. Notify the privately configured
owner email of each verified access request; the owner reviews the applicant
and confirms or changes their role through authenticated administration. Email
verification and requested roles never grant team access. Preserve existing
approved accounts, prevent duplicate requests, and keep pending requests
reviewable if email delivery fails. Approval activates only the permissions
confirmed by the owner and enforced by the server.

In daily Practices, staff enter activities and select the 12 or 25 minute shooting
format when they need a recorder. Staff can mark a plan item done or log an
impromptu activity. Players can read the plan and each ended practice report.
Older plans, PDF attachments and recorded custom stats stay accessible.
The report contains performed activities, team and player percentages and charts,
and identifies hoops still waiting to confirm their final save.
Keep published results separate from staff drafts and independent statistical
sources separate in season totals. PROJECT_DIRECTION.md records the delivery
sequence and acceptance requirements. These are confirmed requirements, not
evidence of completed authentication, uploads, permissions or season views.

## Evidence on hand

Existing source, backend contracts and TESTING.md record native/local/hosted checks
with scoped limitations. PRD.md and native planning ledgers are historical reference.
They do not prove browser, handwriting or courtside acceptance. PROJECT_DIRECTION.md defines the four- and eight-rotation shooting protocols for new practices. Each run belongs to its dated practice, including repeats. After staff save, all approved members can view its totals and player shot charts.

## Product principles

Preserve the approved maroon sports ledger, compact aligned viewing, spacious touch
entry, calm scoring notices and accessible horizontal statistics. Follow
DESIGN_SYSTEM.md; native details need browser adaptation. Use Impeccable,
apple-design and UI/UX Pro Max without a competing visual system.
Record evidence before interpreting it. Missing is not zero; saved is not reviewed.
Retain source/history, current server authority and user corrections. OCR/voice
proposals require review. Preserve native work and original records.

Unknown owner facts stay visible: TODO_DRILL_PROTOCOL for future drills,
TODO_TEAM_ROSTER, TODO_OFFICIAL_MAROON_HEX.

## Recording a game at two stations

Select the game-day roster, then claim Box score stats or Shot chart. Each station saves its own observations and confirms End game. The coach can read the first finished station immediately. Both stations record our players individually and the opponent as a team. The owner can reassign either seat. Only the team owner can hold and finish both stations in the same game. Each confirmation records who finished that station. When both finish, the report lists shooting differences and uses chart shooting alongside the remaining box stats. Players marked DNP stay in the game archive and do not count toward per-game averages.
