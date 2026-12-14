# Setting up the beta reports repository (Colin)

Colin picked a private GitHub repository for beta reports on 14 December 2026. The game's "Send report" button opens a
new issue there, filled in, in the tester's own browser; nothing is posted until the tester presses Submit.

The files in this folder (`.github/ISSUE_TEMPLATE/`) go into that repository. They are kept in the game repository only
so they can be copied; the game does not use them.

## Steps

1. On GitHub, signed in as `colinduke2-byte`, make a new repository:
   - Owner: `colinduke2-byte`, name: **`tidewright-beta`** (exactly; the game builds the link from it).
   - **Private.** Tick "Add a README file" so it isn't empty.
2. Settings, General, Features: make sure **Issues** is on.
3. Issues, Labels: add `beta`, `bug`, `idea` and `feedback` (GitHub already has `bug`; add the others).
4. Copy the `.github` folder from `docs/beta-repo/` in the game repository into the new repository (on GitHub: Add
   file, Create new file, type `.github/ISSUE_TEMPLATE/beta-report.md` as the name and paste the file's text; repeat for
   `bug.md`, `idea.md` and `config.yml`).
5. Settings, Collaborators: invite each tester by their GitHub user name. A private repository's issues can only be
   opened by people invited to it, and invited testers can see each other's reports.
6. In the game repository, `beta-rules.js`, set `BETA_REPO.ready` to `true`. "Send report" then shows in the game's
   feedback panel. A new beta build is needed for testers to get it.
7. If you want Claude to read the reports and make a task per bug, add `colinduke2-byte/tidewright-beta` to the
   project's repositories (the Claude GitHub App needs access to it too).

## Notes

- Testers need a GitHub account. Testers without one can still use Copy report or Save as a file and send it to you.
- The game's link fills in the title, the labels and the report. Labels apply because invited collaborators can label
  issues; GitHub drops them for anyone who can't.
- Very long reports are shortened to fit in a link (the desktop log goes first); the full report is still in the
  tester's copied or saved text.
- If you ever rename the repository, change `BETA_REPO` in beta-rules.js to match and make a new build.
