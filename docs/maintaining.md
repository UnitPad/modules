# Maintaining

For maintainers: what this repository ships, what it only uses, and how a release is made.

## The artifact

The package is data: the files that an author wrote. It has no build step, no generated file and no code. `npm pack` sends these
files, and `tools/pack-check.mjs` fails on anything else.

| Ships | What it is |
|---|---|
| `modules/**/*.nbt` | The numbers, as plain Numbat modules. They work in UnitPad and in the Numbat command line. |
| `unitpad.json` | What UnitPad reads: the manifest `format`, the `prelude` (what every sheet starts with), and the menu `types`. |
| `README.md`, `LICENSE`, `package.json` | What npm shows and needs. |

`api.json`, `values.json` and `numbat-version.json` are in the repository and not in the package. They record the last release for the checks.

Why there is no build: a build is a second place for a number to be wrong. A reviewer reads the files that a reader gets. If a
derived file is ever needed, such as a catalog for a website, a release makes it from these files. It is never committed and never
edited by hand.

## What does not ship

| Where | What |
|---|---|
| `CONTRIBUTING.md`, `docs/` | How to write, review and release |
| `.github/` | The pull request template, the issue form, the workflows |
| `tools/` | The checks and the scheduled lists |
| `tools/numbat/` | The Numbat build that reads a module, with its patches and licences (`tools/numbat/README.md`) |

## Two contracts

- **With UnitPad: `unitpad.json`.** Its `format` only grows. A new field is optional. UnitPad refuses a format it does not know when
  it is built, never while it runs. Removing or renaming a module needs a major version.
- **With the Numbat command line: the module path.** `modules/` works as a Numbat module path. The package has no `prelude.nbt`,
  because Numbat takes that file as a replacement for its own prelude.

## The workflows

| File | Runs | What it does |
|---|---|---|
| `.github/workflows/check.yml` | Each push to `main`, and each pull request from a contributor | `pnpm install --frozen-lockfile`, installs `numbat`, then `pnpm run check` |
| `.github/workflows/release.yml` | A tag `vX.Y.Z` | The same check, then the tag, `api.json` and `values.json` must match the version, then `npm publish` with provenance (npm, not pnpm: see below) |
| `.github/workflows/maintenance.yml` | Each Monday | Lists the sourced values that are due a check in the summary of the run (`tools/stale.mjs`), and fails when a source no longer answers (`tools/links.mjs`) |
| `.github/dependabot.yml` | Each Monday | Opens pull requests for Actions updates only. The maintainer merges or closes each one |

The release workflow holds no secret. The package's settings on npmjs.com name `UnitPad/modules` and `release.yml` as its trusted
publisher, so npm accepts the publish from that workflow alone. If a release fails with an authentication error, check that setting first.

The packages are installed and checked with pnpm, and the release publishes with `npm publish` on purpose. Trusted publishing and provenance are
features of the npm command line, and the trust on npmjs.com is tied to the file name `release.yml`. The workflow installs npm 11.21.0 for it,
because Node 22 ships npm 10. Keep the file name, the job name, the tag trigger and `id-token: write` as they are.

## How the maintainer changes `main`

This repository has one maintainer, and the maintainer does not open pull requests. The maintainer commits on `main`, runs
`pnpm run check`, and pushes. The branch rule of `main` requires the check, but the rule does not apply to the maintainer.
The check then runs on the push.

A contributor opens a pull request, and the check runs on it. The steps in `CONTRIBUTING.md` are for a contributor.

## Updating dependencies

The five packages are development tools, and nothing runs at runtime. Dependabot does not update them. Update them by hand:

1. Run `pnpm outdated` to list what has a newer version.
2. Run `pnpm update --interactive` and choose what to move. pnpm refuses a version younger than 14 days (`minimumReleaseAge` in `pnpm-workspace.yaml`), which is the rule of this repository.
3. Run `pnpm run check`, then commit `package.json` and `pnpm-lock.yaml` together, and push to `main`.
4. After 2026-10-16, delete the two `minimumReleaseAgeExclude` lines in `pnpm-workspace.yaml`: `eslint@10.12.0` and `globals@17.13.0` have matured by then, and the lines do nothing.

## Make a release

1. Choose the version by the table in `CONTRIBUTING.md`. `node tools/api.mjs` tells you the least step that the names need.
2. Run `pnpm run api:update` and `pnpm run values:update`. They write the names and the values of this release to `api.json` and
   `values.json`, in the formatter's layout. Commit them with the version.
3. Run `pnpm run check`. It must pass.
4. Push the commit to `main`. Tag that commit `vX.Y.Z`, equal to the version in `package.json`, and push the tag.
5. The release workflow publishes the tag with npm provenance. A published version then names the commit it came from. Nobody publishes
   from a laptop. npm takes a minute or two to show the new version.
   Until then, the first publish of a package shows a placeholder version, `0.0.0-stage`.
6. UnitPad moves to the new version in a commit of its own, after its example sheets pass with the new version.

## Not built

- A check of the functions. `values.json` holds the values (`let`) only. A function's signature and its `@example` results are not compared.
- A check that the checksums in `numbat-version.json` match a second source. They come from the release on GitHub, when the version was chosen.
- Issues opened from the lists of due values and dead sources. The list of due values is only in the summary of each run. A dead source fails the run, and GitHub emails the failure to the person who last changed the schedule in `maintenance.yml`.
