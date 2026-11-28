# TeamStats native design system

> Current direction (2026-11-11): preserve this palette and approved sports-ledger visual language for the proposed web app. Native controls, SwiftUI APIs and past device receipts below are implementation-specific reference, not requirements to avoid browser components. Use PROJECT_DIRECTION.md and docs/agents/ui-ux-workflow.md for the active workflow.


Rutgers Prep maroon is owner-confirmed. These provisional sRGB values are our
accessible implementation palette, not an official school hex specification.
Web logo: the supplied [Rutgers Prep helmet](web/src/rutgers-prep-helmet.png); final icon: `TODO_APP_ICON`; actual roster: `TODO_TEAM_ROSTER`.

| Semantic role | Light | Dark | Use |
|---|---|---|---|
| Primary accent | #7A1F3D | #E39BAD | AccentColor asset; links, navigation, selected controls |
| Filled accent | #7A1F3D | #B4496B | TeamStatsStyle.filledAccent; prominent buttons/switches with white labels |
| Surfaces/primary text | System semantic colors | System semantic colors | Native lists/forms; avoid maroon backgrounds everywhere |
| Supporting text | Primary at75% opacity | Primary at75% opacity | TeamStatsStyle.secondaryText; readable metadata and explicit missing-value prompts |
| Error text | #B42318 | #FF6961 | TeamStatsStyle.errorText plus text/icon; saveable entry discrepancies use the calm notice below |
| Warning/success | System orange/green plus text/icon | Same semantic roles | Brand color never establishes a validation or permission state |

Calculated WCAG sRGB contrast: light accent against white10.04:1; dark text accent
against #1C1C1E7.74:1; white against dark filled accent5.11:1. Dark filled accent
against #1C1C1E3.33:1. These sample pairs are arithmetic evidence, not rendered
acceptance for every system material/disabled state. Appearance inspection remains
required. The brighter dark text accent must not fill white-label buttons.

Sample error-text contrast:6.57:1 on white and6.03:1 on #1C1C1E.
Supporting-text compositing gives approximately10.37:1 on white and9.97:1 on
#1C1C1E. These are sample arithmetic pairs, not full rendered accessibility acceptance.

Use system text styles/Dynamic Type, monospaced digits for aligned counts and
labels naming the player/team/field. Modified screens use8/16/24-point spacing,
minimum44-point controls and flexible wrapping. Keep table scrolling and keyboard
Save safe; no fixed-height warning block that hides inputs. Native forms, lists,
sheets, alerts, toolbars and purposeful SF Symbols carry hierarchy. iPad uses
sidebar/detail where useful and bounded readable text; narrow windows adapt.

Pending shows progress and freezes affected inputs; a server reply alone confirms
permission/completion/review/publication. Duplicate taps must not duplicate writes.
Failures retain recoverable input with plain errors/Retry; confirmed denial hides
protected content. Dirty navigation offers Keep editing/explicit discard. Loading,
empty, pending admission and errors have distinct next actions.

Motion remains native/restrained, respecting Reduce Motion. No decorative glass
cards, gradients, emoji headings, web components, invented branding or chart
conclusions. Existing legacy spacing and all representative screens remain in the
final visual audit; the palette change alone is not visual acceptance.

Routine team tasks must be available outside administrative tools. Account holds
sign-in/configuration; owner/delegate controls stay protected. Local drafts remain
visibly separate from official shared games. Clip downloads are optional; already
delivered copies cannot reliably be recalled, while future remote access checks
current authority. Full films open Hudl independently, never upload here.

Baseline: [Apple accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility),
[layout](https://developer.apple.com/design/human-interface-guidelines/layout), and
[split views](https://developer.apple.com/design/human-interface-guidelines/split-views).
Installed apple-design, ui-ux-pro-max SwiftUI and design-system guidance are adapted
to native platform controls; conflicting web recommendations are excluded.

Representative local visual acceptance at source4da97b6: both26.4 device families
rendered readable maroon/system light/dark screens; five preferred-text increments
and settled landscape captures inspected. iPhone native scrolling reached large-text
form footer; iPad keyboard-visible new-game Save passed. These limited local views
do not accept every entry/Team/player/PDF screen or VoiceOver/Reduce Motion. Unreliable
app-control automation requires the recorded manual checks; no visual redesign was
inferred from an input-tool failure. Screenshots remain private.


Recovered native acceptance,2026-10-13: explicit neutral Keep editing actions remain
visible in confirmation popovers; compact team navigation uses the native preferred
detail column only after matching server selection. Authored-play controls use native
ViewThatFits horizontal-to-vertical fallback, retaining intrinsic Play/Replay labels
and accessible step actions. Inspected XXXL iPhone playback and iPad keyboard-visible
paint Save are readable; earlier light/dark/landscape checks retain their limited
local scope. Maximum accessibility size, VoiceOver, Reduce Motion and every connected
screen remain separate acceptance checks. No decorative loading delay or custom
scroll physics was added.

Local game venue/type metadata now uses native primary text after a visible native
contrast finding; its subheadline size still gives hierarchy. A full native audit
pass remains unestablished after the narrow repair. Do not infer accessibility
acceptance from source colors or screenshots alone.

Maximum accessibility text/dark iPad playback controls are reachable in portrait,
with native vertical button fallback and inspected readable labels. Rotation remains
unverified: the strict actual-window test retained portrait dimensions. This limited
view does not accept every entry screen, VoiceOver or Reduce Motion. Original
simulator appearance/text settings were restored; no broad redesign was inferred.

## Approved game-ledger slice —2026-10-15

Owner approved prototype21eccd4 with a calmer scoring notice and hidden horizontal
indicator. Local game details now use a maroon product strip, explicit white-on-dark
matchup, honest saved points subtotal/coverage and local provenance, then underlined
Game/Box score/Enter stats sections. No opponent box-score total is invented. Other
app screens retain their existing design until separately scoped.

Entry uses one “Check scoring” informational notice first in its scrollable header,
above compact game context and mode controls. A small native
info symbol, headline and secondary supporting text replace the urgent red block.
Single-player details are immediate; multiple-player detail uses native disclosure.
No modal, acknowledgment, focus move, custom live announcement or save blocking
for discrepancies. Invalid numbers/save failures retain actionable error treatment.

Read-only tables separate compact aligned observations from explicit player editing.
Numeric entry adds native plus/minus buttons and retains direct typing/missingness.
Horizontal scroll indicators are hidden with the axis-specific SwiftUI modifier;
vertical indicators remain native. One horizontal scroller aligns headings and rows;
geometry pins local player identity without replacing native gestures. Header stays
outside vertical row scrolling. All cells label player/stat/value accessibly.

Use scalable system type/columns and wrapping. The entry header has a shrinkable
200-point maximum; expanded notice scrolls, mode controls stay outside it, and Save
remains a native keyboard-aware safe-area action. Pinned identity columns are capped
at40% of available width, leaving statistics reachable at larger text sizes. Native acceptance for this new slice is tracked separately in TESTING.md;
prototype browser evidence alone is not native verification.

Native acceptance follow-up: use page sizing for the local box-score sheet so the
roster retains usable vertical space on iPad at accessibility sizes. Scale derived
columns as well as numeric columns; keep their headings in the same caption style.
At accessibility sizes place swipe guidance in Entry guidance rather than using
additional fixed space above the roster. Do not cap system text size.

In the pinned player column, use the full native Review photo label when it fits
and the system photo icon when it does not. Keep the complete player-specific
accessibility name and a minimum44-point target; never fragment a long action
label into character-sized lines or cap Dynamic Type to make it fit.
