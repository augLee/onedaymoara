# Issue tracker: GitHub

Track issues and specs in GitHub Issues for `augLee/onedaymoara`. Use the connected GitHub tools when available. With `gh`, specify `--repo augLee/onedaymoara` because the local folder may lack a Git remote. For example, use `gh issue view 42 --comments --repo augLee/onedaymoara`.

Publish specs and tickets as issues. Read the issue body, comments, and labels before acting. Use `gh issue create` or `gh issue comment` with `--body-file` for multiline text. Apply project labels using `triage-labels.md`.

**PRs as a request surface: no.**

## Wayfinding

Use a GitHub issue labelled `wayfinder:map` for the map and link child tickets as sub-issues. Use labels `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling`, and `wayfinder:task` for child types. Record blockers using GitHub issue dependencies. If unavailable, link children in the map body and write `Blocked by: #<number>` in the child.

Claim the first open, unassigned child with no open blockers in map order. To resolve it, record the answer in the issue, close it, and link the answer from the map.
