# Versioning & Release Rules

LabaLoop uses [Semantic Versioning (SemVer)](https://semver.org/) for the
repository/application release. This version is independent from document
revisions (for example, PRD/SRS version numbers).

## Version format

`MAJOR.MINOR.PATCH`

- While the project is in initial development (`0.y.z`), breaking changes bump
  `MINOR`, features bump `MINOR`, and fixes bump `PATCH`.
- Starting from `1.0.0`: breaking changes bump `MAJOR`, backward-compatible
  features bump `MINOR`, and backward-compatible fixes bump `PATCH`.

## Source of truth & tags

- The root `VERSION` file holds the current release version.
- Every release is an annotated Git tag `vX.Y.Z` created on `main` that matches
  the `VERSION` file.
- Release tags are immutable: never move, delete, or rewrite a published tag.

## Commit convention

Commits follow [Conventional Commits](https://www.conventionalcommits.org/):

```text
<type>(<optional scope>): <short description>
```

Common types and their release impact:

| Type | Release impact |
| :--- | :--- |
| `feat` | `MINOR` |
| `fix` | `PATCH` |
| `feat!` or `BREAKING CHANGE:` footer | `MAJOR` (`MINOR` while `0.y.z`) |
| `docs`, `chore`, `refactor`, `test`, `ci`, `build`, `style`, `perf` | No version bump |

Scopes are optional; suggested scopes are `frontend`, `backend`, `mcp`, `deps`,
and `docs`.

## Branches & releases

- `main` is always in a deployable state.
- Work may be done on short-lived branches named `<type>/<short-description>`
  and merged into `main` after review.
- Release steps:
  1. Update `VERSION`, `CHANGELOG.md`, and any affected package manifests.
  2. Commit as `chore(release): vX.Y.Z`.
  3. Create an annotated tag `vX.Y.Z` on that commit and push it to `origin`.
