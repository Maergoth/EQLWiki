# EQLWiki development and deployment

This repository captures the live eqlwiki.com application as of October 6, 2026:
MediaWiki 1.45.3, its bundled dependencies, extensions, skins, custom maintenance
scripts, and the SMF forum. Bundled vendor files are intentionally committed to
reproduce the installed release; dependency upgrades should be reviewed separately.

## Daily workflow

1. Pull `staging`, then create a feature branch: `git switch -c feature/my-change`.
2. Develop and test locally. Commit the changes and push the feature branch.
3. Open a pull request into `staging`. The check workflow lints changed PHP and shell
   files and verifies release packaging.
4. The owner reviews and merges the pull request. Staging deploys to the test wiki.
5. After testing, the owner separately approves promotion of the reviewed changes
   to `main`. Every main push deploys to production over SSH, including docs changes.
6. Check the **Deploy EQLWiki** workflow for its API health check and backup path.

For contributor onboarding and component ownership, start with [README.md](README.md),
[CONTRIBUTING.md](CONTRIBUTING.md), [the development guide](docs/EQL_DEVELOPMENT.md),
and [the custom component map](docs/EQL_COMPONENTS.md). Never promote the entire
staging branch to production; it contains environment-specific operational work.

The deployment workflow can also be rerun manually on `main` from Actions.
Avoid editing production application code in File Manager after this import;
the next deployment overwrites managed files. Commit emergency fixes to Git too.

## What stays outside Git

Pages, revisions, users, preferences, and forum posts are in databases, not this
repository. Uploaded images, forum attachments, avatars, generated `eql-static`
assets, and caches remain on the host. Refresh local data using a private database
export and file download; deployment never copies the local database to production.

`LocalSettings.php`, `bb/Settings.php`, and `BridgeSecrets.php` are ignored.
Complete sanitized templates are provided alongside them. Changes to site settings
must be reviewed in the template and applied separately to the relevant ignored
settings file. Never replace production settings with local development settings.

The optional [`EQLTalkContributions`](extensions/EQLTalkContributions/README.md)
policy also requires separate activation in ignored settings; it is not enabled
on production by publishing source or the sanitized example. Deploy the reviewed
files before applying its exact settings block with owner approval. Verify local
permissions and the anonymous browser flow first: staging's independent live-login
gate remains in place. For rollback, restore the previous email/group/temporary
account restrictions before unloading the extension or restoring older files,
so its absence cannot open anonymous subject-page editing. No database-page
publication or schema migration is required.

The four wiki/forum bridge scripts and the forum theme read their existing shared keys from
`BridgeSecrets.php`. Each wiki key must match the corresponding forum key.
Production secrets remain on the server. Local development uses separate keys.

Host-generated `php.ini`, `.user.ini`, logs, backups, and archive files are ignored.
The original cPanel `.htaccess` is versioned because it contains live routing rules.
The built-in local PHP server uses `ops/local-router.php` instead.

## Optional production ad trial

The [ad guide](docs/ADS.md) owns the X/1/2 preference and eligibility contract.
Production serves only with independent valid `$wgEQLAdSenseClient`,
`$wgEQLAdSenseFormat = 'multiplex-layouts'`,
`$wgEQLAdSenseMultiplexSidebarSlot` and `$wgEQLAdSenseMultiplexBottomSlot` values.
All defaults are blank; staging values never activate production. Blank production
settings keep the Ads control hidden and do not read ad preferences. With valid
settings, separate preference configuration keeps X/1/2 available on category,
special/account, talk and edit/history pages without Google, previews or reloads;
provider eligibility remains article-only. This separation needs normal source
deployment, with no additional host setting or database-page publication.
Off readers still have the control. Keep shared
Google Auto ads and Auto optimize Off and use separately issued Multiplex units.

Deploy only reviewed ad files to `main` with owner authorization, then verify the
installed SHA, release assets and API health before private activation. Put the
four public identifiers/settings in a mode-0600 private file outside the web root
and load it through an optional include in production `LocalSettings.php`,
guarded by `__DIR__ === '/home/eqlwikdq/public_html'`. The path guard prevents
a production settings file copied by staging refresh from loading production ads.
Hold `/home/eqlwikdq/deploy/EQLWiki/deploy.lock`, confirm no deployment is in
progress and the installed SHA still matches the reviewed release, and take fresh
private backups before editing. Validate PHP syntax before atomic replacement;
recheck unchanged inputs before writing and verify API health after installation.
Do not replace or display unrelated private settings. `ops/` and ignored files
are excluded from releases, so pushing a helper is not installing it.

