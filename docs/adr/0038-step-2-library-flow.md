# 0038. Step 2 library flow

Status: Accepted
Date: 2026-12-27

## Context

ADR 0009 puts a full library flow in step 2: publishing a design system is a package release and accepting updates is a dependency upgrade. ADR 0037 put it last in step 2, after reading, editing and modes. A theme comes from the project, a workspace package or an installed package.

## Decision

- **Publish prepares the release.** When the checkout holds a design system package (a theme file inside a package with a name that isn't private) and its tokens changed since the last release, "Publish" suggests the version from the token changes (a removed or renamed token is major, a new token is minor, a value change is patch), bumps `package.json`, writes a changelog entry listing the token changes, commits and tags. Pushing and `npm publish` stay with Lou or CI; nothing goes public from the canvas.
- **"Since the last release"** compares the theme against the last release's copy (the git tag for the current version, else the published package).
- **Updates are checked** when the Tokens view opens and on "Check for updates", against the registry or git tags. No background polling.
- **Accepting an update understands breaking changes.** The canvas diffs the tokens of the installed and the new version and shows what was added, changed and removed per mode, and which frames each change touches.
  - Without removed or renamed tokens, the canvas upgrades the dependency itself with the project's package manager. Undo restores `package.json` and the lockfile and reinstalls.
  - With removed or renamed tokens, Lou maps each one first ("replace `--old` with…", renames pre-filled). The frames are rewritten in one undo step, then an agent in the thread does the upgrade and fixes code that still uses the old names.
- **Workspace packages** need no publish or update: edits reach every app in the checkout at once. The Tokens view says which apps use the package.
- **Overrides stay.** When an update changes a token the project overrides ("Override here", ADR 0009), the override wins and the diff marks it.

## Consequences

The canvas runs the package manager and git (commit, tag) in the checkout, so these are server service methods that agents can reach too. Publishing never needs registry credentials on the machine.
