---
name: changelog-version
description: Raises the game's version (MINOR or PATCH) and records the change in CHANGELOG.md, package.json and package-lock.json. Use after finishing any change to the game's source code that players can notice, before committing or opening a pull request.
---

# Raise the version

1. Find the latest version: the highest of `package.json` on `main` and the
   git tags (`git fetch --tags`). If they disagree, tell the user.
2. Read what changed: `git diff main`, including uncommitted work.
3. Pick the bump, by the rules at the top of `CHANGELOG.md`:
   - MINOR: something players notice, such as a new zombie, weapon or feature.
   - PATCH: fixes and balance changes.
   - None: only docs, tests, CI or refactors that players cannot notice.

   With several changes, the biggest one decides. Never go to 1.0 unless asked.
4. If this branch already raised the version, do not add another entry: extend
   it, and go from PATCH to MINOR if needed.
5. Run `npm version X.Y.Z --no-git-tag-version`, which updates both package files.
   It also spreads the `engines` line of `package.json` over three: put it back on one.
6. Add `## X.Y.Z` above the previous version in `CHANGELOG.md`. Write short
   bullets about what players see, not about files or functions.
7. Retake `docs/menu.jpg`, so that the version in its corner is the new one:
   the main menu at 1600x900, from a production build, once
   `document.body.dataset.state` is `menu`. Look at the picture before keeping it.
8. Run `npm run typecheck` and `npm test`, then report the version and why.

Do not commit, tag or publish a release unless asked.