Before serving, verify the site's AdSense approval, issued units, seller record,
current Google consent setup and public site branding. Publish the reviewed
privacy wording from the latest database revision with a fresh private backup;
verify its rendered text and absence of ad/CMP tags. The trial News entry is a
separate database edit, published alongside verified activation using the same
revision/backup/conflict checks. Neither publication follows automatically from
Git deployment. No schema migration, account migration or new analytics is added.

Verify anonymous defaults and retained Off/style choices, signed-in Off and saved
choices, narrow layouts, and no Google loading on Off or ineligible pages. A
fixture proves the expiry contract, not actual Google fill or consent delivery.
Record observed production results and limitations in the private release log.
For rollback, clear the production provider settings or restore the fresh private
backup under the same lock and health checks, then reload open ad documents.
Restore application code separately if necessary; leave staging settings and
saved user preferences alone. Staging's independent host configuration is
maintained from its reviewed branch and is not promoted wholesale to production.

## Deployment implementation

SEO routing, canonical links and the production article sitemap are application
files; see [the SEO release guide](docs/EQL_SEO.md). The separate private staging
`.htaccess` prefix must be installed explicitly when its source changes, with a
fresh private recovery copy and the existing access-rule renderer. Keep staging
login and `X-Robots-Tag` protections intact. Do not copy production settings to
staging or promote all of `staging` to enable search discovery.

GitHub Actions reads the actual installed commit through the private receiver's
`status` command, packages only changed tracked application files plus the
generated deployment asset marker, and streams it to the cPanel hosting account.
A complete manifest tracks removals; a null/unavailable baseline uses a full
repair bundle. It uses a dedicated restricted SSH key;
the key can invoke only `/home/eqlwikdq/deploy/EQLWiki/deploy-receive.sh` with a
full commit SHA, or read deployment status. It cannot start an interactive shell
or use SFTP.

The receiver validates protected paths and custom PHP syntax, saves the previous
managed files that will change, updates each changed file by rename, removes
previously managed files that were deleted from Git, and checks the public
MediaWiki API. On failure it restores
the backup and prior manifest/revision state. It refuses a delta whose base no
longer matches the installed revision. A multi-file release is not globally
atomic; use a maintenance window for changes that require all files to switch
simultaneously.

The packager installs the asset marker last. The skin registration callback uses
its commit SHA in a query-free `/eql-assets/<commit>/load.php` path; the tracked
rewrite rule preserves native ResourceLoader behavior. Normal reloads obtain new
stylesheet URLs without a hard refresh. The marker also participates in HTML
Last-Modified validation and existing application backups. See
[deployment asset caching](docs/DEPLOYMENT_ASSETS.md) for the route, rollback,
custom-endpoint limitations and verification contract.

Interactive Character sheets also require two separately published database
templates. Deploy the reviewed skin module first; review current template IDs,
make a fresh private backup and use the fixed-target publisher only with owner
approval. `ops/` is not deployed. See [the publication/recovery procedure and
unsaved capability checks](docs/CHARACTER_SHEETS.md). Skin deployment alone does
not activate the new talk-page template contract.

Deployments never run database schema migrations. Plan those separately with a
database backup and a compatible MediaWiki/extension upgrade procedure.

Server deployment state and backups:

```
/home/eqlwikdq/deploy/EQLWiki/current-sha
/home/eqlwikdq/deploy/EQLWiki/manifest
/home/eqlwikdq/deploy/EQLWiki/backups/<timestamp>-<commit>/plan.json
/home/eqlwikdq/deploy/EQLWiki/backups/<timestamp>-<commit>/files/
```

Use `ops/rollback.sh <backup-folder-name>` through the local SSH key to restore
the immediately preceding release. Incremental backups must be walked in reverse
order; rollback refuses a backup for a different current release. Receiver updates
are operational changes: review and install `ops/deploy-receive.sh` and its private
`deploy-files.php` helper explicitly; a normal release does not replace its own
receiver. Install the reviewed receiver/helper and staging companion scripts
before enabling the new workflow. See [incremental deployment](docs/INCREMENTAL_DEPLOYMENT.md)
for installation order, full repair, staging transformations and checks.
Legacy full backups retain `files.tar.gz` and are supported by the reviewed
rollback tool; new backups contain only touched files under `files/` plus their
recovery plan and previous deployment state.

Repository secrets: `CPANEL_DEPLOY_KEY`, `CPANEL_KNOWN_HOSTS`.
Keep the host fingerprint pinned; verify any host-key change through cPanel or
the hosting provider before replacing it.

## Dependency cache maintenance

Production web requests do not execute the background queue (`JobRunRate = 0`).
The owner-installed `ops/host-bin/eqlwiki-run-jobs.sh` is invoked by the existing
minute cron. Native HTML invalidation jobs advance dependent pages' freshness
after template/File changes; link-refresh jobs may parse pages and enqueue more
work. An edited page's own core invalidation is a separate path. A large queue
can therefore leave dependent pages stale even when browser responses require
revalidation. Do not compensate with a whole-wiki purge or periodic rebuild.

