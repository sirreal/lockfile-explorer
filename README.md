# Lockfile Explorer

Open `index.html` in your browser and drop a `package-lock.json` onto the page. You can also choose a file or explore the example. The file stays in the browser. No server, build step or package installation is required.

## Explore

- **Direct** ranks installs by how many packages would lose their last path from the project if you removed that dependency. The longest bar represents the largest count in the list.
- Press `/` to search by name, version or path. **Multi-version** lists installs whose package has more than one version. Select the copies button to compare their paths.
- **Connections** shows immediate neighbors. Select a package to follow an edge, or a column heading to see all declarations and version ranges.
- **Paths** shows one shortest path per project or workspace declaration.
- **Removal impact** lists the installs that would leave or stay. Inspect source, scripts and configuration before deciding what to remove.

## What the counts mean

The graph uses installed paths in npm lockfile versions 2 and 3. Version 1 lacks project declarations, so the explorer treats all top-level entries as direct. This can include hoisted dependencies and understate removal counts.

Each workspace is a root. A link points to its target. Each install counts once, even if several packages require it. The explorer includes resolved peer, optional and development dependencies and reports unresolved declarations separately.

The calculation drops every project and workspace declaration that points directly to the selected install. All other edges stay fixed. The count includes the selected install if it becomes unreachable. Filters affect the list only. A fresh npm install may resolve different versions or move packages.

## Tests

Run `node --test` with a recent Node.js release. Tests use only built-in modules.
