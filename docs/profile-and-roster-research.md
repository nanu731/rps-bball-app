# My profile and Roster

Decision note for the three-person iPad pilot, November 29, 2026. Recommendations only.

## What TeamStats has today

- My profile shows the account email, name and approved role when available, password reset when enabled, sign-out, a sign-in check and a team picker for multi-team accounts. A linked player gets **View my stats**. A confirmed unlinked player currently gets linking guidance inside Stats, while the profile shortcut simply disappears. [Profile and account controls](../web/src/Connected.tsx) · [Stats and profile shortcut](../web/src/Stats.tsx)
- Roster shows active player names, jersey numbers and optional photos. Coaches and the owner can add a player by hand, edit details, and remove a player from the current roster with confirmation. Managers and players can look people up. The owner links a login to an existing roster identity. Signing up creates no player entry. [Roster](../web/src/Roster.tsx) · [Project direction](../PROJECT_DIRECTION.md)
- Team Stats already supports player-specific chart filters. The team averages and totals also display multiple players. A future shortcut promising one player's full results would need to carry the selected player across those views. [Stats](../web/src/Stats.tsx)

## Evidence that informed the shortlist

| Question | Primary-source finding | Implication for TeamStats |
| --- | --- | --- |
| What belongs to a sign-in account? | GameChanger puts a user's name and email in account settings. Spond distinguishes the personal account name from the name administered within a group. [GameChanger account details](https://help.gc.com/hc/en-us/articles/115005457566-Editing-User-Account-Details) · [Spond personalised settings](https://help.spond.com/app/en/articles/114862-personalised-settings) | Show the account holder their private email and approved role. Give jersey and roster-photo edits one home on Roster. |
| Can the coach prepare a roster before signup? | GameChanger treats entering the player's name and jersey and adding an account contact as separate actions. Its career stats require a player relationship for each included team. [GameChanger adding players](https://help.gc.com/hc/en-us/articles/115005444183-Adding-Players) · [Updating career profile teams](https://help.gc.com/hc/en-us/articles/29734091638797-Updating-Your-Career-Profile-Teams) | Keep manual entry and owner-confirmed linking. A player should be able to tell whether they need help linking or simply have no results yet. |
| When does a control earn space? | Hick’s Law relates decision time to choice complexity. Nielsen’s heuristics favor visible system status and recognition. [Hick’s Law](https://lawsofux.com/hicks-law/) · [Nielsen’s heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) | Show one relevant next step when something needs attention. Leave routine roster lookup free of account-management controls. |

## Ideas considered and pilot decision

| Decision | My profile | Roster |
| --- | --- | --- |
| Keep | Name when available, private verified email, approved role. **View my stats** for linked players. Password reset when available, sign-out, team switching only for multiple memberships. | Full name, consistently placed jersey number, existing optional photo. **Add player** for coach and owner, **Edit** beside the player, removal inside Edit with history retained. |
| Change first | For a confirmed unlinked player, show “Ask the team owner to connect your account to your name on the roster so you can see your stats.” Show this only after a successful check. A failed check needs a retry. A linked player with no results should still reach My stats. | Keep the current list for the pilot. Observe whether the manager can identify a player from a jersey number alone. |
| Test before building | A read-only roster name and jersey beside **View my stats** if players struggle to recognize a mistaken link. Reserve the existing **Check sign-in** for recovery if testers mistake it for a required step. | Try making the name a visibly tappable link into Team stats for that player. Keep **Edit** separate. Use the roster ID so similar names and jersey changes resolve correctly. Show a clear empty state for the selected season when appropriate. |
| Leave out for now | Bio, username, second profile photo, profile-completion checklist, badges, public profile, personal stat cards, self-selected permissions. Appearance and role administration already belong in Settings. | CSV import, search, sort menus, position and class-year filters, height, rankings, per-row averages, phone/email directory, account-link status visible to teammates. Game-day availability belongs with the game. |

## Smallest useful trial

1. Give an approved, unlinked test player the iPad. Ask where they would find their own shooting numbers and what they would do if they were missing. After linking, repeat using a player who has no recorded results. The two cases should be distinguishable.
2. Give the manager a jersey number and ask for the player's name. Observe where they look before changing order or adding search.
3. Ask the coach to find that player's last saved game numbers, starting on Roster. If they tap the player's name or must find the same player twice, prototype the shortcut and repeat. If the current route works easily, keep it.

Confidence is highest for the existing permissions and the gap in profile feedback, both visible in source at b0a0fb6. The value of a teammate shortcut or a different jersey layout is a usability hypothesis awaiting real team use.