The reviewed wrapper prioritizes `htmlCacheUpdate` (at most 100 jobs/10 seconds),
then gives `refreshLinks` and `refreshLinksDynamic` ten jobs/five seconds each,
and all other native work five jobs/five seconds. These are job limits, not page
counts or a recovery ETA: native recursive jobs can fan out. One inherited flock
covers every phase and child process. Native throttling remains enabled, memory
is 192 MiB, CPU priority is nice 15 and idle I/O priority is used when available.
Per-phase hard deadlines total 38 seconds; the whole invocation has a 48-second
deadline and a two-second kill grace. No additional overlapping worker is needed.

The wrapper validates native JSON results, including failed jobs, exceptions,
memory stops and timeouts; shell exit zero alone is insufficient. It writes an
atomic private `eql-jobrunner-status.json` and at most 64 KiB of sanitized history
under `$HOME/private-cache/mediawiki`. Status includes actual phase counts,
termination reason and elapsed time, without job titles, parameters or native
error text. Interrupted work reports unknown counts. A successful bounded pass
does not mean the queue is empty; native backoff can report no ready jobs.

`ops/` is excluded from normal application releases. Install only the reviewed
canonical Git blob separately at `$HOME/bin/eqlwiki-run-jobs.sh`, retaining the
current cron line. Before atomic replacement, verify the current installed hash,
deployment and cron entry; hold the shared deploy lock and exclusive existing
runner lock; save a fresh private, fsynced backup. Preserve owner/executable mode,
verify syntax and installed bytes, then observe one bounded run or cron result.
Use read-only queue counts/oldest age plus phase status to assess catch-up;
do not start repeated manual drains. Roll back only to the verified backup if
the new wrapper fails. Source push alone is not proof of installation or queue
progress. Standard queue mechanics are documented in MediaWiki's
[job queue manual](https://www.mediawiki.org/wiki/Manual:Job_queue).

## Local Windows development

For the already configured private Windows installation, run
`powershell -ExecutionPolicy Bypass -File ops/start-local.ps1` from this folder.
This is a launcher, not a fresh-clone installer. It requires the ignored runtime
configuration, local database/tool files, and private local site settings; see
[the development guide](docs/EQL_DEVELOPMENT.md) for fresh-clone prerequisites.
The site is at http://127.0.0.1:8080 and its private MariaDB instance is bound to
127.0.0.1:3308. Tool paths and ports are recorded in the ignored
`ops/local-runtime.json`; database and bridge credentials belong in the private
database/site configuration files. Keep these files private.
An additional PHP process on 127.0.0.1:8081 handles internal wiki/forum bridge and
REST requests, so the Windows development server does not wait on its own request.

The local configuration disables email, production CAPTCHA requests, and automatic
jobs, and uses local databases and cache paths. The production database snapshot
contains private account data; keep the local database and migration backup private.
Stop the site and database with `ops/stop-local.ps1`.

All local install files now live beneath this checkout. `.local/runtime` holds
the private database, connection settings and process logs; `.local/tools/mariadb`
holds MariaDB; `.local/recovery` holds the previous install and migration recovery
files. These directories are ignored by Git, excluded from releases and blocked
by the local HTTP router. `ops/local-runtime.json` accepts paths relative to this
checkout. The supplied game icon library is retained privately in `eql_icons`.

### Full game icon library

Run `python ops/audit-icon-library.py eql_icons --output .local/icons/audit`
to compare game IDs against current uploaded files. This requires Pillow. The
audit writes a full manifest, missing-only import directory and conflict CSV.
Compare pixels as well as file hashes: encoding or artwork differences do not
necessarily indicate a wrong ID. Never renumber existing files speculatively.

Import missing icons with MediaWiki's `importImages` maintenance command, without
`--overwrite` or `--skip-dupes`: every game ID must retain its own file. The initial
library import preserves existing canonical uploads; differing supplied versions
remain only in the local source library. Only previously missing IDs are uploaded,
always as `Item_<ID>.png`. Existing names, bytes and references remain unchanged.
The audit and import manifests remain under `.local/icons` for review.

The active finder cache is built by `ops/host-bin/eql-icon-static-builder.php`,
with `eql-icon-catalog.php` beside it. Install both reviewed files into the host's
private `bin` directory explicitly. It indexes all uploaded `Item_<ID>.png`
files plus the existing Icon List media, so the display page's
range does not limit search. Schema 3 groups exact decoded pixels, retains every
filename as an alias, and fingerprints each unique image once in browser search.
The two-minute cron checks upload hashes even when Icon List is unchanged.
It also publishes a small `catalog-<generation>.json` without fingerprints.
`Icon List` uses this catalog to render at most 100 lazy-loaded images per page,
with an exact ID search and separate item/spell libraries. Every filename is
listed, including aliases grouped by the finder. The API is a metadata-only
fallback when the display catalog is unavailable.
Deploy the page from `ops/icon-list.wiki` using `ops/sync-icon-list.php`, with the
reviewed revision ID and a fresh private backup path. Load the skin module before
publishing this page content. Enumerating uploaded spell files preserves legacy
spell icons independently of the page markup.
For staging, the same cache wrapper supports `EQL_ICON_WIKI_ROOT`,
`EQL_ICON_PRIVATE_DIR`, `EQL_ICON_PUBLIC_DIR`, `EQL_ICON_LOCK`, and `EQL_ICON_LOG`;
use separate paths and locks for each environment.
Generation files are immutable and the latest three remain available.

The live JavaScript is the database page `MediaWiki:IconFinder.js`. Updating the
versioned copy alone does not update that page. Use `ops/sync-icon-finder.php`
through the maintenance runner with `--source`, `--expected-revision` and a fresh
private `--backup` path; it refuses to overwrite a concurrently edited revision.
Test on staging before applying the same source and cache builder to production.
For a local build, set `EQL_ICON_PRIVATE_DIR` and `EQL_ICON_PUBLIC_DIR` to private
state and `static/eql-icon-index` paths respectively. Run custom scripts as
`php maintenance/run.php ./ops/host-bin/eql-icon-static-builder.php` on Windows.

### Plane of Sky reward fields

`skins/EQLImmersive/resources/sky-rewards.js` is the reviewed Plane of Sky
section of `MediaWiki:Common.js`. Reward identities use item page titles instead
of hover descriptions, item levels, or stats. Recognizable old account/browser
field keys and the original browser-only keys migrate without deleting old values.
Previously lost hashed identities cannot be reconstructed when their original
text is no longer identifiable. Existing account buckets remain independent of
anonymous state; first-login migration follows the existing EQLUserState policy.

The resource file is deployed with the application, but Common.js is stored in
the database. After an approved production deployment, run the reviewed private
copy of `ops/sync-sky-rewards.php` through that wiki's maintenance runner with
`--source` pointing to the deployed resource, `--expected-revision` set to the
reviewed Common.js revision, and `--backup` pointing to a fresh private file.
The helper saves a recovery copy and replaces only the reward section, refusing
concurrent edits. Verify both raw Common.js and ResourceLoader's site module.
Staging's separately installed command wrapper reapplies the section after its
deployments and database refreshes. Production script updates require owner approval.

For regression checks, install `jsdom@27.0.0` in an ignored test directory, put
its `node_modules` directory on `NODE_PATH`, and run
`node ops/test-sky-rewards.cjs <private Common.js snapshot>` against the original
reward section. Tests exercise the actual EQLUserState service with controlled
API:Options responses, including tooltip changes, legacy migration, fresh DOM
sessions with persisted storage, zero/cleared numbers, and account isolation.

## Item mote penalties

Deploy ItemLevelSlider's engine, rules, PHP reader and DOM adapter together
with AjaxHoverHelper. After approval, publish the following database changes
in order. For each target review its current revision, compare the proposed
change, use a new private backup outside the web root and pass that revision
to the guarded helper. See the [publisher instructions](docs/EQL_SEO.md).

| Target | Reviewed source | Helper |
| --- | --- | --- |
| `Template:Itembox` | [itembox.wiki](ops/itembox.wiki) | `sync-itembox.php` |
| `Template:Itempage` | [itempage.wiki](ops/itempage.wiki) | `sync-item-reader-copy.php --target=itempage` |
| `Help:Contents` | [item-blueprint-neg.json](ops/item-blueprint-neg.json) | `sync-item-reader-copy.php --target=item-blueprint` |
| `API Documentation` | [item-contribution-neg.wiki](ops/item-contribution-neg.wiki) | `sync-item-reader-copy.php --target=item-api-note` |
| `Eye of Zomm (Tool)` | [item-contribution-neg.wiki](ops/item-contribution-neg.wiki) | `sync-item-reader-copy.php --target=item-eoz-note` |

The blueprint patch adds a blank field and an editor note to the Item Page
Blueprint reviewed at revision 199710. The helper stops if the subsection
has changed and preserves other sections. Existing items need no backfill. Verify
`Neg=yes` and an omitted field on separate cards using the
[development checks](docs/EQL_DEVELOPMENT.md). Restore individual revisions
from their private backups with edit-conflict protection if needed.

## Weapon damage bonus defaults

[`ops/itembox.wiki`](ops/itembox.wiki) is the reviewed `Template:Itembox` source,
based on public revision 209482. It generates missing damage bonuses at
[character level 55](https://www.everquestlegends.com/rulers-of-kunark) using the Dual Wield calculator's working model and floor
display rounding, while retaining explicit values and the existing Backstab
default. The template uses listed base weapon stats; item ranks do not alter
the generated value. No item articles need to be edited or backfilled.
ItemLevelSlider pairs inline AC with Backstab when present and ends the damage
line with the bonus and Ratio. Deploy its JavaScript and CSS together with the
EQLImmersive item hover script for both articles and previews. This layout
requires no template edit.

Application deployment does not publish this database template. After owner
approval, reread the current template revision, review any intervening changes,
and run the reviewed private copy of `ops/sync-itembox.php` through the target
wiki's maintenance runner with `--source` set to the reviewed wikitext,
`--expected-revision` set to that freshly reviewed revision ID, and `--backup`
set to a new file in an existing private directory outside the web root. Local
development can use the router-blocked `.local/` directory. The helper targets
only Itembox, refuses concurrent edits, and saves a recovery copy before writing.
Inspect `--help` first; do not run this publishing helper as a routine test.

Use `php maintenance/run.php ./ops/test-itembox.php` for read-only parser checks:
the harness supplies an unsaved template revision in memory. After approved
publication, verify weapon articles and hovers, explicit overrides, and Rogue
Backstab. If rollback is needed, reread the current revision, save a fresh
private copy, and restore the original wikitext with the wiki's
[source editor and edit-conflict protection](https://www.mediawiki.org/wiki/Help:Edit_conflict).
The publishing helper validates the new damage-bonus contracts and does not
accept the original template as rollback input. A full staging database refresh
replaces staging-only template changes; republish the reviewed template after refresh.

## Authenticated dataset channel

The optional private copy shares the daily export. Install the reviewed
`ops/host-bin/eoz-channel.php` and refresh wrapper outside the document root
after deploying EQLClientData. Preserve the prior scripts and configuration.
Hold the deployment and pack locks for installation. Run `php ~/bin/eoz-channel.php init`
once to create the protected store and signing key in the existing private
mediawiki cache directory. Back up the signing key securely. Pin only the
public key in the desktop client. Compare the staged manifest and compressed
hash against the public pair before invoking `prepare`, `activate` and `check`
to seed the channel. Set `$wgEQLClientDataDatasetDirectory` to the absolute
path of the resulting private `eoz-channel` directory. Publish the reviewed
API_Documentation revision separately with a fresh private backup.

Under the pack lock, the private `mode` file selects open, transition or
restricted. Keep open during migration. The job prepares the new private
copy, performs the legacy push in open or transition mode, and atomically
activates the prepared manifest. If activation fails after a successful push,
the old private manifest remains available and the next hourly check retries.
Only the enabled destinations advance freshness. Local-only runs never publish.
Restricted mode needs separate owner approval, a migration notice, independent
application downloads and a review of public snapshots and old links. Changing
this flag cannot hide an existing GitHub branch or repository.

For recovery, disable the private endpoint via its setting and restore the
previous wrapper under both locks. Retain the signing key and signed snapshots.
For a content issue verify the previous manifest and digest before restoring it
atomically. Prefer republishing corrected data with a new version. The signed
desktop update index is managed independently of the dataset key and export.

## Unified data refresh policy

Production wiki pages and revisions are authoritative. Staging and Eye of Zomm
are separate consumers of that source; the desktop never pulls a private SQL
database, and its checks do not start exports on the host. Private database dumps,
accounts, settings, and uploads must never be published to the dataset branch.

| Consumer | Automatic eligibility checks | Expensive work | Manual behavior |
| --- | --- | --- | --- |
| Eye of Zomm public dataset | Host cron at minute 17 every hour, UTC | Build after at least 24 hours since all enabled channels last succeeded | Default wrapper invocation forces a build/publication; `--local-only` forces a build/stage without publication |
| Staging wiki/forum copy | GitHub Actions at minute 47 every hour, UTC, and before staging deployments | Replace staging DBs when the last successful replacement is at least 24 hours old | Explicit **Refresh staging data** dispatch uses `force`; scheduled runs use `if-stale` |
| Eye of Zomm desktop cache | Startup and hourly while the app is running | Check the applicable small manifest, download only a changed dataset, and validate before replacing the cache | **Sync with Wiki** requests a check immediately; it does not rebuild the source dataset |

Hourly eligibility checks avoid the roughly 48-hour gap that can occur when a
once-daily job tests a 24-hour threshold measured from yesterday's completion.
They do not mean hourly database replacements or full exports. Healthy automatic
rebuilds are normally 24–25 hours apart, plus work time and scheduler delay; this
is not a strict publication-time guarantee. The two host consumers use separate
locks and success markers, and do not claim one atomic snapshot of the wiki,
forum, and desktop data. Keep their start times offset to reduce coincident load.

`ops/host-bin` files are private host sources, excluded from application releases.
After review, install `eoz-pack-refresh.sh` into `/home/eqlwikdq/bin` separately,
preserving executable permissions. Replace only the existing Eye of Zomm cron
entry with the following rule; preserve every unrelated host job:

```cron
17 * * * * /bin/bash /home/eqlwikdq/bin/eoz-pack-refresh.sh --if-stale >> /home/eqlwikdq/private-cache/mediawiki/eoz-pack-refresh.log 2>&1
```

Under the existing `eoz-pack.lock`, the wrapper reads the private plain epoch
`eoz-pack-last-success`. It atomically advances that marker **only after** the
validated pack reaches all enabled channels. Local-only,
failed, skipped, and overlapping runs never advance it. Missing, malformed, or
future markers cause a rebuild rather than suppressing refreshes. Never infer
publication from the staged manifest's age: a successful local-only build or
failed Git push can leave an unpublished staged pack. When introducing the marker
after a separately audited manual publication, seed it only after verifying the
public manifest and pack hash against the reviewed pair; otherwise leave it absent.

Failed builds/validation do not publish, and failed synchronization leaves the
previous public dataset available. Keep the old success time so the next hourly
check retries. Desktop download/validation failures retain the last usable cache.
The dedicated force-pushed `Maergoth/EQL-EOZ` dataset branch contains exactly
`manifest.json`, `eqlwiki-eye-of-zomm-data.json.gz`, `robots.txt` and `CLAUDE.md`.
At Git sync, [eoz-sync-github.sh](ops/host-bin/eoz-sync-github.sh) copies the
public [CLAUDE.md](CLAUDE.md) and renders `robots.php` locally for `eqlwiki.com`.
The notices stay outside the pack and manifest. Local-only builds still stage
the original two files. Use the sync script for manual GitHub publication.

Deploy the application files first. Under the deployment and pack locks,
back up and install the reviewed sync script in `~/bin` with its existing mode.
For a notice-only update, verify the staged manifest and pack match the public
branch and GitHub publication is enabled before running the sync script on
that pair. Check all four files against their sources. Leave the refresh
timestamp unchanged. Restore the saved script if installation fails.
Run `bash ops/test-eoz-dataset-notices.sh` for an isolated Git publication test.

The scheduled staging workflow must also be promoted as an isolated reviewed
change to default branch `main`: [GitHub runs scheduled workflows only from the
default branch](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).
Merging the workflow into `staging` alone does not activate its schedule. Scheduled
and manual refreshes retain the same `eqlwiki-staging` concurrency group as staging
deploys. Do not use forced scheduled refreshes to bypass a failed replacement;
review its private log and recover explicitly. Source changes and host installation
are separate operations and must be verified separately.

The refresh wrapper validates the completed filtered JSON in a separate PHP CLI
process, with a bounded `768M` allowance before decoding and errors on stderr.
MediaWiki's own memory allowance does not carry into that process; the host CLI
default can be `128M`. Validator code is passed through stdin rather than a
multiline `-r` argument, because cPanel's PHP selector stats command arguments as
candidate filenames. Failed validation keeps the previously published pack and
does not invoke the publisher/syncer. `EQL_PHP_BIN` remains an optional override.
`bash ops/test-eoz-refresh-wrapper.sh` exercises the actual wrapper with synthetic
files, a low-memory selector fixture, and stub publisher/syncer commands; it does
not contact MediaWiki/GitHub or establish that a host copy has been installed.

The application-side producer is `maintenance/BuildEyeOfZommPack.php` with
`maintenance/zone-catalog.json` and `maintenance/ItemLootSourceCounts.php`; the
loot helper also uses `extensions/DynamicZoneList/NpcLootWikitext.php` from the
same reviewed application release. Eye of Zomm retains a matching source copy in
its `server/` directory. Review the
[companion desktop integration changes](https://github.com/Maergoth/EQL-EOZ/tree/codex/wiki-map-integration-audit)
when updating this contract. `ALL except` class restrictions export an explicit
playable-class complement; `NONE` is distinct from unknown `[]`. Exact wiki zone
aliases retain the viewer's existing canonical names, and NPC locations retain
displayed `Y, X, Z` order. These are JSON-content changes, with no SQL migration
or wiki-page edits.

Explicit recognized NPC template zones take precedence over categories, retain
all listed zones, and fall back to categories/title suffixes only when unresolved.
When rebuilding after alias changes, check conflicting categories and multi-zone
pages as well as blank-zone recovery; record multiplicity can change legitimately.

The producer also discovers Raid Instance sections from categorized zone pages,
preserving normal/raid NPC and item-source variants with public revision
provenance. Shared public coordinates are withheld from derived raid copies.
The presence-only `wikiEntities` index covers NPC/item candidates, template name
aliases and main-namespace page/redirect titles; only full exports mark it
complete. It contains no account data or private namespaces. After deployment,
verify King Tranix is raid-only, Fire Giant Warrior retains both variants, the
entrance Voidling stays normal, and a known skipped item remains in the presence
index. Check actual refreshed production counts rather than local snapshot totals.
The `kerraridge` alias resolves the Legends map/log stem to Kerra Island without
renaming the canonical viewer entry.

A staging merge does not install production producer files or publish corrected
records. After owner-approved promotion of the reviewed producer/catalog, the
next scheduled rebuild (or separately authorized manual rebuild) publishes the
filtered dataset. Keep host-script installation separate from application file
deployment. Verify the resulting manifest version, SHA-256, and aggregate output
before reporting the new data available to clients. Keep database snapshots,
settings, generated packs, and other private data outside the source PR.

`php ops/test-eoz-exporter.php` runs synthetic source-only contract checks without
bootstrapping MediaWiki, contacting a database, writing a pack, or publishing data.
It does not substitute for checking an approved rebuilt dataset.

A full pack requires the matching EQLClientData extension and a ready,
nonempty cumulative projection. The builder stops before publishing if
the aggregate read fails. Limited test builds omit observed drops. On a
reviewed refresh verify `meta.observedDropsVersion = 1` and compare
`meta.counts.observedDrops` with the number of item rows under all
NPC scopes. Each scope's reports must sum to its `totalReports`.
Compare a sampled NPC with the [public API](docs/CLIENT_API.md#downloading-observed-loot-by-npc)
and allow for reports received since the build. Do not publish submission
history, contributor data or private identifiers.

Global classification metadata uses `meta.lootSourceCountsVersion = 1` and the
top-level `lootSourceCounts` catalog, including statless and missing item titles;
rich item records mirror its count/completeness/canonical-NPC fields. Verify
the published gzip contains these fields after rebuilding, along with public
NPC redirect aliases. `meta.lootSetsVersion = 1` identifies the additive
`lootSets` map: each canonical set title has explicit canonical `items` and a
`complete` flag. Public top-level `Gear Set` members supply membership; NPC set
references contribute each member's canonical mob once. Verify that the rebuilt
Mistress of Scorn set source covers its members without duplicating item rows.
Reviewed metadata badges and independently verified static legacy item hovers
cannot make the whole count catalog incomplete, while unknown/dynamic wrappers
still do. Check both complete small counts and confirmed Common lower bounds.
No new wiki API, schema or host wrapper is needed. A
manual invocation of the already installed `eoz-pack-refresh.sh` without
`--if-stale` forces a build under its existing lock; `--local-only` does not
publish to GitHub. Source deployment and the later filtered dataset publication
must be verified separately.

## Staging and contributions

`main` deploys production; `staging` deploys https://test.eqlwiki.com. Forks open
PRs against `staging`. CODEOWNERS names @Maergoth for every file, and staging
requires an owner approval, resolved review threads, and the `syntax` check.
Only @Maergoth can update `main`. Both branches reject force pushes and deletion.
The owner can directly update staging for administration and can promote tested
changes to main. Never automatically merge staging into production.

Each staging push and scheduled hourly check requests `refresh if-stale`, unless
the last successful database refresh was less than 24 hours ago. The manual
**Refresh staging data** GitHub Actions workflow explicitly uses `force` and
bypasses the time limit. A refresh replaces the entire staging
wiki and forum databases, including any staging-only edits or accounts. Snapshots
use separate `mysqldump --single-transaction` snapshots; production databases are read only during
this operation. Uploaded files are independent copies: missing files are copied,
existing staging files are kept, and production deletions are not propagated.
Replaced production images can therefore remain older on staging.

Staging uses a separate document root, SQL user restricted to two staging
databases, login cookies, bridge secrets, cache directories, and access gate.
Outgoing wiki/forum email, automatic wiki jobs, and CAPTCHA challenges are
disabled. Staging is excluded from indexing. Production cron jobs remain separate.
Server-side forum bridge calls authenticate through the password gate.

Administrators enter staging with their existing live wiki login. The access page
verifies their live MediaWiki session through the production session bridge, then
checks current live groups: `sysop` (administrator) or `bureaucrat`.
Ordinary users, bots, and blocked users cannot enter. Passwords and two-factor
authentication remain on the live wiki; staging does not request or verify them.
The matching staging user is signed in automatically, and missing staging users
are provisioned. Elevated staging groups are synchronized from the live identity.
This works even when the staging database snapshot is older than the live account.

Host-only, Secure, HttpOnly access cookies last one hour. A minute cron expires
their web-server allow-list entries and rechecks the live session and roles.
Logging out of production, losing these roles, or becoming blocked revokes staging
access at the next check (normally within a minute plus the server cache delay).
The verification cookie is kept in private, mode-0600 server token files, outside
Git and the web root, and deleted when access expires or is revoked.
LiteSpeed briefly caches access rules, so the
sign-in page waits 12 seconds before opening staging. Existing production jobs
are preserved. Refresh/deployment locks also protect access-rule updates.
The private Basic Auth account remains for deployment health checks and internal
forum bridge calls; wiki administrators do not need its shared password.
Normal staging wiki/API/forum password logins and registration routes redirect
to the live-login gate or reject authentication requests. This policy is loaded
only by staging's ignored `EQLStaging.php`; its source is excluded from every
deployment archive. Production and local development do not load it.

Current staging-specific operational sources are maintained on the `staging`
branch: [command wrapper](https://github.com/Maergoth/EQLWiki/blob/staging/ops/staging-command.sh),
[release preparation](https://github.com/Maergoth/EQLWiki/blob/staging/ops/staging-prepare.php),
[live-session cleanup](https://github.com/Maergoth/EQLWiki/blob/staging/ops/staging-access-cleanup.php),
[login policy](https://github.com/Maergoth/EQLWiki/blob/staging/ops/staging-login-policy.php),
and [Sky script synchronization](https://github.com/Maergoth/EQLWiki/blob/staging/ops/staging-sync-sky-rewards.php).
The `ops/` copies on `main` can lag these changes; use the reviewed staging sources
for staging host maintenance. These scripts must still be installed privately.

Staging's optional [Talk contribution policy](extensions/EQLTalkContributions/README.md)
uses the reviewed activation block in the private, mode-0600 file
`/home/eqlwikdq/deploy/EQLWiki-staging/talk-contributions-settings.php`.
The refresh generator appends a conditional include at the end of staging
`LocalSettings.php`, after its existing isolation settings; an absent policy file
leaves the prior behavior unchanged. This retains activation through subsequent
database refreshes without changing the independent live-login gate. Staging
keeps email delivery/authentication disabled, so accounts with valid email do
not exercise production's confirmation-timestamp requirement; verify that
boundary separately with isolated fixtures.

Deploy the extension before activation. Separately install the reviewed
`staging-refresh.php` host copy, policy file, and matching include in the current
ignored staging settings under `deploy.lock`, with no `refresh-in-progress` marker.
Take fresh private backups of the current settings and host generator first;
application deployment does not install these private files. Verify staging
permissions and credentialed API health after activation. For rollback, restore
the prior rights/settings before disabling the policy hook, following the
[extension rollback guide](extensions/EQLTalkContributions/README.md#rollback),
and restore the generator/include if required. Keep staging login and isolation
overrides intact; these changes do not apply to production settings.

Deployment keys are scoped to GitHub environments. `production` accepts only
`main`; `staging` accepts `staging` and `main` (for manual/scheduled refreshes).
Each host SSH key has a forced command and cannot run arbitrary shell commands.
Pull-request checks receive no deployment secrets.

Server staging operations are installed at `/home/eqlwikdq/deploy/EQLWiki-staging`:
`staging-command.sh`, `staging-refresh.php`, `staging-prepare.php`, and
`deploy-receive.sh`, with `staging.htaccess` providing the HTTPS redirect and
access gate. The `access-handler.php`, `staging-access-lib.php`, and
`staging-access-cleanup.php` files provide the live-login flow and token expiry.
Changes to these operational scripts must be reviewed and
installed by the owner over administrator SSH; application deploys do not install
them. `staging-prepare.php` substitutes production URLs in the custom bridge,
theme, logout, image-upload, and skin files in the staging release only. It also
isolates logout cookie clearing and preserves password protection. Extend that
explicit file list when introducing other custom files with absolute site URLs.

During database replacement staging returns HTTP 403. A failed refresh leaves
staging in maintenance mode and does not advance its timestamp. Review the private
`refresh.log`, fix the problem, then rerun the manual refresh. Previous staging
refresh failures also block deployments and bypassing the failure via the hourly
skip check. A forced retry keeps the original recovery dumps until it succeeds.
Previous staging
database dumps are retained at `refresh/wiki-previous.sql` and
`refresh/forum-previous.sql`; only the latest recovery point is kept. Access
credentials and SQL dumps are stored outside document roots and outside Git.
The staging `last-refresh` epoch advances after databases, isolated settings,
missing-file copying, and API health succeed. The command wrapper then separately
reapplies the reviewed Sky Common.js section. A failure in that final script sync
fails the workflow without rolling back the successful database timestamp; a later
`if-stale` call still retries the script sync even if the database copy is skipped.
