# Lockfile Explorer

Open `site/index.html` in your browser and drop a `package-lock.json`, `yarn.lock` or `pnpm-lock.yaml` onto the page. You can also choose a file or explore the example. The file stays in the browser. No server, build step or package installation is required.

## Explore

- **Direct** ranks dependencies by how many packages would lose their last path from the project if you removed that dependency. The longest bar represents the largest count in the list.
- Press `/` to search by name, version or path. **Multi-version** lists packages with more than one version. Select the copies button to compare them.
- **Connections** shows immediate neighbors. Select a package to follow an edge, or a column heading to see all declarations and version ranges.
- **Paths** shows one shortest path per project or workspace declaration.
- **Removal impact** lists the packages that would leave or stay. Inspect source, scripts and configuration before deciding what to remove.

## What the counts mean

Each workspace is a root. Removing a direct dependency drops every project and workspace declaration that points directly to the selected copy. All other edges stay fixed. The count includes the selected copy if it becomes unreachable. Filters affect the list only. A fresh install may resolve different versions or move packages.

### npm

The graph counts each installed path once in lockfile versions 2 and 3. Links point to their targets. Version 1 lacks project declarations, so the explorer treats all top-level entries as direct. This can include hoisted dependencies and understate removal counts.

### pnpm

The explorer reads generated lockfiles in formats 5, 6 and 9. Each project under `importers` is a root. Search by project path, package name or alias. Local `link:` references resolve only to projects listed in the file. Select the unresolved declarations notice to inspect missing targets. Counts exclude those links.

Version 9 counts each entry in `snapshots` once. Two copies of a version can have different peers or patches. Select the copies button to compare their full resolutions. Resolved peers appear under **Dependencies** and count toward removal impact. **Peers** lists any requirements without a provider in the snapshot. Versions 5 and 6 store the graph in `packages`.

### Yarn

Modern Yarn groups requests that resolve to the same package. The graph counts each resolution once. Workspace entries supply the direct dependencies. Yarn combines development and production dependencies in the lockfile. **Peers** lists peer requirements separately because the provider can vary by parent.

If a request has no matching selector, the explorer labels a single same-name resolution as inferred and includes it in counts. Several candidates or no candidate leave the request unresolved. Select the notices above the graph to inspect these cases.

Yarn Classic omits project declarations. The explorer treats entries with an unreferenced selector as direct. This estimate can miss a direct dependency if another package requests the same range.

## Layout

- `site/` holds the published files. `sf.jsonc` tells Spacefast to publish only this folder.
- `tests/` holds the unit tests.

## Tests

Run `node --test` from the repository root with a recent Node.js release. Tests use only built-in modules. GitHub Actions runs them on every push to `main` and every pull request.
