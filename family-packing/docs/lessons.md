# Lessons

Mistakes we do not want to repeat. Read before starting a task. Add one line when a mistake happens twice, or once if it was costly. Every line names its cause. A founder prunes this file monthly; delete lines whose reason is gone.

Format: `- YYYY-MM-DD | what to do (or never do), and why | PR or issue`

- 2026-11-21 | The Claude Project's synced copy of this repo lagged GitHub by days (it still showed decisions.md and plan.md after they were removed). When repo state matters, read GitHub, not the Project's synced copy. | harness PR
- 2026-11-22 | On a new Mac, install the GitHub CLI and sign in (`gh auth login`, then `gh auth setup-git`) before the first session. Without it, session-start can't read the issue, CI or open PRs, and `git pull` fails; W2-07 lost its start to this. Sign-ins that need a browser work as device codes (`gh auth login --web`, `eas login --device`), since founders can't type into Claude's terminal tabs. | W2-07
- 2026-12-13 | On a new Mac, open Xcode once and let it finish installing components before a session that needs the iOS Simulator or Swift. Until then both fail with a license or first-launch error, and W3-06 lost its simulator run to this. | W3-06
- 2026-12-13 | With `usePreventRemove`, replay the blocked back only after a render that turns the guard off (keep the action in state, dispatch it in an effect). Dispatching it straight from the confirm button is blocked again by the still-on guard, so C1 "Discard" just reopened itself; only the simulator caught it. | W3-01
- 2026-12-14 | Start Expo for the simulator without `CI=1` (`npx expo start --go --ios`). With CI set, Metro turns off reloads and Expo Go keeps showing the old bundle, so a simulator check can pass on code that isn't there; open `exp://127.0.0.1:8081` again after a restart to load the current bundle. | W4-02
- 2026-12-14 | Open Expo Go on the simulator with `exp://127.0.0.1:8081?__expo_disable_fab=1` before tapping header links. Its floating tools button sits over the top-right of every screen, so taps on "Edit bags" opened the developer menu twice in W5-03. Also tap Undo within the 5-second window: a slower tap lands on an empty screen and looks like a broken Undo. | W5-03
