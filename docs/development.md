# Development

## Setup
```
git clone <this repository>
cd node-red-contrib-bacnet-fast
npm install
npm test
```
Node.js 20 or newer. The code is TypeScript (strict) compiled to `dist/`; Node-RED loads the compiled files.

## Scripts
| Script | What it does |
|---|---|
| `npm run build` | `tsc`, then copies the editor `.html` files and the `icons/` folder into `dist/src/nodes`. |
| `npm test` | Builds, then runs every test in `dist/test` with the Node test runner. |
| `npm run docs:dev` | Documentation site with live reload. |
| `npm run docs:build` | Builds the documentation site into `docs/.vitepress/dist`. |

## Layout
```
src/nodes/     one .ts + .html per node (editor form and help); icons/ with the node icons
src/core/      BACnet logic with no Node-RED dependency
src/types/     types and interfaces shared by several files, one per file
test/          unit tests, node-flow tests, optional integration tests
examples/      importable Node-RED flows
docs/          this documentation (VitePress site)
```

## Conventions
- Names say what a thing is: `requestQueue`, `emitUnchanged`, `failedPoints`; no one-letter names outside tiny loops.
- A type used in several files has its own file in `src/types`.
- A node file only reads its config, calls the core and sends messages. Logic goes to `src/core` where it can be tested without Node-RED.
- A known limit is marked with a `shortcut:` comment that says the limit and when to upgrade.

## Tests
- **Unit tests** use fake BACnet clients; no network.
- **Node tests** load real flows with [`node-red-node-test-helper`](https://github.com/node-red/node-red-node-test-helper) and replace the client's network methods; they bind UDP ports from 47900 up.
- **Examples test** checks that every file in `examples/` imports: known node types and wires that point at existing nodes.
- **Integration tests** run the core against real BACnet devices over UDP. They are skipped unless you set an environment variable:

| Variable | Device | Notes |
|---|---|---|
| `BACNET_EMULATOR=127.0.0.1` | The emulator of [bacnet-js/client](https://github.com/bacnet-js/client) (`git clone`, `npm i`, `npm run emulator:start`) | One device (1234) with static values. No COV, no routing, no moving values. Use `127.0.0.1:<port>` if you moved it from 47808. |
| `BACNET_ROOM_SIMULATOR=127.0.0.1` | The Room Simulator that ships with [YABE](https://sourceforge.net/projects/yetanotherbacnetexplorer/) (`Yabe\AddOn\Bacnet.Room.Simulator.exe`, Windows) | Moving values and real COV. It rejects new subscriptions on an object some time after earlier ones; restart it if the COV test is skipped. |

```
BACNET_ROOM_SIMULATOR=127.0.0.1 BACNET_EMULATOR=127.0.0.1 npm test
```
On a machine where both run, move the emulator to another port so they do not collide. The tests use ports 47808 (discovery, on purpose), 47809 and 47811.

## Adding a node
1. `src/nodes/bacnet-<name>.ts` and `.html` (editor form, help text, icon).
2. Register it in the `node-red.nodes` section of `package.json` and in the `build` script's list of html files.
3. Put the logic in `src/core` and unit-test it there; add one node-flow test.
4. Add the node to `docs/nodes.md` and, if it has an input contract, to `llms.txt`.

## Releasing
Releases are made by tagging; `.github/workflows/release.yml` does the rest.

```
npm version patch      # or minor / major: bumps package.json, commits and creates the vX.Y.Z tag
git push --follow-tags
```
The workflow checks that the tag matches `package.json`, runs the tests, stages the version on npm with provenance and creates a GitHub release with generated notes. Versions follow [semver](https://semver.org): patch for fixes, minor for new features, major for breaking changes to nodes or message formats.

Publishing uses npm [Trusted Publishing](https://docs.npmjs.com/trusted-publishers): npm trusts this workflow directly, so there is **no npm token** to store or rotate. One-time setup:
1. Publish the first version once from your machine (`npm login`, then `npm publish`), because the trusted publisher is configured in the settings of a package that already exists.
2. On npmjs.com open the package → **Settings → Trusted Publisher → GitHub Actions** and enter your GitHub user, the repository `node-red-contrib-bacnet-fast` the workflow file `release.yml` and the environment name `npm`.
3. From then on, `git push --follow-tags` starts the release. The job runs in the GitHub environment `npm`, which **waits for the owner's approval** (Settings → Environments → npm → required reviewers) and only accepts `v*` tags: approve the run in the Actions tab and the workflow **stages** the version with `npm stage publish`. A staged version is not public: approve it with 2FA on npmjs.com (package → **Staged packages**) or with `npm stage approve <stage-id>`. In the Trusted Publisher form leave **Allow npm publish** and **Allow npm dist-tag** unchecked, so that nothing can go live without a human. The workflow needs `id-token: write`, Node 22.14 or newer and npm 11.5.1 or newer, which it sets up itself.

`npm test` also runs before every `npm publish` (`prepublishOnly`). The package contains `dist/src`, `examples` and `llms.txt`.

`.github/workflows/ci.yml` runs the tests on Node 22 and 24 for every push to `main` and every pull request.

## Documentation site
The site is built from `docs/` with [VitePress](https://vitepress.dev) and published by `.github/workflows/docs.yml` to GitHub Pages on every push to the main branch that touches `docs/`, `README.md` or `llms.txt`. The first time, enable Pages in the repository: **Settings → Pages → Source: GitHub Actions**.
