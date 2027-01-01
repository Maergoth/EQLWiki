# Developing EQLWiki

Start with [contributing](../CONTRIBUTING.md) and use the
[component map](EQL_COMPONENTS.md) to locate the feature you are changing.
[PROJECT.md](../PROJECT.md) covers host operations and recovery in more detail.

## Choose the environment you need

| Environment | Suitable work | What a clone does not supply |
| --- | --- | --- |
| Source-only checkout | PHP/JS syntax, source review, dependency-free regressions, synthetic UI tests | Wiki pages, uploaded assets, accounts, a running database |
| New local wiki with synthetic content | Extension/skin development and isolated feature reproduction | Production templates, Lua modules, interface scripts, custom configuration pages, forum content |
| Owner-prepared local snapshot | Tests close to the installed wiki | Permission to redistribute its private account/database contents |
| [Staging](https://test.eqlwiki.com) | Browser and integration tests against a recent production database copy | General contributor access; entry requires a live wiki admin/bureaucrat session |
| [Production](https://eqlwiki.com) | Owner-approved releases and read-only reproduction | Authorization for unreviewed code, data, login, or configuration changes |

The repository contains the installed MediaWiki application and bundled vendor
files, not a content export or a turnkey development container. There is no
tracked fresh-clone bootstrap or public production-data fixture. Production
settings, databases, uploads, browser state, and host-generated caches are separate.

## Fresh-clone setup

1. Install PHP and MySQL/MariaDB suitable for this MediaWiki release. Start with
   the official [installation guide](https://www.mediawiki.org/wiki/Manual:Installation_guide)
   and the checked-in [`INSTALL`](../INSTALL) and
   [`composer.json`](../composer.json). This checkout requires PHP 8.2 or newer.
   The custom forum bridge uses `mysqli`; a core-only SQLite installation does
   not reproduce that integration. Icon fingerprint generation requires GD.
2. Use local-only databases, secrets, mail settings, and URLs. The sanitized
   [`LocalSettings.example.php`](../LocalSettings.example.php),
   [`BridgeSecrets.example.php`](../BridgeSecrets.example.php), and
   [`bb/Settings.example.php`](../bb/Settings.example.php) explain the installation,
   but contain production paths/URLs and are **not drop-in local settings**.
   Configure your own ignored real settings. The forum example uses SQLite
   caching; provide SQLite3 or choose a reviewed local cache alternative.
3. For a new wiki, use the official installer and enable the required EQL
   extensions/skin after configuring local credentials. Keep Vector loaded:
   EQLImmersive depends on its services and modules. Do not enable every directory
   under `extensions/`; see the active/inactive inventory in the component map.
4. Create minimal test pages for the component's markup and configuration
   contracts. Full integration tests need compatible database templates, Lua
   modules, category membership, and `MediaWiki:` pages. Ask the owner for a
   suitable sanitized content export if synthetic pages are insufficient.
   Never put a private snapshot in a PR or public artifact.
5. If forum behavior is in scope, create/configure a separate local SMF database
   and local bridge secrets. Otherwise clearly state that forum integration has
   not been tested. A clean clone cannot sign in using production accounts.
6. Disable outgoing email, production CAPTCHA calls, and automatic production
   jobs in local settings. Use local cookie names/domains and local service URLs.
   Check custom files for absolute live URLs before assuming complete isolation.

Bundled dependencies are committed to reproduce the imported installation.
Do not run a blanket `composer update` as a setup shortcut. Dependency upgrades
need a separate review. There is no root `package.json` and no project-wide
`npm install` step; Node is used by focused tests and the Zone Viewer build.

Normal installation, configuration, database import/backup, and upgrades belong
in the [MediaWiki manual](https://www.mediawiki.org/wiki/Manual:Contents),
[configuration reference](https://www.mediawiki.org/wiki/Manual:Configuration_settings),
[backup guide](https://www.mediawiki.org/wiki/Manual:Backing_up_a_wiki), and
[upgrade guide](https://www.mediawiki.org/wiki/Manual:Upgrading).

## Existing Windows installation

The owner-prepared workspace keeps its private runtime beneath `.local/`.
[`ops/start-local.ps1`](../ops/start-local.ps1) and
[`ops/stop-local.ps1`](../ops/stop-local.ps1) launch/stop an existing installation;
they do not download MariaDB, initialize databases, create site settings, or
import content.

Required inputs include PHP on `PATH`, initialized MariaDB data, database
server/client configs, a writable log directory, local site/bridge/forum settings,
and ignored `ops/local-runtime.json`. This illustrative runtime schema shows the
field names consumed by the scripts; create the tools/configs first and substitute
your actual paths:

```json
{
  "databaseExecutable": ".local/tools/mariadb/bin/mariadbd.exe",
  "databaseConfig": ".local/runtime/my.ini",
  "clientExecutable": ".local/tools/mariadb/bin/mariadb.exe",
  "clientConfig": ".local/runtime/client.cnf",
  "logDirectory": ".local/runtime",
  "databasePort": 3308,
  "httpPort": 8080,
  "backendHttpPort": 8081
}
```

Paths can be relative to the checkout. Keep credentials inside private configs,
not this JSON example or a committed file.

```powershell
powershell -ExecutionPolicy Bypass -File ops/start-local.ps1
# Develop at http://127.0.0.1:8080 with the usual configuration.
powershell -ExecutionPolicy Bypass -File ops/stop-local.ps1
```

The usual database listens on `127.0.0.1:3308`. A second PHP server at
`127.0.0.1:8081` handles internal bridge/REST requests. `EQL_WIKI_URL` directs
forum session requests to that server; a single Windows PHP server can otherwise
deadlock when it calls back into itself. Preserve this distinction when changing
local URLs or process setup.

[`ops/local-router.php`](../ops/local-router.php) implements short wiki URLs,
forum routing, REST paths, and private-directory blocking. It does not execute
Apache `.htaccess` rules. HTTPS redirects, forum route restrictions, and cPanel
behavior therefore need staging verification. Private fixtures under `.local/`
cannot be served by this router; keep any temporary public test fixture synthetic
and remove it from public routes after verification.

## Find the source that actually runs

| Change | Source of execution | Required release step |
| --- | --- | --- |
| Registered skin/extension PHP, JS, CSS | Git files plus module/hook registration | Normal application deployment; confirm the module is loaded on the target page |
| Icon Finder | Database `MediaWiki:IconFinder.js` | Deploy reviewed file, then guarded [`sync-icon-finder.php`](../ops/sync-icon-finder.php) |
| Blueprint tools | Database `MediaWiki:BlueprintLoader.js` | Separately publish the reviewed filesystem source with a revision check and recovery copy |
| Shared zone blueprint | Zone Page Blueprint subsection of database `Help:Contents` | Review [`ops/zone-page-blueprint.wiki`](../ops/zone-page-blueprint.wiki), then separately use guarded [`sync-zone-page-blueprint.php`](../ops/sync-zone-page-blueprint.php); [normal/raid contract and tests](ZONE_PAGE_BLUEPRINTS.md) |
| Plane of Sky reward fields | A section of database `MediaWiki:Common.js` | [`sync-sky-rewards.php`](../ops/sync-sky-rewards.php), replacing only that section |
| Icon List container | Database `Icon List` | [`sync-icon-list.php`](../ops/sync-icon-list.php) plus the skin listing module |
| Itembox stat defaults | Database `Template:Itembox` | Reviewed [`ops/itembox.wiki`](../ops/itembox.wiki), separately published with [`sync-itembox.php`](../ops/sync-itembox.php) |
| Item mote penalties | ItemLevelSlider, AjaxHoverHelper, both item templates and the source editor's Item Page Blueprint | [Publication order and reviewed sources](../PROJECT.md#item-mote-penalties) |
| Item reader copy, equipment category links and map-link labels | Database Itempage/lore templates, Equipment By Class and Zones | Reviewed `ops/` sources and fixed-target [`sync-item-reader-copy.php`](../ops/sync-item-reader-copy.php), with fresh revisions/private backups; [SEO release guide](EQL_SEO.md) |
| Interactive Character sheets | Two database templates plus conditional EQLImmersive module | Deploy skin files, then separately review/publish both templates with [`sync-character-sheets.php`](../ops/sync-character-sheets.php); [contract and checks](CHARACTER_SHEETS.md) |
| Character screenshots | Main template, skin `CharacterScreenshot` parser tag, `CharacterScreenshotOwnership` server hooks and Character CSS | Account/page-scoped public image or upload placeholder; server-side owner checks and bounded native upload invalidation. Existing templates need no republication for the ownership policy. Rendering makes no content writes. |
| Client observations/public API documentation | Optional EQLClientData module, three own tables, API_Documentation database page | Separate reviewed schema/config activation and guarded public-page publisher; [CLIENT_API.md](CLIENT_API.md). Never a blind core update or automatic DB-page publication |
| API keys and signed app lookups | EQLClientData permission hook, login links and private traffic report | Run the [four synthetic checks](CLIENT_API.md#installation-and-recovery) with OpenSSL, PDO SQLite and Node 22. Existing registries need the private upgrade before v2. Publish API_Documentation separately. |
| Optional talk contribution policy | Registered `EQLTalkContributions` PHP hooks plus ignored environment settings | Deploy files, then separately activate the reviewed settings block; source deployment alone does not enable it |
| Privacy and ad-trial News | Database `EQLWiki:Privacy_policy` and `News`; authored [`ops/privacy-policy.wiki`](../ops/privacy-policy.wiki) | Merge reviewed privacy changes into the freshly read live revision, preserving newer live-only disclosures. Separately publish current reviewed revisions with fresh private backups, preview and edit-conflict protection; verify the tag-free disclosure page and rendered News/Main Page. Git deployment does not publish these pages, activate ads/analytics or change Google consent settings. [Publication boundary](ADS.md#privacy-and-cookie-disclosures) |
| Optional GA4 audience measurement | Skin `Analytics.php`, `analytics-preferences.js`, `analytics.js`, independent `eql.analytics.state` and ignored production measurement ID/consent publisher | Public current main/category/Help views can be measured signed in or out, including Ads X. First-party settings stay available on excluded production pages, including the tag-free policy. The browser opt-out, Global Privacy Control and nonpermitted Analytics consent veto collection. Source deployment, standalone CMP/property/retention setup, private host activation and guarded live privacy publication are separate. No staging/local collection. [Activation and scope](ANALYTICS.md) |
| [Wiki licensing](CLIENT_API.md#content-licensing-and-service-access) | Private [rights settings](https://www.mediawiki.org/wiki/Manual:Copyright), [copyright page](../ops/copyrights.wiki), About, disclaimer, Help, API documentation and both Copyrightwarning messages | Publish reviewed revisions separately. Verify the CC BY-NC-SA 4.0 default in `meta=siteinfo&siprop=rightsinfo`, older grants, the limited ad permission and the disabled footer. |
| Other Common.js/CSS or ClassGuideDropdown behavior | Database interface pages | Review and publish the affected page; no complete canonical Git mirror currently exists |
| Template/Lua/category/verification/era data | Wiki database | An explicit content change/export/import, separate from file deployment |
| Host cache builders, cron wrappers, staging policies, deployment receiver | Owner-installed private host files | Separate installation; `ops/` is excluded from application releases |
| Ignored settings or secrets | Environment-specific files | Separate owner-reviewed local/staging/production configuration |

For database changes, read the current page revision immediately before applying
the change, save a fresh private backup, and refuse concurrent edits. The sync
helpers require `--source`, `--expected-revision`, and `--backup`; inspect each
helper's `--help` and [PROJECT.md](../PROJECT.md) before use. Never replace the
entire Common.js page with `sky-rewards.js`.

For browser changes, inspect ResourceLoader registration, conditional hooks, and
rendered template markers. A source file existing in Git does not mean it executes.
Native article collapse-control presentation belongs in the core skin module's
`collapsible.css`; retain `.mw-collapsible-text`, native ARIA and events, and
MediaWiki's float rules for tables, lists and content direction.
Normal releases stamp local loader paths automatically; see
[deployment asset caching](DEPLOYMENT_ASSETS.md) before changing loader URLs or
release packaging. A normal page reload should pick up a new release without a
hard refresh, while already open documents retain their current resources.
Use [`skin.json`](../skins/EQLImmersive/skin.json), extension registration, the
network/module inspector, and the actual database script to verify ownership.

## Checks by component

Run the checks relevant to your change and report results and limitations.
CI lints changed PHP/shell files, checks release packaging and runs the registered
component regressions, including the Player List API and DOM checks. Rendered
layout and native keyboard behavior still need a browser check.

| Check | Command from repository root | Prerequisites / coverage |
| --- | --- | --- |
| JS syntax | `node --check path/to/changed.js` | Node; syntax only |
| Optional GA4 audience measurement | `node ops/test-analytics.cjs`, `node ops/test-analytics-preferences.cjs` and `php ops/test-analytics-config.php`, plus the optional-ads checks below | Synthetic current public main/category/Help/config/origin admission, public revision text, signed-in/out and Ads X participation, preference-only excluded pages, browser opt-out and failure states, standalone CMP loading, consent gates, unknown/denied/unconfigured failure, late callback/withdrawal races, Global Privacy Control, one initialization, early destination bootstrap/duplicate-config suppression, one explicit sanitized pageview, origin-only external referrers and supplied cookie settings. No real Google requests or proof of live ingestion. Account-side consent/retention, rendered privacy publication and actual collection require [separate verification](ANALYTICS.md#verification-and-reports). |
| Optional ads | `node ops/test-ads.cjs` and `php ops/test-ads-config.php` | Synthetic deferred-loader success/failure, pending layout without article squeeze, filled/optimized outer-geometry gating, confirmed-unfilled wrapper/column collapse, BFCache rechecks, failed opt-out and delayed-load boundaries, preference-only category/special/edit controls without provider loading or page reload, unchanged article eligibility, X/1/2 selection, landscape-Right/portrait-Bottom anonymous defaults, fixed 24-hour cookie/fallback expiry without renewal, migration, independent account default-Off and asserted saves, identity/failure/cross-tab boundaries, one-request mode changes, Multiplex placement outside article cards and narrow fallback, exact-origin and independent production/staging configuration, page eligibility and legacy anchor geometry. No real ads or analytics. Run JS/PHP syntax checks too; actual account persistence, rendered geometry, Google fill and consent delivery need separate browser acceptance. [Activation and release checks](ADS.md#checks-and-release). |
| Public Player List and effect metadata | `php ops/test-player-list.php` and `php ops/test-character-effects.php` | Synthetic current public-read, snapshot parsing, continuation, cache, exact-snapshot lazy details and literal effect extraction; no database or page writes |
| Player List interactions | `node ops/test-player-list.cjs` and `node ops/test-player-list-details.cjs` | jsdom; class combinations, server/max level/search, global numeric/null sorting before pagination, on-demand inline equipment, bounded requests/cache, retry, hostile text, stale responses and dynamic mounts. Layout and native keyboard interaction need a browser. |
| Main Page/News freshness | `php ops/test-homepage-cache.php` | Source-only shared five-minute boundary, cache-cap, conditional-validation and News-save purge fixtures; no wiki/database writes |
| Waypoint copying | `node ops/test-copy-waypoints.cjs` | jsdom; coordinate recognition, excluded content, dynamic refresh, clipboard success/failure and feedback restoration |
| Header editing policy | `php ops/test-header-editing.php` | Synthetic navigation fixtures; source Edit, extension ordering, permissions and Verify2Edit |
| Locked header inheritance | `php ops/test-locked-header.php` | Source-only stub parent; omits inherited duplicate markup and enabled class while preserving original header data |
| Locked header | `node ops/test-locked-header.cjs` | Synthetic DOM plus bundled Vector observer; prevents duplicate takeover, measured offsets, menu bounds, VisualEditor toolbar and source-action handling |
| Todo persistence | `node ops/test-todo-store.cjs` | Synthetic API/storage; lazy load, account isolation, failures, limits, concurrent baselines, progress and navigation warnings |
| Todo UI | `node ops/test-todo-ui.cjs` | jsdom; actual server control, deferred/idempotent binding, lazy data, legacy markup, confirmation, page/section identities, sanitized notes, progress, collapse, reload and editor retention; real first-paint geometry needs a browser |
| Wiki tutorial | `node ops/test-wiki-tutorial.cjs` | Synthetic article changes, all 75 screens, shortcuts, Back, skip, replay, account and guest markers, disabled storage and restoration of sample values |
| Selected-text search | `node ops/test-selection-search.cjs` | jsdom; article-only selection, URL/label safety, bounds, dismissal and frame scheduling |
| PHP syntax | `php -l path/to/changed.php` | PHP; syntax only |
| Authenticated dataset | `php ops/test-app-keys.php`, `bash ops/test-eoz-channel.sh`, `bash ops/test-eoz-refresh-wrapper.sh` | Synthetic sessions, linked device proofs, replay and revocation, staged publication and signed snapshot checks. See [the deployment steps](../PROJECT.md#authenticated-dataset-channel). |
| Eye of Zomm producer | `php ops/test-eoz-exporter.php` and `php ops/test-eoz-raid-exporter.php` | Source-only synthetic class/zone/location, literal Backstab/delay/damage-bonus aliases and zero overrides, section-scoped raid variants, legacy last-wins NPC projection, source provenance, and complete wiki-presence contracts; no MediaWiki bootstrap, settings, database access, pack writes, or dataset publication |
| Global item loot classification | `php ops/test-eoz-loot-counts.php` | Synthetic public-revision/permission/redirect service doubles and actual producer helpers; five/six distinct mobs, all zones/instances, Common/Unique fields, statless materials and redlinked items, aliases/IDs, pets, hidden pages, bounded incomplete results. No wiki/database/pack writes |
| Typed contribution coverage | `php ops/test-eoz-relationship-coverage.php` and `php ops/test-contribution-coverage.php` | Affected-field positive facts/capabilities, finite pools and conditional uncertainty, nested/formatted zone summary cells, DynamicZoneList category consumers, instance boundaries and limits. No wiki/database/pack writes |
| Public zone admission | `php ops/test-dynamic-zone-admission.php` | Actual SpecialPage entry and synthetic anonymous permissions/current revisions, exact Category:Zones joins, legacy names, namespace/redirect/protected-source/size refusal and new titles longer than forty bytes; no wiki writes |
| Shell syntax | `bash -n path/to/changed.sh` | Bash; syntax only |
| Incremental deploy and rollback | `python3 ops/test-incremental-deploy.py` and `python3 ops/test-release-assets.py` | Synthetic Git/filesystem fixtures with Python, PHP and Linux Bash tools; actual-base leasing, changed files/modes/deletions, protected paths, failure rollback and staging preparation. No host/database writes |
| Whitespace | `git diff --check` | Git |
| EOZ dataset notices | `bash ops/test-eoz-dataset-notices.sh` | Linux, Git, PHP and gzip. Publishes synthetic data to a local bare repository and checks the four allowed files, exact contents and failed updates. |
| Talk contribution policy | `php ops/test-talk-contributions.php` | Source-only synthetic title/user/configuration fixtures; policy and signup form hooks, not live editing or revision attribution |
| Talk permissions integration | `php maintenance/run.php ./ops/test-talk-permissions.php --conf .local/talk-contributions/LocalSettings.php` | Configured isolated local wiki and ignored activation overlay; read-only core permission checks, no page/account/protection writes |
| Unseen Talk counter | `node ops/test-talk-unread.cjs` | jsdom 27 via `NODE_PATH`; synthetic DOM/API/storage fixtures, no database writes or live-site verification |
| Icon metadata | `node ops/test-icon-finder.cjs` | No third-party package; IDs, parameters, aliases |
| Icon result UI | `node ops/test-icon-finder-ui.cjs` | jsdom; 12-result batches, 100 reachable candidates, selected-alias copying, flyout formats/dismissal |
| Era controls | `node ops/test-era-controls.cjs` | No third-party package; excludes editor and page navigation controls |
| [P99 verification banner](EQL_COMPONENTS.md#metadata-era-filtering-and-verification) | `php ops/test-verification-banner.php` | Synthetic histories and an in-memory cache exercise both import paths, local and later pages, hidden authors, moves, re-creations and explicit verification. On a snapshot with the original revision IDs, check that only unverified P99 imports load `skins.EQLImmersive.verification`. No `VerifiedPages` edit is needed. |
| Spell rank caps | `node ops/test-spell-level-slider.cjs` | jsdom; categories, cap shorthand, split markup, base restoration, pets, and dynamic cards |
| Shared item scaling kernel | `node ops/test-item-scaling-core.cjs` | No dependencies; numeric boundaries, contextual fields, unknown values, JSON validation/versioning, immutable engines and identical browser/CommonJS execution |
| Equipment By Class sorting | `node ops/test-equipment-ratio-sort.cjs` | PHP CLI on PATH, jsdom and bundled jQuery tablesorter. Checks synthetic ClassSlotEquip rows with mixed decimal lengths, identical rounded ratios, empty cells and item rank changes. |
| Equipment By Class defaults | `node ops/test-equipment-class-defaults.cjs` | jsdom with synthetic preferences. Checks both module load orders, saved filters, union search parameters, account isolation, late replies and unavailable storage. |
| Item ranks and weapon stat layout | `node ops/test-item-level-slider.cjs` | jsdom and bundled jQuery; loads the shared engine/rules and checks intrinsic/generated Void, Backstab aliases and screenshot values, Accuracy eligibility/formatting, bows, throwing weapons, ammo, fractional ranks, base restoration, multiple/dynamic cards, and DMG/bonus/Ratio ordering with generated and explicit values |
| Itembox damage bonus | `php maintenance/run.php ./ops/test-itembox.php` | Configured local wiki with ParserFunctions string functions and Variables; supplies the reviewed template in memory, parses synthetic cards, and saves no pages. Covers handedness, level-55 rounding, delay cap, explicit/zero overrides, Backstab, excluded items, and per-card isolation |
| [Character builder](CHARACTER_EDITOR.md) | `node ops/test-character-editor.cjs`, `php ops/test-character-effects.php` and Player List checks | Synthetic guided and skipped setup, preserved page source, revision guards, item and socket restrictions, desktop links and account isolation. Inspect keyboard and responsive layouts separately. No template sync or schema change. |
| Interactive Character sheets | `php maintenance/run.php ./ops/test-character-sheet.php`, `node ops/test-character-sheet.cjs` and `node ops/build-character-sheet-templates.cjs --check` | Configured local wiki for unsaved two-template parser checks, observed modifiers/unknowns and distinct accuracy fields; jsdom for collapsed/keyboard/dynamic behavior. No page/account/upload writes; [separate publication contract](CHARACTER_SHEETS.md) |
| Character-image ownership | `php ops/test-character-screenshot-ownership.php`; configured native wiki: `php maintenance/run.php ./ops/test-character-screenshot.php` | Synthetic owner/foreign/anonymous/maintenance, ambiguous names, upload/stash/revert/move authorization and bounded completion lifecycle; native unsaved title/parser checks preserve totals and media dependencies. No actual upload or account/page creation; normal reads may populate native caches. |
| Upload image conversion | `node ops/test-upload-converter.cjs` | jsdom with real FileReader and GIF encoder, mocked image decode/canvas/FileList, and core upload source selection; destination-driven PNG/JPEG/WebP/GIF conversion, PNG repair, broad input formats, matching JPEG/WebP/GIF preservation, native filename autofill, submitter and field preservation, failure/retry, cancellation, duplicate initialization and async source/destination/account changes. Browser pixel conversion and server acceptance require separate checks. |
| Upload return compatibility | `node ops/test-upload-return.cjs` | jsdom with native upload form plus header search, passive final FormData destinations, warning/stash retries, cancellation and guarded account-bound storage. This isolates passive tracking; it does not run image conversion or upload files. |
| Dependency job runner | `python3 ops/test-jobrunner.py` and `bash -n ops/host-bin/eqlwiki-run-jobs.sh` | Synthetic commands/native-result shapes, failure/timeout/privacy/state checks; Linux CI additionally exercises real kernel locking and process-tree deadlines. No real wiki jobs execute. The private host wrapper requires separate guarded installation. |
| Client observations | `php ops/test-eoz-observations.php`, PHP/JSON lint | Pure payload and transactional repository/API doubles: attribution, CSRF/POST declaration, dedup/conflicts, quotas/rollback. No schema installation or real account login; [activation is separate](CLIENT_API.md) |
| Observed drop database and NPC display | `php ops/test-drop-cumulative.php`, `php ops/test-drop-database.php`, `php ops/test-drop-integration.php`, `node ops/test-drop-browser.cjs`, `node ops/test-drop-overlay.cjs` (jsdom), PHP/JS/JSON lint | More than 100,000 synthetic legacy rows, transactional cumulative counters, repeatable-read/late-ID reconciliation (optional isolated MariaDB), first-report publication/history, denominator stability, cache-policy rollover, snapshots, privacy and browser fixtures. Verify base and ranked items merge before pagination, contributors count once and history includes every rank. Search fixtures distinguish case-insensitive browser subject contains from exact API identities and test Unicode/literal wildcard/quote handling. The collapsed guide's example passes the real upload validator. NPC fixtures cover one list across zone spellings, numbered difficulties and instance labels, exact manual-name/link matching, rarity/hover preservation, first-report item visibility, the pooled ten-report percentage floor, full denominators, authored-rate priority, generated-Mote filtering, offline fallback and re-render deduplication. Scoped database/API percentages stay numeric below ten. Verify these on actual NPC articles after a normal deployment/reload, including an authored rate, a below-floor item and an eligible automatic percentage. The registered EQLImmersive/main-namespace NPC hook activates the display from source using the existing tables. [Activation and limits](CUMULATIVE_DROPS.md) |
| Sky/account state | `node ops/test-sky-rewards.cjs .local/Common.js` | jsdom and a reviewed Common.js snapshot containing the real state service |
| Exact-artwork catalog | `php ops/test-icon-catalog.php` | GD and private `eql_icons/500.png`, `3470.png`, `3471.png` |
| Full icon coverage | `php ops/verify-icon-coverage.php <library> <index-json> <audit-manifest>` | GD and the private source library/current index/audit |
| Header search layout | `node ops/test-header-search.cjs` | jsdom 27 via `NODE_PATH`; synthetic header measurements, resize, and input fixtures, not real browser layout or native suggestion integration |
| Search integration | `python ops/check-search.py http://127.0.0.1:8080` | A running populated wiki with item/title fixtures; autocomplete, submitted `Raku`, case, namespaces, pagination, native syntax and full-text; use `--help` for staging options |
| Release archive | `python ops/build-release.py --output .local/release-review.tar.gz` | Python; create `.local/` first. Requires a clean committed tracked tree; private/untracked files are excluded |

To run jsdom tests, install the pinned dependency in an ignored directory using
a Node version supported by jsdom 27:

```powershell
npm install --prefix .local/test-runtime --no-save --package-lock=false jsdom@27.0.0
$env:NODE_PATH = (Resolve-Path .local/test-runtime/node_modules).Path
node ops/test-icon-finder-ui.cjs
```

On a Unix shell, use `NODE_PATH="$PWD/.local/test-runtime/node_modules"` for the
test process. A reviewed public raw Common.js snapshot may be used privately for
the Sky regression; a full private database is not needed for that fixture.

UI smoke checks should match the component: source editor and VisualEditor;
partial/mixed-case search; item/spell/merchant hovers; dynamic sections after
`wikipage.content`; era modes without disabling editor controls; anonymous and
account persistence; mobile menu/flyout containment; and the relevant page-specific
view.

For header search, resize through the available-space thresholds with different
account/tool widths and a Talk badge. Check the 76px inline minimum, narrow
fields below 180px, the centered icon when the field cannot fit, and overlay
containment. Keep a typed query and caret selection while resizing; verify
native suggestions, Enter submission, and Escape focus return in a real browser.
The synthetic layout fixture does not verify actual CSS/font measurements or
ResourceLoader delivery.

Check Talk immediately before Read and Read's thin leading divider, selected
and custom-namespace Talk links, and unique primary/overflow Talk IDs. On phones,
verify the full page-action toolbar wraps below the search/era/account row with
all available subject, Talk, Read, edit, History, and Watch buttons visible and
unclipped. The divider stays visible with Read on phones and is absent only when
Read is absent, including page creation. For the Talk counter, check unseen
revision counts, opening the current Talk view, changes newer than the displayed
revision, old revisions/diffs/editors,
anonymous/account separation, redirects, missing/unreadable pages, narrow layouts,
and reduced motion. The synthetic fixture does not verify live permissions or
ResourceLoader delivery. See the [skin guide](../skins/EQLImmersive/README.md#unseen-talk-changes)
for storage and refresh behavior. Zone Viewer development uses the
[locked EOZ source build](../extensions/EQLZoneViewer/build/README.md).
Run `npm ci`, `npm run build` and `npm test` in `extensions/EQLZoneViewer/build`.
For a shared change, update the canonical EOZ module first, then rebuild the
wiki with `npm run update:shared -- <reviewed-commit>` and retest. Use the
[browser checklist](../extensions/EQLZoneViewer/docs/VALIDATION_1.16.0.md)
with private local files. Commit the four deployable bundles with their
authored sources and lock, keeping test inputs out of git.

For uploads, use a synthetic JPEG with a preset PNG destination such as
`npc_upload_fixture.png`. Check the submitted file's PNG signature and decoded
dimensions, the unchanged destination/description, and the `wpUpload` or
`wpUploadIgnoreWarning` button in multipart form data. Also check PNG repair,
matching JPEG/WebP/GIF preservation, cross-format GIF output, a browser-readable
BMP/SVG input, an edited destination, cancellation while
preparing, a failed decode followed by retry, and return/purge after native
warning/stash confirmation. Browser fixtures can capture the final FormData or
post to a disposable localhost receiver without writing wiki uploads. An
authenticated staging upload still needs a deliberately chosen disposable file;
fixture conversion does not prove live server acceptance. Deployment publishes
the skin module directly; no Common.js edit or private host-script install is
needed. Leave MediaWiki's MIME and upload authorization checks enabled.

For Itembox, use a synthetic primary-capable 2H Blunt weapon with DMG 45 and
Atk Delay 52: the generated bonus should be `41 @ lvl 55`. A 1H weapon with
DMG 40 and delay 50 should show 30. A hand-to-hand weapon with DMG 16 and delay 22
should show 13, including both +11 Amplification states. Check existing explicit values on the DMG
line, delay line, and their own line, plus zero; no second bonus should appear.
With the slider active, check the [example damage row](images/item-slider-damage-row.png).
AC on the DMG line moves next to Backstab when present. Check that cards
without Backstab and cards with AC on a separate line keep their original
AC placement. The bonus and Ratio finish the damage line. Check formatted
DMG, a missing bonus, and a final line without a trailing break. On narrow
cards the Ratio label and value should wrap together. Recheck after a rank
change, reset and dynamic content refresh. Open an item preview with the
mouse and keyboard and confirm the same layout at base rank without controls.
Check article and item hover output on staging after the separately approved
template publication. Item rank changes should leave the damage bonus's base-stat
default unchanged. The parser fixture verifies template output, not live
ResourceLoader, uploaded icons, or staging hovers.

ItemLevelSlider's pure engine and coefficient JSON are shared with Eye of Zomm
through release-time source synchronization. The wiki uses its deployed files;
each app version bundles exact reviewed source and keeps those formulas fixed.
A formula change needs a normal wiki deployment and a new app version after
synchronization. Features that read new template parameters also require
separate database publication. See the
[shared engine guide](../extensions/ItemLevelSlider/README.md).

For `Neg`, run both Node item tests above, `php ops/test-ajax-hover.php` and
`php ops/test-item-reader-copy.php`. On a configured wiki, run
`php maintenance/run.php ./ops/test-item-reader-copy.php` to parse the reviewed
Itempage and Itembox together in memory. Check mixed cards with HP −25 at
rank 5 and `5 + 16/32`. Expect −37 and −38 with `Neg=yes`, or −13 and −12
with `Neg=no`, blank or omitted. Reset to rank zero and verify −25 on both.
Negative regen and haste stay fixed. Verify that the new-page blueprint
offers an empty `Neg` field and transient hover previews still show base stats.

Rules revision 2 truncates positive primary stats above 10 after fractional
scaling. With current wiki stats treated as base values, check HP 50 at
`5 + 4/32` gives 75, AC 14 at `6 + 5/64` gives 22, and HP 50 at `4 + 4/16`
gives 71. The first two distinguish floor from rounding; the third distinguishes
fractional from whole-rank progress. The pure engine and DOM fixtures use literal
observations for these cases, plus negative-penalty preservation. The engine
guide retains the unresolved Vambraces AC 15/rank 3/displayed 16 discrepancy.
Revision 3 fixes whole-rank decimal weight ceiling boundaries without changing
rates: check base 2.5 at ranks 8/10 gives 0.7/0.3, base 1 at rank 10 gives 0.1,
and base 5 at rank 2 gives 4.1. Genuine fractional tenths still ceil upward;
nonzero rank fractions retain the existing logarithmic curve. The pure fixture
uses an independent integer oracle over all base tenths through 100 and ranks
0–11, plus decimal rate/precision variants and fractional-state preservation.
Revision 5 uses the [companion observations](https://github.com/kaltinril/everquest-companion/blob/85bd22b399347b8ec61740d9ebb16045d66f5d23/src/shared/itemUpgrade.ts#L40-L163).
Check Mana −45 with `Neg=yes` at 1 + 1/2 for −52. Only positive attributes,
ordinary resists, AC, HP, Mana, Endurance and regeneration qualify for
generated Void. Two distinct fields grant +1 per rank. Intrinsic Void 25
at rank 5 is 30 and −25 stays −25. Suppress duplicates even for explicit
zero or unknown. Observed Void alone cannot establish a base value.

At +11 check both states of the Amplified checkbox. Engineer's Ring changes
from AC 42 to 46, HP 16 to 17, attributes 16 to 16 +1 and Void 11 to 13.
Wu's Fist of Mastery moves from DMG 32 at +10 to 33 and 36 at +11, with
Accuracy +27.5% in both +11 states and Void +2 only when amplified.
Check the same control on a mixed equipment list, then reset to +0.

Run `php ops/test-amplification-catalog.php` alongside the engine and slider
tests. With the Kunark catalog, Gnoll Slayer (final) should show 31 empty,
34 with its own amplification and 39 as Warrior with Blackstone Maul.
That swap leaves Primary only. Check that Use own restores Primary and
Secondary. A ranged-only donor should disappear from the list and fail
the manual fallback. A Primary/Range donor must leave only Primary on
this sword. The engine suite covers every pair of weapon slot combinations.
Check Antonian Javelin with Brokenskull Club. It keeps Range and Ammo.
A Range-only donor should remove Ammo until the preview ends.
Switch to Ranger, select Arydryidriyorn and confirm 36, +10 HP, heroic STR
and WIS +1, SV Disease 52 and the shared RNG class. Use own resets to 34.
On Hammer of Exoneration check Warrior and Necromancer for 26 with Rod
of Annihilation. Add Monk and verify that the grid collapses to three codes.
Reload, reopen the Classes row and remove Necromancer for 22 with Bo Staff
of Trorsmang. Test both keyboard and pointer interaction on narrow cards.
Run `php ops/test-player-list.php` for the private character lookup. Test one
uploaded character, several characters, manual overrides and failed saves
in the slider suite. Keep account choices separate from guest preferences.
On Greenmist verify that ties retain own. Check the fallback with no local
pack. Closing a comparison while loading must leave unamplified stats.

On Equipment By Class, set a slot, stat and compatible damage type. Save
Bard, Warrior and Enchanter on a weapon comparison, then revisit the builder.
Check all three defaults and the previous filters. Results should appear only
after Search and include equipment usable by any selected class. A temporary
change to the search must leave the saved character combination intact.
Repeat with a one-class default and check that the other two fields clear.

For ItemLevelSlider, check Backstab and Accuracy inside article and hover item
frames at rank zero, a whole rank, and fractional progress. Backstab uses the
original Backstab field independently of DMG; check `BACKSTAB`, `BACKSTAB DMG`,
and `BACKSTAB DAMAGE`, including zero/negative values. Accuracy should appear
for melee/ranged weapons with positive standalone DMG, excluding AMMO-only
cards, and disappear on reset if the slider generated it. Existing percentage
Accuracy adds the rank gain; existing nonpercentage Accuracy remains unchanged
without a duplicate row. Check narrow cards, multiple cards, repeated refresh,
and content inserted through `wikipage.content`.

The working screenshot models are `B + floor(B * (fullLevel + fraction /
2^fullLevel) / 20)` for Backstab and `2.5 * log2(2^fullLevel + fraction)`
percentage points for Accuracy, truncated down to one decimal with trailing `.0`
removed. Thornstinger at `5 + 4/32` should show Backstab 15 from base 12 and
Accuracy `+12.9%`; Serpent's Tooth at `8 + 1/256` should show Backstab 18 from
base 13 and Accuracy `+20%`. Bow of Underfoot at `4 + 1/16` should show
Accuracy `+10.2%`; Staff of Elemental Mastery: Water at `4 + 8/16` should show
`+11.4%`, which distinguishes truncation from rounding to `+11.5%`.
Fractional Backstab interpolation and the fractional
Accuracy curve remain inferred. The official
[September 22, 2026 patch notes](https://www.everquestlegends.com/patch-notes/eql-update-notes-9-22-2026)
confirm upgrade scaling for Backstab and Accuracy on melee/ranged weapons, but
do not specify these formulas. These slider changes run in the filesystem
ResourceLoader module and require no database-template publication.

## Zone NPC summaries

Run `php ops/test-dynamic-zone-summaries.php` and
`php ops/test-dynamic-zone-admission.php`. Verify the Chardok NPC table has
one seven-cell row per listed NPC, with no nested tables. Grand Advisor
Zum`uul should show the short description, and Grand Herbalist should remain
a separate row. Check the full Gate mechanics on the NPC article. Reparse
the affected zone after deployment if its prior output is cached.

## Equipment scoring

The wiki bundles the browser-only ranking functions from a reviewed local
Eye of Zomm checkout. The sync script uses that checkout's pinned esbuild.
The PHP adapter already produces literal +0 values, so the bundle omits
the tier slider and its rules. Maintain fallback weights, eligibility
rules and the 5% margins in the desktop source. The current weights come
from the Stat weights article. Publish its reviewed seed once with a fresh
backup and expected revision zero after deploying EQLClientData. Never
replace the edited article during a software release. Check signed-in save
validation, anonymous reads and the JSON revision against the article. Update the browser file by running
the first command without `--check` and review the diff. Bump the local
index filename version in `EquipmentIndex.php` when the projection changes.
Only a writable cache directory outside the web root is eligible. Without
PDO SQLite or during a cache failure the builder batches current article reads
directly. Check cold and repeat searches on the same class set and slot.
An edit must replace only the affected page on the next search. Check rank
changes, focus previews, sorting and the shared calculator on both builds.

Test the Immersive era toggle with a guest search and an uploaded character.
One click should restore every era, including items hidden by the other modes.
On, Outline and Hide should share one eligible pool. Switching in place
should leave the current slider and sort intact. Check that a superior
out-of-era item changes orange badges only when the filter is Off.

```sh
node ops/sync-equipment-scores.cjs ../EQL-EOZ --check
php ops/test-equipment-cache.php
php ops/test-stat-weights.php
php ops/test-player-list.php
php ops/test-character-effects.php
node ops/test-equipment-class-defaults.cjs
node ops/test-equipment-ratio-sort.cjs
node ops/test-equipment-upgrades.cjs
```

For equal positive weights, one, two and three benefiting classes yield 75%,
90% and 100%. Test the separate mana rule with Warrior / Monk / Cleric.
Only the Cleric contributes, so Wisdom and mana regeneration use 75% of the
Cleric value and flat mana uses 50%. Reordering the classes must preserve
the result. The article remains the source of individual weights.

The PHP fixtures model item edits and visibility using synthetic data.
The jsdom checks cover account changes, numeric sorting, virtual filters,
empty and paired positions, two-handed replacements and slider independence.
Check that a comparison opens with the largest numeric upgrade first and that
a manual sort survives an era toggle. Compare a multi-slot weapon in an ear,
in a hand and in Range. Only the Range comparison should start counting
damage divided by delay when adding Ranger to a melee build.
For a staging check, try an account with several characters and an account
without a sheet. Search twice after changing one item page. Check the current
base on both sides of the swap. A comparison should use one sheet lookup on
load and one bounded worn-item POST alongside each table search. No caller
needs the Eye of Zomm database. Normal builds, guests and the tutorial
must still work with the optional score module unavailable.

## Optional anonymous talk contributions

[`EQLTalkContributions`](../extensions/EQLTalkContributions/README.md) is not yet
enabled on the audited live site. Its activation changes private environment
settings as well as loading the extension. Use the exact block in its guide:
anonymous and unconfirmed named users may contribute to talk pages; subject
pages require a named account with confirmed email. Core protection, blocks,
sessions, CAPTCHA, and rate limits still apply. The policy covers all talk
namespaces, including Magelo Blue/Red talk, and keeps IP attribution by disabling
automatic temporary accounts.

Use an ignored local configuration overlay for the read-only integration check
above. Browser verification should cover existing/new talk pages, subject-page
denials, confirmed/unconfirmed accounts, Verify2Edit navigation, protected talk,
and the signup form's required email. Permission probes do not verify saved
revision attribution; state separately whether a synthetic local save was checked.
Staging's live-login gate remains unchanged and prevents a normal logged-out
browser check. Restore the previous restrictive settings before unloading the
extension; see the extension guide for safe rollback ordering.

## Staging and release quirks

For canonical URLs, robots, sitemap and item-description changes, run the focused
checks in the [SEO guide](EQL_SEO.md#checks-and-release). Verify both environments:
staging must retain its hostname, access gate, `noindex` policy and disabled
sitemap. Source fixtures do not establish web-server redirects or live access.
For item previews run `php ops/test-ajax-hover.php` and
`node ops/test-item-hover.cjs` (jsdom). The latter renders observed NPC loot
after the skin loads, using bundled jQuery and synthetic helper responses.
On a live NPC page, hover a generated item without moving the pointer again.
Check its icon and stats, move away, then return to the same link. Check that
manual cards still open and grouped drops still link to their set pages.
`python ops/test-hover-response.py` also exercises actual HTTP header handling
with synthetic parser/database inputs, including standalone versus transcluded
list output. Run `php ops/test-canonical-sitemap.php` for the registered native
REST/generator contract. A separately installed private
`ops/check-canonical-sitemap.php`, run with
`php maintenance/run.php /private/path/check-canonical-sitemap.php --all`, can
compare every sitemap range against real staging rows using process-local
configuration and cache; it does not enable staging's public sitemap or publish
pages. Repeat actual article, auxiliary-response and sitemap checks after release.
The [November item investigation](SEO_ITEM_INDEXING_2026-11.md) distinguishes
measured defects and deployment verification from Google's inclusion decisions.

- Contributions target `staging`; the owner separately approves `main` releases.
  Promote specific reviewed changes, not the entire staging branch.
- Every push to either deployment branch runs a file deployment, even docs-only
  pushes. The [incremental receiver](INCREMENTAL_DEPLOYMENT.md) leases the actual
  installed revision, validates and backs up touched managed files, and checks the wiki API.
  It does not apply database schema migrations or publish arbitrary wiki pages.
- A staging push or hourly scheduled eligibility check copies the entire live
  wiki/forum database when the previous successful refresh is at least 24 hours
  old. Explicit manual refresh bypasses the limit; scheduled refresh never forces
  recovery of an interrupted replacement. The workflow schedule runs from `main`,
  so a staging-only workflow merge is insufficient to activate it.
  This is a full replacement, not a database diff: staging-only DB edits disappear.
- The public Eye of Zomm pack uses the same hourly-check/24-hour-success rule,
  with a separate private marker written only after successful GitHub publication.
  The desktop checks the small manifest at startup/hourly and downloads changed
  data; it does not request private DBs or trigger a host build. Local-only builds,
  skipped/overlapping checks, and failed publication never defer the next automatic
  source refresh; a successful manual publication does advance freshness.
  See [the complete shared policy](../PROJECT.md#unified-data-refresh-policy) for
  timing, force behavior, recovery, and separate host installation requirements.
- Only missing uploads/attachments and related mutable assets are copied.
  Existing staging files stay; replacements can remain older and production
  deletions do not propagate. Compare the relevant image bytes when reproducing
  an asset bug.
- Staging isolates databases, cookies, bridge secrets, caches and login policy,
  disables outbound mail/CAPTCHA/automatic jobs, and checks a live admin session.
  The access policy is loaded from ignored `EQLStaging.php`, not shared production
  code. Do not copy it into normal login code.
- Staging preparation rewrites an explicit list of production URLs. Local and
  new custom files can still contain live links or fetch live hover data. Check
  the browser network requests and the current
  [`staging-prepare.php` on the staging branch](https://github.com/Maergoth/EQLWiki/blob/staging/ops/staging-prepare.php)
  before claiming an integration test is completely isolated.
- Staging deployment/refresh reapplies the reviewed Sky Common.js section. It
  does not automatically publish Icon Finder or Icon List database pages.
- Host-script changes are installed separately. A receiver rollback restores
  managed application files, not arbitrary DB changes; [`rollback.sh`](../ops/rollback.sh)
  currently targets production. Keep separate recovery copies for data edits.

## Automatic NPC recorded loot

For the [observed loot overlay](NPC_RECORDED_LOOT.md#observed-loot-display),
run `php ops/test-drop-set-members.php` for literal catalog syntax,
`php ops/test-drop-set-lookup.php` for MediaWiki queries against in-memory
SQLite with synthetic public revisions, `php ops/test-drop-database.php` for the
pooled API and `node ops/test-drop-overlay.cjs` with jsdom for rendering.
Run `php ops/test-drop-cumulative.php` and `php ops/test-drop-integration.php`
for title resolution, pagination, history and database links. Check that a
case variant and a rank produce one combined count on the authored item,
including names with a colon. Test both the signed-in edit link and the
anonymous login return target for a missing item without creating a page.
Check that two different base items collapse across API pages, one item plus
a rank stays a singleton, and Motes and Fragments disappear. Verify existing
set links, hand-entered rates, keyboard focus and narrow layouts on staging.
For a scroll, test a same-wiki `Spell:` link against a matching raw item name
with no `itemTitle`. Expect one manual entry with its original hover and rarity.
Check that an authored rate still wins and the effect link remains distinct.
Check the closed scroll group before reports return. Expand it and verify
the same disclosure stays open when more scrolls arrive. Check that treasure
sets precede the disclosure after the pool loads and the summary text starts
in the same column as ordinary item links on desktop and mobile. Run
`php ops/test-eoz-spell-loot.php` for the scoped Eye of Zomm export.

To update the reviewed spell reference, run
`php maintenance/run.php /private/path/BuildSpellLootLevels.php` with the
[read-only generator](../ops/BuildSpellLootLevels.php) outside the web root.
Capture stdout privately. Review stderr conflicts and the diff, including
redirect spellings and multi-class ranges. Only the name, level bounds and
article title belong in `extensions/EQLClientData/resources/spell-loot-levels.json`.
Copy identical bytes to Eye of Zomm's `app/spell-loot-levels.json` for release.
The ResourceLoader package and desktop app read this locally. The generator
does not run at page view or during scheduled dataset exports.

For the kobold king example, expect Bronze Armor Set, Fine Steel Weapons and
Classic Mid-Tier Treasures when the observed pool contains multiple pieces of
each. The full Drop Database should still show the individual observations.

[`DynamicZoneList`'s reciprocal lookup](NPC_RECORDED_LOOT.md) fills native NPC loot
and item Drops From fields while rendering public authored relationships, including
manual pages created in either order. Existing zone lists and normal/raid sections
are reused with current public canonical proofs. Typed affected-field coverage
separates verified source edges, finite collections, broad/unsupported contexts
and renderer capability; unrelated page prose and bonus-stat values are not
source policy. Global Unique cannot be inferred from a small direct-source list.
Targeted old/new cache purges repeat after
link updates. Stored wikicode and native Common/Unique fields remain intact. Run these bounded,
synthetic checks without a database:

```sh
php ops/test-contribution-coverage.php
php ops/test-npc-loot-source.php
php ops/test-npc-loot-lookup.php
php ops/test-npc-loot-renderer.php
php ops/test-item-drop-lookup.php
php ops/test-npc-loot-invalidation.php
```

With a configured private local wiki, also run
`php maintenance/run.php ./ops/test-npc-loot-mediawiki.php` for unsaved parser
integration. An optional `--output` writes synthetic HTML to a private path.

Check both page-creation orders, real versus prose links, redirect/case collisions,
normal/raid contexts, authored-list deduplication, public revision visibility,
discovery limits and cache expiry. An unsaved real MediaWiki parse should also
verify original item hover markup, transclusion dependencies and the generated
heading's lack of a source-section edit link. Fixtures alone do not establish
live coverage. No template publication, schema installation or database refresh
is part of this feature's deployment.

## Header and todo browser checks

Check a scrolled article and fragment navigation, floating menus, keyboard
access/Escape and narrow layouts. For signed-in readers, scroll below the title
and confirm the original search and menu controls remain accessible; no duplicate
Vector header should be rendered. Check plus/pencil visibility on modern heading
wrappers and legacy headings: hover and keyboard focus reveal both controls,
moving onto the pencil keeps them visible, and touch devices retain direct access.
Confirm one Edit opens source while native
editor switching still works. Add a page and a section, cancel confirmation,
edit rich notes/nested checkboxes, move progress to/from 100 and reload. Check
anonymous/account separation and a failed save without discarding its draft.
Synthetic API/DOM tests do not establish a live account save or browser layout.
Also try a comparison and an ordinary Equipment By Class search. Track two
items and confirm the icon, slot, saved score, drop links and checkbox survive
reopening. Check the two columns on desktop and the Equipment tab at phone
width. Search, manual sorting, era changes and the example in the tutorial
must not write any list changes. Verify a clean account reopen picks up
external changes while a dirty draft keeps its original baseline.
Normal application deployment loads these registered skin modules; no database
interface-page sync or schema update is needed. Staging database refreshes can
replace account preference lists.

## API access and license checks

Run `php ops/test-crawler-access.php` for the separate page restriction.
Check raw, history, export, article and HEAD requests with a listed fixture
and with unrelated tools. Confirm normal content before and after a denied
request at the same URL. Compare robots.txt and the sitemap with their previous
responses. Simulated crawler headers test routing only, not actual indexing.

Run the [API tests](CLIENT_API.md#installation-and-recovery) with SQLite and
OpenSSL. The app key test includes both permission hooks, synthetic client
names, login, cutoff and key handling. Verify the deployed Action and REST
responses independently, including an unrelated client and normal navigation.
Check `meta=siteinfo&siprop=rightsinfo`, the disabled footer message, editor notices
and [copyright notices](CLIENT_API.md#content-licensing-and-service-access)
after private settings and reviewed database pages have been published.

## Wiki tutorial browser checks

Open a plain article in a fresh browser profile. Check the welcome screen,
choose a section, follow a topic to another page, then use Back and Skip Section.
Check that Escape or Skip Tutorial prevents another prompt after reload. Reopen
from the user menu or `/Main_Page#wiki-tutorial`. Repeat with a staging account
in a second browser to check the account marker independently of local storage.
Try keyboard navigation, a narrow phone, a short landscape screen and reduced
motion. Check the spotlight against the actual control after scrolling, resizing
and delayed widget loading. Visit the to-do, equipment search, item slider and
build examples. Check that existing values and saved lists survive exit.
Compare staging with the current database pages when a selector is missing.
See the [skin guide](../skins/EQLImmersive/README.md#wiki-tutorial) for link format
and state boundaries.

## Maintenance scripts are not routine tests

For global loot counts, run `php ops/test-eoz-loot-counts.php` and review
the complete count total and any aggregate scan errors in the build log.
Run `php ops/test-eoz-relationship-coverage.php`, `php ops/test-contribution-coverage.php`
and `php ops/test-npc-loot-source.php` when source parsing changes.
For a full refresh, compare the two reason histograms in
`Global loot item diagnostics` with the count index. Their sum should equal
the number of incomplete rows. Only the under-six histogram describes items
that still need source evidence for classification. Display-name collisions
in the client are independent of these producer counts.
When extending count parsing, test missing and wrong-type targets as well
as successful resolutions. For a reviewed annotation verify the entire
public card, including every link and qualification. The review key binds
the canonical title, one LF and the complete public source using SHA-256.
An edit must invalidate that exception. Never encode a count in the registry.
If all counts are incomplete, check unbounded groups and their public source
revisions before trusting Unique classifications. See the
[loot source investigation](LOOT_SOURCE_GROUP_COUNTS.md).

For Eye of Zomm producer changes, run the source-only regression above and lint
`maintenance/BuildEyeOfZommPack.php`. Keep the corresponding producer and catalog
in the [desktop repository](https://github.com/Maergoth/EQL-EOZ/tree/codex/wiki-map-integration-audit)
aligned. `Class: ALL except` must export the playable-class complement, explicit
`NONE` must remain distinct from unknown `[]`, and wiki `Y, X, Z` location order
must not be converted to viewer axes in the producer. Add exact zone aliases
without renaming the canonical viewer records or guessing unknown zones.

Intrinsic Void export checks must cover `SV Void`/`SV Corruption` aliases,
positive/negative/zero literals, grouped resist fields with Void first or last,
consistent duplicates, conflicts and explicit unknowns. The typed key is
`SV_CORRUPTION`; no base or tier bonus is inferred when the field is absent.
Check both the pure numeric parser and actual rich `buildItemRecord`, retaining
display text and source revision. Notes/effects, comments and unexpanded
template/protected content cannot establish a numeric base. These source-only
fixtures do not rebuild or publish a dataset.

Quiet routine-item decisions require the rich record's versioned
`contributionCard` proof from `EqlNpcLootWikitext::itemContributionCard`. Keep
unknown auxiliary metadata, duplicate fields, nested/protected stats and any
stat line beyond the exported sixteen-line bound incomplete. Supported context
fields include literal `Neg=yes` or `Neg=no`, `itemname`, `statsblock`, `dropsfrom`/`drops_from`, `lucy_img_id`,
`icon`/`icon_id`, `notes`, `soldby`, `merchant_value`, `recipes`, `relatedquests`
and `foraged`; only bounded literal ItemWhereTable/ItemWhereRow/Loc/VeliousGray/Era
wrappers are recognized there. Literal related-quest associations set
`questContext` and do not establish importance. Test the actual rich exporter as
well as the pure parser so discarded display lines cannot masquerade as absent
effects. Mirror the parser, builder, collector and catalog to the desktop repo.
Required/card field names retain MediaWiki's case-sensitive spelling; the
actual `lucy_img_ID` icon spelling is also explicitly recognized. Case-distinct
template names and ignored parameter spellings cannot borrow proof.

The optional catalog `viewerId` selects an explicitly reviewed primary archive
when multiple supported archive IDs share a display name. Retain a verified
logged short name before this preference, including an alternate supported ID;
an unknown or conflicting short name must not silently load a different map.
The exact client filename aliases `oceanoftears` and `newsebexp` belong to the
existing Ocean of Tears and New Sebilis Expedition records. The desktop tests
compare every catalog alias and the seven documented client filename equivalences
against the pinned viewer registry, including exact-ID precedence when both
archives exist and separate missing-archive results.
Recognized explicit NPC template zones win over categories and preserve every
listed zone; categories and title suffixes are fallbacks. Include conflicting
categories and multi-zone fields in producer regressions.
Also preserve an exact literal `zone = Various` as `zoneScope: various`, scoped
to its own NPC template; category-derived zone rows remain unchanged. Test mixed
normal/raid templates and a phrase containing Various which must not get this marker.
Retain `categoryZones` separately from explicit spawn zones and test a categorized
zone omitted by the spawn field. Clients can recognize the existing dynamic list
membership without replacing authoritative map/stat records or crossing raid scope.

Raid tests must include an uncatalogued future zone, nested/sibling headings,
normal and raid variants with the same NPC name, an explicit raid-only boss,
entrance Voidling exclusion, and section-specific item sources. Do not copy a
public NPC coordinate into a derived raid variant.
Drop-source regressions must also cover Hate-shaped `VeliousGray` NPC links,
display labels/revamp notes, wrapped/era-annotated zone headings, nested actual
NPCs versus `Loc` annotations, and an exact normal/raid drop-to-NPC join. Never
repair these identities by stripping arbitrary template text in the client.
Include a structured `ItemWhereRow` with piped links, multiline/numeric arguments,
an unrelated Area link, an unknown zone, and normal/raid source joins. Its own
zone must not leak into the surrounding bullet list.
A full presence index must retain categorized pages skipped for missing stats and main-namespace redirect
titles. Check both spellings of an apostrophe redirect in Eye of Zomm.
The generic resolver must retain the redirect name and canonical title,
preserve the untyped status and leave independent titles ambiguous.
Limited exports must set `wikiEntitiesComplete` false. Never interpret a
filtered intel list as the complete set of wiki pages.

NPC `known_loot` reconciliation regressions must include an item absent from its
own reverse source list, duplicate evidence in both directions, differing item
page/display names, internally case-distinct titles, a local redirect, a repeated
merge with zero new-source counters, normal/raid NPC template and nested loot
sections, unlabeled public templates beside separate raid stat templates, shared
variants and public revision/field provenance. Include explicit instance loot
without that instance's stat block and verify that a sibling loot heading returns
to its enclosing normal/raid template. Unknown wrappers,
namespace targets, notes, comments and prose cannot invent drops; no item record
may be synthesized from a missing/statless item page. `npcLootSourcesIncluded`
and reconciliation counters distinguish rebuilt datasets from older exports.

For observed drops, run both `php ops/test-eoz-exporter.php` and
`php ops/test-drop-cumulative.php`. Compare the [offline table](CLIENT_API.md#downloading-observed-loot-by-npc)
with scoped public rows, including unlinked names, one-report items, tier
merging, distinct Sebilis difficulties and the all-scope NPC denominator.
Only export public aggregate fields. Refuse incomplete projections and check
that limited builds omit both the map and its version. Leave the page-derived
source counts unchanged when an observation has no authored counterpart.

The fixture evaluates actual exporter methods with synthetic page objects;
it does not bootstrap MediaWiki or prove live database coverage.
Global count regressions also cover duplicate merchant `items_sold` parameters
at the five/six-monster boundary. Only the explicit global-export parser option
accepts repeated exact static NPC parameters with final-value semantics,
including an earlier blank loot field shadowed by a later list. Case-colliding
or dynamic parameter names and unclosed markup stay incomplete; a stray closing
brace outside every card is literal text. Default renderer/helper calls retain
their strict behavior.
Global exports recognize the reviewed static metadata templates `Chardok Revamp
Era Inline`, `Item Lore`, `Unconfirmed Itemlist`, `P1999`, `Era Short`, and
`Lootcheck`, without counting their badge/lore output as items. Unknown wrappers
remain incomplete. A zero-argument legacy item template requires independent
public current-revision verification of its literal unconditional item hover;
case-distinct template names never share that proof.
Explicit top-level `Gear Set` members export as `lootSets` and expand NPC set
references into member source counts. Regressions cover a sixth source supplied
by a set, direct/set and nested-set deduplication, aliases, incomplete sets,
cycles and expansion limits. Set titles do not become fictitious item entries.
Unconditional root-only list pools use the same verified public membership
contract. Conditional slot/class tables supply possible-member uncertainty only,
never all-items/all-mobs source facts. Tests must distinguish the public source
revision from the collection revision, retain statless metadata before rich
filtering, and exclude NPC redlinks/non-monster pages from version 2 count proof.
The [reviewed source-domain contract](LOOT_SOURCE_GROUP_COUNTS.md) requires
separate uncertainty-only tests: exact catalog closure/current public revisions,
identical-reference deduplication, unsupported member roles, unavailable or
dynamic catalogs, and terminal self-title stubs. Unaffected items can regain
complete counts without adding a single group-to-member drop. Public categorized
normal zones must also export without invented map metadata; test normal-only
literal `/who` aliases, placeholders, conflicting claims and curated metadata.
The versioned `wikiRelationshipCoverage` map records exact edges independently
from broad/unsupported/variant field capabilities. Include unrelated prose,
unknown wrappers, repeated affected fields, formatted nested zone tables and a
missing optional Unique Items cell. Run `php ops/test-eoz-relationship-coverage.php`
to check zone `hasRaidHeader` against empty sections, formatting, prose and
headings inside comments, templates or protected examples. Keep this optional
flag independent of table completeness and NPC membership. Mirror the parser
in the EoZ exporter and check the schema with `node scripts/check-exporter.mjs`.
A whole-page lexical opt-out is not this
contract; preserve the source research examples without deploying prototypes.
Test optional item `acquisitionSources` with `php ops/test-eoz-raid-exporter.php`.
The synthetic producer fixture checks anonymous same-revision access, nested
seller rows, forage and crafting links, explicit quest rewards, ordinary quest
references, and the 100-row cap. Keep role inference separate from NPC
relationships. A recipe using the item or an unmarked related quest cannot
prove where to get it. Check the matching EoZ schema, parser and display
with `node scripts/check-exporter.mjs` and `node tests/upgrade-sources.mjs`.

An approved source deployment and subsequent dataset rebuild/publication are
separate release steps, described in [PROJECT.md](../PROJECT.md#existing-scheduled-jobs).
Do not use a production export as a routine test or commit database snapshots,
generated packs, settings, uploads, or client archives.

The [component map](EQL_COMPONENTS.md) lists historical data-repair and dataset
tools. Read flags and defaults before executing them. Most repair scripts offer
dry runs, but [`backfill_smf_accounts.php`](../backfill_smf_accounts.php) writes
unless `--dry-run` is supplied. Its output can contain private account information.
`migrateItemPages.php` uses `--save` for writes and defaults to a preview directory
outside the checkout; explicitly choose `.local/` for previews.

Normal platform testing and maintenance mechanics are documented upstream:
[extension development](https://www.mediawiki.org/wiki/Manual:Developing_extensions),
[hooks](https://www.mediawiki.org/wiki/Manual:Hooks),
[ResourceLoader](https://www.mediawiki.org/wiki/ResourceLoader),
[Action API](https://www.mediawiki.org/wiki/API:Main_page), and
[maintenance scripts](https://www.mediawiki.org/wiki/Manual:Maintenance_scripts).
