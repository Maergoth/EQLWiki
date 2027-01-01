# EQLWiki custom component map

This map was audited on **October 7, 2026** against the tracked custom code,
sanitized configuration, public live extension/skin inventory, and public
`MediaWiki:` interface scripts. It covers custom entry points and known upstream
integration patches; it is not a line-by-line comparison of bundled MediaWiki,
SMF, or vendor files against pristine upstream releases.

Read [the development guide](EQL_DEVELOPMENT.md) for setup/checks and
[PROJECT.md](../PROJECT.md) for host operations. Recheck registration/configuration
when changing environments: a directory in Git is not proof that it is enabled.

## Code, content, and generated data

| Layer | Source of truth | Examples |
| --- | --- | --- |
| Application files | Git plus loaded registration/hooks | Custom extension PHP, EQLImmersive modules/templates, forum bridges |
| Wiki content/configuration | Database pages and revision history | Itempage/Spellpage templates, Lua modules, categories, VerifiedPages, Template:PageEra, SpellLevelSliderOverrides |
| Interface scripts/styles | Database `MediaWiki:` pages | Common.js/CSS, BlueprintLoader.js, IconFinder.js, ClassGuideDropdown.js |
| Private environment | Ignored settings and owner-installed host files | SQL/bridge credentials, EQLStaging.php, cron/deploy receiver copies |
| Mutable/generated assets | Uploads and cache generation | Wiki images, forum inline images, static icon catalog/index, Eye of Zomm datasets |

Normal file deployment does not publish arbitrary database pages, install private
host scripts, copy the local database to production, or run schema migrations.
Use the guarded sync helpers where available; do not assume a Git source mirror
is the currently executing database script.

## Active skin, layouts, and search

[`skins/EQLImmersive/skin.json`](../skins/EQLImmersive/skin.json) registers
`eqlimmersive`, the default skin. Its PHP class
[`SkinEQLImmersive.php`](../skins/EQLImmersive/includes/SkinEQLImmersive.php)
extends Vector 2022; Vector remains a required loaded dependency.
[`Hooks.php`](../skins/EQLImmersive/includes/Hooks.php) and
[`skin.mustache`](../skins/EQLImmersive/includes/templates/skin.mustache) own
the custom layout and conditional resources. See the
[skin guide](../skins/EQLImmersive/README.md) for module details.

Major custom skin behavior:

- `resources/main.css` bolds item links in equipment and quest-item columns,
  merchant and spell-page lists, and list or table item hovers. The
  `ext.eqlDropDatabase` styles cover NPC loot and the database item column.
  Rates, general article links, navigation and tooltip contents retain their own typography.

- `resources/ads.js`, the footer X/1/2 radio group, and `includes/Ads.php` own
  optional ad layouts: X Off, 1 horizontal Multiplex grid after the complete
  content card, 2 vertical grid on the right. Both scroll normally outside
  `main#content`; the 300px right column fits from 800px of usable space.
  Its gap and article padding taper on narrower pages. Below that width the ad
  follows the article. Wide tables can scroll locally. Google controls the
  real tile count and height; one selected unit is requested per document.
  In-page units mount only after the Google loader succeeds; blocked, failed or
  still-loading scripts leave no panel. Pending Multiplex units stay measurable
  below the article without a wiki label, margins or right-column reservation.
  Filled or optimized Multiplex units with visible, positive outer geometry
  enable that surrounding layout; geometry never hides or clips Google's
  creative. Explicit `unfilled` collapses the complete wrapper. Scoped status
  and size observers resume after BFCache restoration; they do not inspect
  frames, retry, refresh ads or change preferences.
  Fresh anonymous readers default to Right in landscape and Bottom in portrait
  or square windows. Explicit anonymous choices last 24 hours from selection in
  a host-only cookie, with a timestamped per-tab fallback; reads do not renew it.
  Named accounts default Off and keep their independent native saved option.
  Mode changes save first, reload once after Google loading, and restore scroll
  when possible. Production and staging require independent explicit publisher
  and Multiplex slot settings with exact-origin and article eligibility checks.
  Production excludes nonpublic/noindex views; blank staging settings retain
  synthetic previews without changing staging access. Separate `wgEQLAdPreferences`
  configuration keeps the selector available on category, special/account, talk
  and edit/history pages; only eligible articles receive `wgEQLAdSense` provider
  configuration. Preference-only pages save without advertising code, previews
  or reloads.
  Blank production settings and local clones keep the control hidden with no
  ad-option API reads. Off readers retain the control.
  Auto ads and Auto optimize
  stay Off. Only the ad choice is saved by this feature. The separate analytics
  module below has its own browser preference, configuration and consent gate;
  Ads X does not disable it, and ad configuration alone does not enable it.
  The [ads guide](ADS.md) covers configuration, preference failures, consent and
  rollback. [`ads.txt`](../ads.txt) is the public seller record.
  [`ops/privacy-policy.wiki`](../ops/privacy-policy.wiki) is authored policy source;
  publishing its database page and News requires separate current-revision,
  private-backup and edit-conflict checks. Git deployment does not publish those
  pages or update Google's account-side consent settings.

- `includes/Analytics.php`, `resources/analytics-preferences.js` and
  `resources/analytics.js` provide independent optional GA4 audience measurement.
  Valid `EQLAnalyticsMeasurementId` and `EQLAnalyticsConsentPublisher` settings
  enable first-party **Analytics settings** controls on the exact production
  host, including the tag-free privacy policy. Measurement admission separately
  requires current public/indexable main, category or Help content, anonymous
  read access and public revision text. Missing, private, suppressed, noindex,
  User/Talk/Special, authentication, edit/old-revision, forum and staging pages
  are excluded. Signed-in and logged-out visitors can be measured with any Ads
  choice, including X. `eql.analytics.state` supplies the browser-only preference:
  enabled by default, with a one-year host-only Secure/SameSite=Lax
  `eql_analytics_opt_out=1` cookie for opt-out and no account save. The standalone
  Google consent tag loads independently of advertising. Only known `GRANTED` or
  `NOT_APPLICABLE` Analytics consent permits GA; opt-out, unknown/denied/unconfigured
  consent and Global Privacy Control veto it. `wgEQLAnalytics` contains the issued
  measurement ID and consent publisher, exact origin, namespace and canonical
  public page location/title. Safe defaults and automatic-pageview suppression
  precede remote bootstrap; one explicit view follows the permission recheck.
  Withdrawal stops collection for the document. No wiki identifiers, query
  strings or fragments are sent; external referrers are reduced to their origin.
  Google Signals, user-provided data, personalization and enhanced measurement
  remain disabled. Host-only `eql`-prefixed GA cookies avoid generic Analytics
  cookie reuse: the browser identifier expires after 30 days without renewal,
  while Google's session cookie can renew with activity. Reports cover permitted,
  unblocked measured traffic, not every human visit. Property/consent setup,
  two-month retention without activity reset, private production settings and
  live privacy publication remain separate operations. See
  [analytics ownership, checks and release](ANALYTICS.md).

- [`SeoConfig.php`](../skins/EQLImmersive/includes/SeoConfig.php) enables native
  canonical links and a production-only article sitemap after private settings
  load. Root routing and `robots.php` preserve separate production/staging hosts.
  Production robots comments and [CLAUDE.md](../CLAUDE.md) ask agents to stop
  before collecting wiki information for a paywall. Both are public.
  [`ItemSeo.php`](../skins/EQLImmersive/includes/ItemSeo.php) fills a missing
  meta description from the item's own card and leaves the article HTML intact.
  The skin emits one native responsive viewport. See the
  [SEO ownership and release guide](EQL_SEO.md), including staging protections.
  `SiteIdentity.php` declares the homepage's preferred search name and alternate
  spellings; `EntitySeo.php` supplies concise branded HTML titles and factual
  descriptions for eligible item, NPC and zone entries. Visible headings,
  canonical URLs, authored descriptions and robots policies are preserved. See
  the [entity search targets](SEO_ENTITY_SEARCH.md) and their indexing limits.
  [`NavigationCrawl.php`](../skins/EQLImmersive/includes/NavigationCrawl.php)
  qualifies recognized local utility/action links in custom menus and the native
  toolbox while preserving ordinary content links and existing attributes.
  Reviewed reader-copy templates, equipment category links and map-label patches
  are database content, published separately by the fixed-target
  [`sync-item-reader-copy.php`](../ops/sync-item-reader-copy.php) helper with
  revision checks and private backups. See the
  [indexed/excluded comparison](SEO_COMPARISON_2026-11.md) for evidence and limits.
  `rest-sitemap.json` registers the supported `site/v1` module at the existing
  sitemap URLs, reusing the native index and `CanonicalSitemapFileHandler` with
  the native generator's redirect exclusion. Native namespace/noindex, URL/XML,
  ID-range and environment guards remain; filtered policy/origin-scoped cache
  entries cannot reuse the old aliases. The native-backed synthetic regression
  is `ops/test-canonical-sitemap.php`; separately installed
  `ops/check-canonical-sitemap.php` provides a read-only real-DB/memory-cache
  comparison without enabling staging's public sitemap. The
  [item-indexing follow-up](SEO_ITEM_INDEXING_2026-11.md) records observed gaps and
  limits; these changes do not establish Google inclusion or rankings.
  Standalone `AjaxHoverHelper`, `DynamicZoneList`, `DynamicQuestItemList` and
  `ClassSlotEquip` utility responses append `X-Robots-Tag: noindex`. Dynamic
  list/builder transclusions skip that response header so the enclosing article
  remains indexable. `ops/test-hover-response.py` exercises the HTTP boundaries.
  Item summaries can also expose an own-card effect, haste, AC and class while
  rejecting embedded foreign card facts; visible item records remain authoritative.

- `resources/collapsible.css`, loaded by the core skin styles, gives native
  article Expand/Collapse buttons gold text, a state chevron and keyboard focus
  styling. It preserves MediaWiki placement, labels, ARIA and collapse events
  across sections, tables and lists; custom toggles are outside its scope.

- `resources/homepage-mobile.css` keeps the Main Page announcement title centered
  in the Show/Hide button's header band at narrow and touch layouts, resetting
  desktop title positioning without changing entry markup or collapse state.

- `resources/homepage.css` gives the existing direct `Player_List` link under
  the Main Page logo a compact gold button treatment, hover feedback and keyboard
  focus. It preserves the Character Database label, native link and logo artwork;
  no database content or JavaScript changes are needed.

- [`HomepageCache.php`](../skins/EQLImmersive/includes/HomepageCache.php) bounds
  Main Page and main-namespace `News` parser output, conditional browser validation
  and CDN expiry to shared five-minute UTC windows, preserving private responses.
  These two pages bypass optional HTML file caching so it cannot serve older output.
  Saving News immediately purges Main Page through native MediaWiki cache handling;
  no revisions, cron job or client polling. Existing announcement collapse/read
  markers remain local and independent. See the
  [skin guide](../skins/EQLImmersive/README.md#main-page-and-news-freshness).

- `resources/copy-waypoints.js/css` (`skins.EQLImmersive.waypoints`) enhances
  rendered article coordinate pairs/triples with accessible inline copy buttons.
  Signed/decimal coordinates retain their displayed order and copy with `/way`.
  Gold hover/focus and temporary **Copied** feedback are client-only; code,
  editors, diffs and ordinary links remain untouched. Single numeric `Template:Loc`
  links copy on normal clicks while retaining map/modified-click navigation. The `wikipage.content`
  hook supports dynamic sections without duplicate buttons. See the
  [skin guide](../skins/EQLImmersive/README.md#copyable-waypoints).

- [`DeploymentAssets.php`](../skins/EQLImmersive/includes/DeploymentAssets.php):
  reads the archive-managed release marker at skin registration, selects a
  query-free versioned local loader path and updates HTML Last-Modified validation.
  `.htaccess`/the local router forward these paths to native ResourceLoader;
  [deployment asset caching](DEPLOYMENT_ASSETS.md) describes packaging and checks.

- The registered navigation hook uses **Talk** and **History** across wiki skins.
  EQL page-tool/sidebar links and overflow menus share those labels. In EQL
  Immersive, the subject tab stays first and Talk immediately precedes Read,
  with a thin leading divider on Read, followed by editing, history, and watch
  actions; other skins retain their native placement. The divider stays visible
  on phones and is omitted only when Read is absent. At 640px or less, the full
  page-action toolbar occupies a separate row and wraps as needed. All available
  page-action buttons remain visible; responsive styling does not hide them.
  The primary Talk ID stays `ca-talk`; its overflow copy uses `ca-more-talk` and
  shares the unread count. Navigation URLs are unchanged.

- Skin hooks provide Verify2Edit for named users with unconfirmed email when
  the page's edit denial requires email confirmation,
  Watch/Unwatch header links, and expansion of `__EQL_PAGE_TOOLS__` and
  `__EQL_ADMIN_TOOLS__`. Admin menus check sysop/bureaucrat/interface-admin
  membership plus actual action permissions.
- `resources/main.js`: movable/pinned main menu, user menu, clickable category
  cards, the custom TOC built from article headings, `toclimit-N` markup, removal
  of empty build-ability panels, and `File:Connections.png` map magnification.
  Native Vector TOC is disabled. Preserve menu storage migrations and layout slots.
- The site header remains locked while scrolling; measured height controls
  fragment and menu offsets. `SkinEQLImmersive.php` omits Vector's duplicate
  header and enabled class before rendering, preventing native scroll behavior
  from taking over the original header. Final navigation processing after extension hooks
  exposes one source-first Edit action while retaining editor switching and
  Verify2Edit. The server template and core `todo.css` reserve and paint the
  header todo control before JS; it is disabled until `todo.js` binds the same
  node, without loading list data or shifting the toolbar. `todo.js/css` supplies confirmed title/
  heading capture, source links, collapsible entries, sanitized rich-text notes,
  nested note checklists and optional progress. `todo-store.js` owns the global
  `userjs-eql-todo-v1` account option and separate wiki-scoped anonymous storage;
  autosaves wait two seconds after the last change, including changes made
  during an in-flight save. It never imports anonymous lists into an account
  or touches Common.js buckets. `todo-gear.js` binds the sword control on
  `eql.equipmentResults` after an explicit search. It saves a gear snapshot
  in that same list. Clean account lists refresh on open for Eye of Zomm
  changes. Personal tasks appear as text and never become article links.
  See the [skin guide](../skins/EQLImmersive/README.md#header-and-personal-todo-list)
  for limits, draft recovery and concurrent-write limitations. Watchlist remains
  in the user menu; only its direct header shortcut is replaced.
  The heading plus and section-edit pencil appear on hover or keyboard focus;
  devices without hover keep both controls visible for touch access.
- The [Wiki tutorial](../skins/EQLImmersive/README.md#wiki-tutorial) starts in
  `resources/tutorial-launcher.js` in the base module. Its user-menu entry and
  first-visit check load `skins.EQLImmersive.tutorial` on demand. The ordered
  sections, local destinations and selectors live in `resources/tutorial/guide.js`.
  `view.js/css` handle navigation, focus and highlights. `examples.js` restores
  temporary previews when a lesson ends. The hooks in `todo.js`, ItemLevelSlider
  and ClassSlotEquip keep previews separate from the user's data.
- `main.css`, `header-actions.css`, `sidebar-redlinks.css`, `responsive-mobile.css`,
  and related modules: game-themed shell, article/table layouts, mobile handling,
  fixed footer, and menus. Database Common.css adds further overrides.
- [`talk-unread.js/css`](../skins/EQLImmersive/resources/talk-unread.js), loaded
  as `skins.EQLImmersive.talkUnread`: green Talk counter for unseen revision
  changes, capped at `99+`, with a subtle swirl that respects reduced motion.
  `Hooks.php` supplies the associated Talk title and displayed revision metadata;
  bounded read-only API queries resolve Talk redirects and check readability.
  A visible current Talk view records only its displayed revision. Old revisions,
  diffs, editors, and background tabs do not clear unseen changes. Browser-local
  `eql-talk-seen-v1` markers are separated by wiki, account/anonymous identity, and
  canonical Talk title; they neither sync across devices nor use Common.js state.
  Missing/unreadable pages and API failures hide the counter. See the
  [skin guide](../skins/EQLImmersive/README.md#unseen-talk-changes) for the contract
  and [MediaWiki Revisions](https://www.mediawiki.org/wiki/API:Revisions) /
  [Info](https://www.mediawiki.org/wiki/API:Info) for API mechanics.
- `announcements.js`: collapse state and recognition of new announcement entries.
  `perf-widget.js`: registered-user diagnostics and page statistics.
- [`SearchMySQL.php`](../skins/EQLImmersive/includes/SearchMySQL.php): registered
  through `SearchMappings`; title completion uses a case-insensitive whole-title
  prefix, including later words, escaped LIKE input, and first-four-character
  ASCII index bounds. Submitted plain title queries of at least three characters
  use matching prefix candidates consistently across result pages (`Raku` finds
  `Rakusha Cloak`). Advanced/short/unmatched queries retain native title search;
  body/full-text search still uses the parent MediaWiki backend.
  `header-search.js` uses native Vector/MediaWiki suggestions and measures the
  space left by header navigation/account controls. The inline field shrinks to
  76px; below 180px it hides the submit button and reduces icon padding, with
  Enter still available. If the field cannot fit, a centered 38px icon opens the
  overlay. ResizeObserver responds to badge, account, tool, and font width changes;
  resizing preserves the input value and caret. At 640px or less, search, era,
  and account controls use the upper row above the wrapping page-action toolbar.
  At 980px or less, account overflow links use the existing user menu only after
  it initializes. Actual throttle constants are three characters and one second
  idle, despite stale comments. Check `guard a`,
  `Cat F`, mixed-case later words, namespace searches, and Enter/keyboard selection.
- `selection-search.js/css` offers a native `Special:Search` link for a short
  selection of article text. It excludes editable/control/hover regions, sends no
  request until followed, and uses the same wiki search as the header.

Preserve the rendered markers in the following table. Changing a template's
class can silently stop its skin module from loading:

| Rendered marker | Skin behavior |
| --- | --- |
| `class-guides-dropdown` | Loads database ClassGuideDropdown.js |
| `eql-mobpage`, `eql-factionpage` | NPC/faction layouts; NPC Known/Unique/Common loot uses stable grid cells so embedded item hovers cannot rebalance columns |
| `eql-spellpage`, `eql-spell-lazy`, `eql-spellpage-items` | Spell layouts and tools |
| `itemeff`, `merchant-page-items-sold`, `spell-hbdiv` | Effect/merchant/spell hover tools |
| `eql-lucy-images-grid` | Icon-reference layout |
| `id="eql-icon-catalog"` | Paginated Icon List |

`wikipage.content` is the normal integration point for dynamically inserted
parsed fragments. Preserve refresh hooks so hovers/sliders/state attach after
lazy loading, not only on the initial document.

## Optional talk contribution policy

[`extensions/EQLTalkContributions/`](../extensions/EQLTalkContributions/) is a new
optional extension, absent from the audited live inventory. The sanitized
settings example includes its activation block; ignored environment settings
must be updated separately before it runs.

`extension.json` registers `includes/Hooks.php` for `getUserPermissionsErrors`
and `AuthChangeFormFields`. With the documented configuration, anonymous visitors
and named users without confirmed email may edit/create talk pages, while every
subject namespace requires a named account with confirmed email. Magelo talk
namespaces 501/503 use the same policy. Existing namespace/page protection,
blocks, sessions, CAPTCHA, and rate limits remain enforced by MediaWiki. Automatic
temporary accounts are disabled in the activation block so anonymous revisions
retain IP attribution. The signup form still requires email, and the skin leaves
usable talk edit links available to unconfirmed named users.

See the [extension guide](../extensions/EQLTalkContributions/README.md) for exact
settings, verification, and rollback ordering. Restoring the prior restrictions
before unloading the hook is required to avoid opening subject-page editing.
Staging's independent login gate remains active and limits anonymous browser
testing. Standard permissions are described in the [MediaWiki user rights manual](https://www.mediawiki.org/wiki/Manual:User_rights).

## Metadata, era filtering, and verification

[`extensions/EQLClientData/`](../extensions/EQLClientData/) is enabled (extension
version 1.1.2 at the prior live audit; 1.2.0 source adds optional observations). Start with `extension.json`, `includes/Hooks.php`,
`includes/ApiMetadata.php`, and `includes/ConfigRepository.php`.

- [Authenticated dataset downloads](CLIENT_API.md#daily-dataset) use
  `SpecialDataset`, `DatasetAccess` and `DatasetStore` in EQLClientData.
  The API documentation module reads public status and directs key creation
  to the private `Special:ApiKeys` form. The separate host publisher can
  serve the same validated bytes alongside the existing GitHub branch.
- [Wiki licensing](CLIENT_API.md#content-licensing-and-service-access) uses
  [EQLWiki:Copyrights](../ops/copyrights.wiki), contributor notices and private
  MediaWiki rights settings. The new default took effect when the notice was
  published on December 24, 2026. Earlier contributions keep their original terms.
- [API keys and signed lookups](CLIENT_API.md#app-keys-and-signed-lookups) use
  `Special:ApiKeys`, `AppKeyHook`, `AppKeyRegistry`, `AppKeyUsage` and `AppDevice`.
  `SignedApp` binds a declared app, username, observed IP and optional login
  link to each signed public read. `SignedAppReport` separates declarations
  from linked and signed-in accounts for administrators. V2 requires a private
  registry upgrade. Neither app keys nor signatures grant account rights.
- [App restrictions and licensing](CLIENT_API.md#content-licensing-and-service-access)
  use `AppAccessPolicy` and the Action and REST permission hooks in `AppKeyHook`.
  The private app list is independent of login and cutoff. Publish the rights
  settings and wiki notices separately. Earlier license grants remain in force.
- [Page crawler restrictions](CLIENT_API.md#page-crawling) use `CrawlerAccessHook`
  and the same product matching with a separate, empty-by-default list. The hook
  covers index.php, including raw and export requests, without changing the
  discovery policy or the API error format.
- The read-only `action=eqlmetadata` API requires **POST**. Pipe-delimited titles
  are capped by `EQLClientDataApiMaxTitles` (configured 500). Skin requests batch
  450 titles; retain the response/normalization contract.
- Optional `action=eozobservations` stores named-session/CSRF-protected, attributed
  kill/loot data with actor/event idempotency and rolling request limits. Default
  lifetime entry and receipt quotas are disabled. It is disabled by
  default and requires three separately installed own tables. It does not edit
  articles or publish drop rates. Standard MediaWiki `action=edit` handles page
  creation/updates. [API, schema and activation contract](CLIENT_API.md); the
  reviewed public `API_Documentation` database page has its own guarded publisher.
- Version 1.5 provides `Special:DropDatabase` and read-only `action=eqldrops` with
  combined server/tier aggregates from the first eligible report, invalid
  area-message filtering and expandable
  submissions. History exposes observed/received UTC times, quantity and optional
  consented character names, never private wiki account/event identifiers. Old
  observations remain unnamed. Percentages mean share of reported loot, not
  per-kill chance. Browser subject inputs use case-insensitive contains search
  through `searchSummary()`. The HTTP API's `getSummary()` filters require
  whole names and ignore item capitalization. A collapsed integration guide documents the existing authenticated
  `eozobservations` upload with a synthetic example and current-wiki endpoint,
  without another importer or write API. On EQLImmersive main-namespace NPC pages,
  `Hooks::onBeforePageDisplay` loads the registered `ext.eqlDropDatabase` module.
  It appends unmatched items from their first eligible report. `eqldrops&pool=npc`
  gives each exact NPC one loot list across recorded zones, difficulties and
  instances. The pooled item count must reach ten before the grey percentage
  appears. Its denominator includes every eligible report for that NPC.
  Authored loot rates take precedence at every sample size, and multi-percent
  legacy blocks remain literal. Scoped database/API percentages are available
  from one report and use the original report scope. Authored plain names or
  ordinary wikilinks override generated rows while preserving labels, rarity
  and hover source. For scrolls, the overlay matches the full `Spell: ` item
  name even when `itemTitle` is absent. The spell effect keeps a separate
  identity. Each list ends with a closed native disclosure aligned with
  item names. Incoming loot and treasure sets go before it so keyboard
  focus and the reader's open state survive a refresh.
  Its packaged `spell-loot-levels.json` supplies the class learning range without
  article requests. Eye of Zomm ships the same reference and receives scoped
  `npc.spellLoot` from the exporter independently of global item counts.
  [NpcLootSets](../extensions/EQLClientData/includes/NpcLootSets.php)
  adds optional `lootSet` titles to NPC pool rows using public set pages and
  `EqlNpcLootWikitext::displaySetItems`. The overlay hides ranked variants,
  Motes and Potential upgrades. It replaces generated rows for multiple
  distinct pieces of one armor set, weapon set or Classic treasure tier with
  one link. See [observed loot display](NPC_RECORDED_LOOT.md#observed-loot-display)
  for membership rules.
  `DropIdentity` keeps Sebilis difficulty separate from instance and resolves
  direct item redirects. Original Mana Robe and Manna Robe spellings take
  precedence over conflicting catalog titles. `DropReplay` excludes only
  corroborated repeat deliveries from the projection. The append-only raw
  event and receipt stores retain all accepted IDs. See the
  [review and correction procedure](CUMULATIVE_DROPS.md#reviewing-repeated-uploads-and-name-changes).
  Both readers and the offline export group numeric ranks and case variants
  by base item before paging. Reports and quantities add up, contributors
  count once and history includes all spellings. `DropItemPages` checks
  current main-space titles in batches for both the NPC pool and the database
  browser. Automatic links use blue-gray text without an underline. Missing
  pages use a red tint and a dotted underline, with sign-in before creation when needed.
  Stored evidence and report denominators stay intact. Normal
  source deployment activates the module, without another setting, schema or
  template publication. See
  [the metric and history contract](CLIENT_API.md#browsing-observed-loot-15-read-schema-2).
  Optional cumulative totals
  use `CumulativeDropStore`/`CumulativeDropReader` and five separately installed
  derived tables, with same-transaction ingestion and resumable reconciled legacy
  backfill. Reads use indexed totals and bounded submission pages; readiness
  keeps the recent received-report fallback until completion. Schema-2 snapshots
  require persistent shared WAN cache for history. No lifetime entry cutoff
  applies once cumulative readiness is active. Single-report entries already
  exist in these tables; lowering the publication minimum needs no schema or
  backfill. Recent-window caches include the minimum, while existing cumulative
  history snapshots retain their cache namespace. Source deployment does not install
  schema, private maintenance or database documentation; see the separate
  [activation and rollback guide](CUMULATIVE_DROPS.md).
- Metadata comes from database `VerifiedPages`, `Template:PageEra`, and
  `SpellLevelSliderOverrides`. Revision-aware WANObjectCache entries and
  save/move/delete invalidation keep data fresh. Era results also depend on page
  ID and `page_touched`.
- Era, verification, and spell overrides are all enabled in the sanitized
  configuration. Server JS configuration injection is specific to EQLImmersive.
  Verification's configured skin module is loaded by this extension's hook.
- `skins/EQLImmersive/resources/era-filter.js` supports Off, On, Outline, and Hide, defaults On,
  deduplicates requests, and uses revision-scoped browser caching plus the
  configured 300-second TTL. Category queries remain a fallback. Equipment
  By Class switches directly between Off and the last active style. Other
  pages still cycle through all four styles. The current tab keeps the
  selected mode even when browser storage cannot accept writes.
- Era overlays must exclude editor controls, toolbar/history/watch links,
  edit-section links, footer, VisualEditor/OOUI overlays, and nonarticle URLs.
  [`ops/test-era-controls.cjs`](../ops/test-era-controls.cjs) protects these rules.
- EQLClientData loads `skins/EQLImmersive/resources/verified-pages.js` only for
  unverified pages from Maergoth's April 2026 P99 import.
  [ConfigRepository](../extensions/EQLClientData/includes/ConfigRepository.php)
  checks the oldest revision for a public `P99Wiki>` or `imported>` author prefix
  and a local revision ID through [123941](https://eqlwiki.com/index.php?oldid=123941)
  inclusive. The second prefix covers pages without import log entries. The ID
  boundary excludes later imports even when they preserve old source timestamps.
  The origin decision is cached by page ID and `page_touched`.
  Local pages and pages with unavailable attribution skip the banner.
  `wgEQLPageVerified` still reflects `VerifiedPages` membership for articles.
  Typing `Verified` still updates that list through normal edit permissions.

When renaming the spell override page, keep both
`EQLClientDataSpellOverridesTitle` and `SpellLevelOverridesPage` aligned.

## Equipment, dynamic lists, and tooltips

AjaxHoverHelper resolves titles through the namespaced MediaWiki 1.45 Title API.
Run `php ops/test-ajax-hover.php` for the synthetic endpoint execution regression;
verify real item/spell/mob hover responses on staging after changes.

These extensions use legacy PHP registration (`require_once`) rather than
`wfLoadExtension()`. Their `*_body.php` implementations parse real wiki
content; historical template fields and rendered structures are contracts.

| Enabled component | Entry point / behavior | Development quirks |
| --- | --- | --- |
| [`ClassSlotEquip`](../extensions/ClassSlotEquip/) | `Special:ClassSlotEquip/Class/Slot`; builder on `Equipment By Class`; AJAX `eqlBuilder=1` or legacy `eqlTrio=1` with class/slot/stat/weapon parameters | Category intersections and Itempage fields supply stats, sources, and effects. Selected classes/virtual weapon slots form unions. Current category joins use `cl_target_id`/`linktarget`, not obsolete `cl_to`. `classslotequip-builder.js` reuses ItemLevelSlider output instead of implementing independent formulas. Guest state uses `eql-equipment-builder-v2`. Named accounts have wiki and account scoped filter keys. The optional sortable Upgrade column uses [uploaded equipment](PLAYER_LIST.md#equipment-by-class-comparison) and the Eye of Zomm scorer on the client. |
| [`AjaxHoverHelper`](../extensions/AjaxHoverHelper/) | `Special:AjaxHoverHelper/Page?type=item\|spell\|mob` returns bare tooltip HTML | Extracts balanced Itembox/Itempage, Spellpagesmart/Spellpage, or Namedmobpage/mobStatsBox output. The skin's item hover module consumes it; effect/merchant hovers use Action API parsing of SpellHoverLink/Module:SpellHover instead. Its bundled `eqlwiki.js` is not registered by the extension; avoid duplicate binding/container code. |
| [`DynamicZoneList`](../extensions/DynamicZoneList/) | `{{Special:DynamicZoneList/Zone Name}}` creates zone tables; native NPC loot and item Drops From sections also resolve reciprocal sources | Legacy zone names remain supported; a new canonical public main-namespace page with its own active Category:Zones declaration and matching membership is also admitted, without inventing map IDs or raid filtering. Independent public lookups verify actual `Itempage.dropsfrom` and `Namedmobpage.known_loot/common_loot` fields, preserve native zone lists and instance scopes, analyze affected-field exact/broad/unsupported coverage, resolve finite public collections and canonical zone/NPC duplicates and purge affected caches after saves/link updates/moves/deletes. Generated NPC rows show item names only; items with more than five distinct authored monster sources default to Common Loot unless manually classified on the NPC. See [reciprocal drop links](NPC_RECORDED_LOOT.md) for bounds and parser limits. |
| [`DynamicQuestItemList`](../extensions/DynamicQuestItemList/) | `{{Special:DynamicQuestItemList}}`, optional category subpage; `dqil_action=chunk` API-like endpoint | Renders a filter/table shell then sequentially fetches 500 rows per chunk. Completed HTML caches 12 hours in localStorage (sessionStorage fallback). `dqil:v8` key includes category/count/limit, **not item revisions**: unchanged membership can leave edited rows stale. Emits `wikipage.content`; preserves Notes/Lore without adding unwanted categories to the listing page. |

ClassSlotEquip sorts **Damage/Delay** by the unrounded damage divided by delay.
PHP sets `data-sort-type="number"` on the header and `data-sort-value` on each
valid damage cell. The builder updates both the attribute and jQuery's cached
`sortValue` when the slider changes damage. The displayed ratio can stay rounded.

The hover stack uses `span.ih a`, a shared `#itemHoverContainer`, `itemeff`,
merchant and spell markers. EQLImmersive's `item-hover.js` handles mouse entry
and keyboard focus on item links, including observed drops inserted after load.
The link title selects the local AjaxHoverHelper card. Successful previews stay
in a bounded page-local cache. The skin fires `eql.itemPreview` on the displayed
copy before measuring it. ItemLevelSlider formats its item stats at base rank
without adding controls or changing the cache. Group links and unresolved drops
skip this lookup.
`spell-effect-hover.js` parses SpellHoverLink lazily;
`merchant-spell-hover.js` hydrates merchant spells together. Keep tooltip markup
and API output aligned when changing a template or a parser.

The [character builder](CHARACTER_EDITOR.md) starts in the skin's
`character-launcher.js` on the owner's current root User page, an explicit
ItemLevelSlider Equip action or a checked equipment task. The on-demand
`skins.EQLImmersive.characterEditor` module uses the current revision,
bounded equipment lookups and the shared scaling engine. It previews a public
edit and preserves unrelated page text. Eye of Zomm links carry draft selections.
The Player List snapshot and detail readers both recognize tier 11.

Interactive player snapshots use the reviewed `Template:Character_sheet` and
`Template:Character_sheet_item` database sources under `ops/`, plus the existing
skin's `skins.EQLImmersive.characterSheet` module. A ParserAfterParse hook adds
the module only for rendered schema-1 markup, including unsaved API previews.
The main template calls the skin's `CharacterScreenshot` parser tag for a left
public File image or **Add an image** upload placeholder. Its account/page-scoped
default and optional local filename override retain native media dependencies;
no upload, user-page write or statistic inference occurs during rendering. The
helper/CSS deploy precedes the guarded database main-template publication.
Registered server hooks also reserve Character-image mutations to the owning
wiki account or the existing `editalluserpages` maintenance right, independently
of User-page protection. They cover upload/replacement/stash publication,
File-description edits, reverts and move endpoints; ordinary artwork retains
its permissions. A shared override or redirect cannot claim ownership. See
[the ownership contract](CHARACTER_SHEETS.md#image-ownership-and-upload-completion).
The skin also registers `<eqlplayers />` for the `Player_List` directory and
its conditional `skins.EQLImmersive.playerList` module. EQLClientData's read-only
`eqlplayers` API indexes current public User-page snapshots with class/server/
max-level filters and numeric sorting in the browser. Any clears the class filter;
selected classes require the complete selected combination. Valid three-class
row combinations open the canonical build guide in a new tab. `eqlcharactereffects`
fills missing effect metadata in existing character sheets; socketed Exaltations
show only their name and effect. See [Player List](PLAYER_LIST.md) for public
visibility, continuation, cache, producer and separate page-publication contracts.
Each directory entry can also expand its public stats/equipment in place. The
read-only `eqlplayers` detail mode returns one bounded typed snapshot after
anonymous visibility, exact identity and snapshot checks. Details load on demand
and reuse the fixed Character-sheet presentation without inserting arbitrary
User-page HTML. Sorting/filtering still use the complete summary directory before
50-character display pagination; expansion does not change ranks or expose
private bags/inventory. Profile disclosures remain independent of inline details.
  The inline screenshot area appears below equipment, with the existing public
  image or an Add an image link using the native helper's validated upload target
  and User-page return. This does not introduce an upload service or edit pages.
The browser's provisional Gear Score weights reported total stats under one
validated revision of the protected JSON page `MediaWiki:PlayerListGearScore.json`.
Its initial reviewed source is `ops/player-gear-score.json` (resists ×2). A bounded
public read precedes each complete directory load; Refresh list picks up edits
without deployment or polling. The formula and row breakdown use that same policy.
Invalid/unavailable settings disable only Gear Score; zero weights exclude their
groups. It keeps incomplete readings unranked, never adds legacy AC/ATK aggregates
to their component pairs, and never rewrites snapshot values. The initial JSON
page requires separate guarded publication; later deployments preserve tuning.
Any spans both desktop class rows; narrow layouts retain
an even class grid below its full-width control.
Each character expands independently; supplied tier-specific gear/augment stats
and links remain distinct from the base-item AjaxHoverHelper. No historical
Magelo extension is enabled. Optional totals include ten observed Additional
Modifiers; accuracy bonus is distinct from ATK Accuracy. The template only
displays the supplied equipped-stat reading and never adds item/catalog stats.
Optional imported achievements use the same schema-1 sheet through the generated
`achievements` parameter. The main template advertises
`EQL_CHARACTER_ACHIEVEMENTS_V1`; the skin adds independent collapsed achievement
and category disclosures below the gear/stat layout, preserving exported parent
and objective completion plus counters. Missing data leaves old sheets unchanged;
static content remains readable without JavaScript. No new extension or database
table is required. See `ops/test-character-achievements.cjs` and the Character
sheet guide for payload bounds and capability checks.
The skin reads the fixed completed-achievement summary for gold counts on both
collapsed headers. Public snapshot extraction exposes optional `achievementCount`
(null for legacy/invalid/conflicted data); Player List adds that one sorting
option after completing all keyset batches. No template write, private inventory
read, objective-based completion inference or server pagination change occurs.
See [the contract, separate guarded publication and
checks](CHARACTER_SHEETS.md); Git deployment does not publish the templates.

### Equipment comparison

`ext.classSlotEquip.builder` reads the named user's public character choices once.
When comparing, `Special:ClassSlotEquip?eqlBuilder=1&compare=1` projects literal +0
equipment from the same article reads used for the table. Standalone era
templates, explicit Era parameters and direct categories identify gated items.
The builder also reads the item pages' categories in batches, including template
categories. Each row carries its own era keys even for guest searches. The
Immersive control hides out-of-era equipment for On, Outline and Hide. Off
restores the full list. The comparison reranks on the same switch. A numeric
row ID joins the public candidate facts to the existing item rows.
The builder checks current public revision IDs on every request. A private
[disposable SQLite index](../extensions/ClassSlotEquip/EquipmentIndex.php)
in the existing MediaWiki cache directory holds one derived record per page.
Only misses and changes require reading item content. Current categories
and spell classifications stay separate. The builder sends links and
numeric cells. One list slider scales those cells, and the skin requests the
real item card on hover or focus at the selected rank. No character choices,
comparison results or rendered HTML enter the shared index.

The browser loads `ext.classSlotEquip.scores` on demand for signed-in comparisons.
It initializes the Upgrade column in descending numeric order before the
content hook runs. Era changes preserve the current column and direction.
Only Primary and Secondary use combined weapon rating. Only Ranger builds
score damage divided by delay in Range. All other slots ignore weapon damage.
The shared model lives in Eye of Zomm. Each stat takes 75%, 15% and 10%
of its three highest class weights in descending order. Missing weights count
as zero. Only flat mana averages the top two weights.
The signed-in community can edit the [Stat weights table](https://eqlwiki.com/Stat_weights)
to tune individual class values or multiply a stat across all classes.
EQLClientData validates edits to that title and exposes the public effective
weights and revision through `action=eqlstatweights`. Use
[the initial source](../ops/stat-weights.wiki) only to create a missing page. The [development guide](EQL_DEVELOPMENT.md#equipment-scoring)
covers refreshing and checking the bundled source. Keep the ratio sorter, saved
class preferences and list tier slider independent of the base comparison.

## Item and spell levels

[`Template:Itempage`](../ops/itempage.wiki) delegates article and tooltip stat
blocks to [`Template:Itembox`](../ops/itembox.wiki). The reviewed sources build
on public revisions 201366 and 209482 respectively. Both Itempage branches
and AjaxHoverHelper forward the optional `Neg` parameter. Itembox marks each
`.itemdata` independently with `data-ils-neg="1"` for `Neg=yes` and `"0"`
otherwise. The [publication guide](../PROJECT.md#item-mote-penalties) covers
both templates and the Item Page Blueprint in `Help:Contents`.

Itembox retains the Rogue-usable piercing Backstab default. Missing
weapon damage bonuses are generated at character level 55 using the Dual Wield
calculator's working formula and floor display rounding: 0.8 for one-handed
melee weapons, 1.1 for two-handed weapons, the greater of damage and character
level, and delay capped at 50. Generation requires PRIMARY, a supported melee skill,
positive standalone DMG/DAMAGE, and positive Atk Delay. An existing DMG Bonus,
Dmg Bon, Damage Bonus, or Damage Bon field wins regardless of case or value
(including zero). Generated values carry `.eql-generated-damage-bonus`, use
listed base stats, and remain independent of the item-rank slider.
They are rendered defaults, never written into item articles. Publishing requires
the guarded [`sync-itembox.php`](../ops/sync-itembox.php); application deployment
alone does not update the template. See the [development guide](EQL_DEVELOPMENT.md)
for read-only parser checks and [operations guide](../PROJECT.md) for publication.

[`ItemLevelSlider`](../extensions/ItemLevelSlider/) loads `ext.itemLevelSlider`
broadly through legacy PHP registration and attaches to compatible item markup.
The shared pure engine is `item-scaling-core.js`, with all coefficients in
`item-scaling-rules.json`. `itemlevelslider.js` owns only template parsing and
presentation. The wiki injects the tracked JSON into page config. Eye of Zomm
vendors the exact engine and rules from a reviewed wiki commit during release
preparation; an installed app version keeps those packaged formulas and never
polls for rules or updates them while running. Math changes require a new app
version after source synchronization. See the
[shared engine guide](../extensions/ItemLevelSlider/README.md). Do not infer
formulas from a displayed slider position. Backstab scaling and weapon accuracy were introduced in the
official [September 22, 2026 patch notes](https://www.everquestlegends.com/patch-notes/eql-update-notes-9-22-2026).
The exact rates and fractional-progress curves below are working models inferred
from item screenshots, not published game formulas. Important contracts:

- `.itemtopbg` followed by `.itembg .itemdata` and `.itembotbg`; original stats
  are retained in `data-ils-*`. Dynamic content can call
  `window.eqlItemLevelSliderRefresh(root)`.
- When one AC field shares the DMG line and the card has one Backstab field,
  the slider places AC immediately after Backstab. Otherwise AC stays in place.
  The bonus follows the remaining damage fields and Ratio ends the line.
  The slider moves the generated bonus span or wraps a
  plain-text bonus in `.ils-damage-bonus`, preserving the label, value and
  level annotation. Rank changes leave the bonus unchanged.
- Levels cap at 11. Only levels 1–9 bank fractions using `2^fullLevel`, with a compressed visual slider
  curve. Standalone weapon damage scales; elemental/bane damage and weapon delay
  do not. Positive `BACKSTAB`, `BACKSTAB DMG`, and `BACKSTAB DAMAGE` values use
  `B + floor(B * effectiveRank / 20)`, where `B` is that field's original value
  and `effectiveRank = fullLevel + fraction / 2^fullLevel`. Explicit Backstab
  values remain independent of ordinary weapon DMG; zero/negative values stay
  unchanged. Fractional Backstab interpolation remains provisional.
- Positive primary stats above 10 use
  `floor(B + B * log2(2^rank + fraction) / 10)`. Smaller positive bases gain
  the whole rank. Standalone DMG follows the logarithmic curve at all positive
  bases. Large penalties reduce by the floored increment.
  The [engine guide](../extensions/ItemLevelSlider/README.md) records the
  screenshot evidence and the unresolved Vambraces AC observation; do not add
  an item-specific exception or infer a new base value from it.
- Rules revision 3 retains the weight curve and display ceiling, but calculates
  whole-rank decimal boundaries with checked integer remainders. This prevents
  floating-point residue from adding a tenth (base 2.5 at rank 8 is 0.7).
  Nonzero fractional ranks keep the existing logarithmic calculation.
- Generated SV Void requires two distinct positive primary or regeneration
  fields. Intrinsic Void gains one per full rank on a positive base only
  and always suppresses the generated field, including zero or unknown.
  The shared aliases cover compact/spaced/dotted/underscored SV labels and bare
  Void/Corruption. App recovery must retain contextual uncertainty and verify
  manually supplied bases against the same forward engine.
- Rules revision 5 adds `amplifyNegatives` to both shared scaling calls.
  With `Neg=yes`, negative primary stats and ordinary saves
  follow the positive curve in magnitude. At rank 5, −25 becomes −37.
  With `Neg=no` or a blank or missing field, it becomes −13. Negative regen
  and haste stay fixed. Generated Void, other stat families and saved slider
  preferences are independent of this flag.
- Melee and ranged weapon cards with positive standalone DMG gain an Accuracy
  row inside `.itemdata`, near DMG/Ratio. AMMO-only cards are excluded. The gain
  is `2.5 * log2(2^fullLevel + fraction)` percentage points, displayed with a `+`
  and truncated down to one decimal with trailing `.0` removed. This reproduces
  the screenshot values `+10.2%` at `4 + 1/16`, `+11.4%` at `4 + 8/16`,
  `+12.9%` at `5 + 4/32`, and `+20%` at `8 + 1/256`; the fractional curve is
  inferred. The generated row is hidden at rank zero.
  Existing percentage Accuracy adds the gain to its original value; an existing
  nonpercentage Accuracy field is preserved and suppresses a generated duplicate.
- Every positive listed `Range:` value gains +10 per whole level,
  covering bows, throwing weapons (including those with melee skills), and ammo;
  fractional progress does not add range. Items without `Range:` gain no field.
  Negative penalties, weight, regen/haste, and generated SV Void have distinct
  rules. Preserve base values to avoid scaling twice.
- +11 adds an independent Amplified checkbox to the item and equipment list.
  Weapon cards request `action=eqlamplificationdonors` on demand. The
  extension's AmplificationCatalog reads public weapon fields from the local
  Eye of Zomm snapshot. Both clients rank by +11 damage gain across selected
  classes that can use both weapons. The amplified weapon keeps only the
  shared classes and shared equipment slots. The donor catalog includes
  additional slots such as Ammo or Back on multi-use weapons. Automatic and manual comparisons
  require a compatible class and an explicit slot in common. Both restrictions
  appear on the card during the preview. The donor stays on that card. The wiki
  remembers up to three classes across cards. A single published character
  supplies the default through the private [myclasses lookup](PLAYER_LIST.md#class-combinations-for-weapon-comparisons).
  Explicit choices use the named account option `userjs-eql-amp-classes-v1`
  or the anonymous local key `ils-classes-v1:<wiki>:anon`. The mainspace prefix lookup remains
  available when a card or catalog cannot be resolved.
  Equipment lists and hovers keep the own-item preview.
  See the [scaling guide](../extensions/ItemLevelSlider/README.md)
  for the supported bonuses and limits.
- Defaults persist in `ils-default-level-v2` with legacy `ils-default-level`
  migration. Legacy PHP unconditionally assigns its configuration before hook
  registration, so disabling it before `require_once` is not equivalent to the
  guarded SpellLevelSlider configuration.

[`SpellLevelSlider`](../extensions/SpellLevelSlider/) has independent spell rules,
not the item formulas. It loads for spell-card/lazy/item-spell markup, expects
`.eql-spellpage-slot-table` and `.eql-spellpage-detail-table`, and supports whole
levels 0–10. Class spell-list table mode is intentionally separate.

`SpellLevelSliderOverrides` contains a `<pre id="spell-level-slider-overrides">`
mapping of page title to category. Categories include summoned pets; explicit
effectiveness caps in Overview/effect cells increase +1 per rank independently
of category (including charm, mez, calm/pacify, and stun). Recognized shorthand
includes `up to LX` and the cap in Mesmerize/Frenzy Radius/Reaction Radius pairs.
Overview highlights apply only to changed cap numbers, preserving surrounding
description styling and restoring original markup at rank zero.
Pet levels and cast/mana/duration values retain their separate rules. Recast
time and resist adjustment await confirmed rates (issue #22).
The client first uses the EQLClientData-injected map, then a raw-page fallback
cached 30 seconds. State key: `sls-default-level-v1`. Integrations can call
`eqlSpellLevelSliderRefresh(root)` or `eqlSpellLevelSliderSetLevel(level, root, persist)`.
See the [extension guide](../extensions/SpellLevelSlider/README.md) for formulas.

## Editor tools, Icon Finder, and Icon List

[`extensions/EQL-Editor-Tools-Icon-Finder/`](../extensions/EQL-Editor-Tools-Icon-Finder/)
contains reviewed database-script sources, not a `wfLoadExtension` registration.
The Common.js loader imports `MediaWiki:BlueprintLoader.js` during source
edit/submit. BlueprintLoader discovers sections/`<pre>` blocks in `Help:Contents`,
offers a selector for a new truly empty source page, and inserts the chosen
blueprint in the source textarea. Existing source pages can use Icon Finder
without the blueprint selector; VisualEditor is a separate integration.

The versioned [shared zone blueprint](ZONE_PAGE_BLUEPRINTS.md) is reviewed in
[`ops/zone-page-blueprint.wiki`](../ops/zone-page-blueprint.wiki). It preserves
the opening `zoneTopTable` and Map, with an independently confirmed optional
Raid Instance overview and Raid Map. The guarded
[`sync-zone-page-blueprint.php`](../ops/sync-zone-page-blueprint.php) changes only
that Help:Contents subsection, defaults to read-only review, and requires a
fresh private full-page backup plus revision guards for explicit publication.
It leaves the City and all other blueprints unchanged. The live BlueprintLoader
needs no script change because it already extracts the section's first pre block.

BlueprintLoader in the source editor and the Icon Finder button at the top of
Icon List both load database `MediaWiki:IconFinder.js` when opened. The finder
loads its matching index when a reader pastes or drops an image.
Current behavior is algorithm 6, a 64-bit dHash plus 16×16 RGB grid,
100 ranked candidates, 12 rendered per batch, 80px source/result images,
image-click ID copying, and a corner disclosure for other copy formats.
It never edits the article. Clipboard API failures fall back to a copy prompt.

The preferred path reads `/static/eql-icon-index/meta.json` and an immutable
`index-<generation>.json`, then stores fingerprints in IndexedDB
(`eql-icon-finder`, store `indexes`). Static-index errors retain the browser-build
fallback, whose catalog combines Icon List media and all Item_/Spellicon_ uploads.
The generation/upload signature matters, not just the Icon List page revision.

The browser fallback can retain separate filename records for repeated artwork;
the grouped aliases described below belong to the preferred static server index.

The owner-installed generator is
[`ops/host-bin/eql-icon-static-builder.php`](../ops/host-bin/eql-icon-static-builder.php)
with [`eql-icon-catalog.php`](../ops/host-bin/eql-icon-catalog.php). Separate outputs:

- `index-<generation>.json`: one record per exact artwork group, with every
  original filename/ID retained as an alias. Deduplication compares dimensions
  and visible RGBA pixels, ignoring hidden RGB only where alpha is zero.
  Similar perceptual hashes are **not** enough to merge records.
- `catalog-<generation>.json`: lightweight metadata for **every filename**,
  including aliases. The skin's `icon-list.js` renders at most 100 lazy-loaded
  images, pages through the catalog, supports exact IDs and item/spell libraries,
  and falls back to paginated `allimages`. It does not read the fingerprint index.

[`ops/icon-list.wiki`](../ops/icon-list.wiki) is the reviewed database page source.
`sync-icon-finder.php` and `sync-icon-list.php` require expected revisions and
private recovery copies. The two-minute host cache job detects upload/replacement/
deletion changes even when Icon List is unchanged. See [PROJECT.md](../PROJECT.md)
for the audit/import/cache workflow and tests.

Never renumber or overwrite existing icons to match a new pack without an
explicit reviewed data change. Preserve `Item_<ID>.png`, existing references,
spell letter IDs, and alias-specific copy parameters. The supplied game library
and audit/import manifests stay outside Git. Screenshots with a mismatched
background or surrounding UI can affect matching; use a cropped square icon
with minimal surrounding UI rather than assuming all backgrounds are removed.

## Database-managed browser features

The public [`MediaWiki:Common.js`](https://eqlwiki.com/MediaWiki:Common.js) and
[`MediaWiki:Common.css`](https://eqlwiki.com/MediaWiki:Common.css) remain active.
Only some sections have tracked sources; do not clear these pages on the
assumption that the skin contains everything.

| Common.js feature | Contract / behavior |
| --- | --- |
| `EQLUserState` | Per-page account JSON through API:Options (`userjs-eql-state-v2-p<page hash>`); anonymous localStorage (`eql-user-state-v2:anon:`). Existing account buckets are authoritative. Anonymous/legacy values import once only when an account page bucket has never existed. Await `ready()` before restoration; use `has/get/set/remove/hashKey/getAll` rather than bypassing the service. |
| `EQLPersistentContent` | Binds `.checkbox-list li`, `.eql-sky-reward-input`, `.eql-persist`, and `[data-eql-persist]`. New fields need stable explicit keys/IDs/names; mutable tooltip/stat text is unsuitable identity. |
| Raid Instance view | A “Raid Instance” heading triggers Normal/Raid section switching, rose-gold styling, and shareable `?raidview=1`. |
| Blueprint loader import | Loads database source-edit tools; the complete Common.js is not mirrored by the loader snippet. |
| Skill_Dual_Wield calculator | Page-gated combat/weapon comparison models, class/level caps, and persisted Ambidexterity/Burst toggles. Comments identify provisional skill progression/rounding assumptions; changing the model requires gameplay evidence. |
| Plane of Sky rewards | Stable item-title identities and migration of old persisted keys; tracked [`sky-rewards.js`](../skins/EQLImmersive/resources/sky-rewards.js) is this section only. Guarded sync replaces the section and preserves the rest of Common.js. |
| Zone_Connection_World | Fixed map viewport and persistent click-to-toggle 2× view. Skin main.js still owns Connections.png lookup/magnifier behavior; these are separate from the 3D Zone Viewer. |

Common.css supplies further mob loot/mobile layouts, homepage fixes, performance
overrides, ornate heading/raid styling, spell wrapping, tooltip overflow, page
transitions, and Sky reward styles. Inspect it when skin-only CSS changes appear
ineffective. `MediaWiki:ClassGuideDropdown.js`, loaded by `classguide-loader.js`,
is another database-owned feature without a complete tracked canonical copy.

## Zone Viewer and derived datasets

[`EQLZoneViewer`](../extensions/EQLZoneViewer/) is enabled (1.16.1). PHP under
`src/` exposes `Special:ZoneViewer` and `<zoneviewer height="720px">` markup;
the lightweight bootstrap loads the larger viewer only when needed.

Local EverQuest S3D/EQG/maps data stays in the visitor's browser. Secure-context,
directory picker/folder-input, WebGL2, browser permissions, IndexedDB caches,
coordinate conversion, and worker behavior are part of the feature contract.
The detailed [README](../extensions/EQLZoneViewer/README.md),
[usage guide](../extensions/EQLZoneViewer/docs/USAGE.md), and
[world-map guide](../extensions/EQLZoneViewer/docs/WORLD_MAP.md) cover geometry,
collision, navigation, map aliases, and browser limitations.

The [viewer build](../extensions/EQLZoneViewer/build/README.md) reads the
browser adapter in `build/src/`, the sage-core overrides and the pinned
[Eye of Zomm modules](../extensions/EQLZoneViewer/build/shared-source.json).
The four same-origin bundles cover the app, parser, map-line worker and
on-demand Recast worker. The shared modules govern archive and output budgets,
terrain indices, texture lifetime, zone loading and collision-checked paths.
Step projection and body clearance come from the pinned EOZ route validator.
Retest the packaged worker and the South Qeynos dock when updating it.
Known zones appear from the file index. Additional archive discovery is available
in the picker. Only the World Map graph persists in IndexedDB. Keep the four
asset URLs, manifests and VERSION aligned when shipping generated output.

[`maintenance/BuildEyeOfZommPack.php`](../maintenance/BuildEyeOfZommPack.php) and
[`zone-catalog.json`](../maintenance/zone-catalog.json) are separate
wiki-data/asset export tooling, not a browser upload flow. The
optional `viewerId` on a catalog record preserves an explicit archive preference
for ambiguous display labels. Clients retain a verified logged short name before
this preference; the producer exports the catalog metadata unchanged. The builder
reads the local wiki database/assets without calling its own HTTP server and
requires an output JSON file path, for example `--output=.local/eoz/eye-of-zomm-pack.json`.
The private `eoz-pack-refresh.sh --if-stale` checks hourly and validates/publishes
a dataset after at least 24 hours since its last successful GitHub publication;
`eoz-sync-github.sh` manages the separate **Maergoth/EQL-EOZ dataset branch**.
It adds the production `robots.txt` and public `CLAUDE.md` beside the manifest
and gzip file at publication. The desktop still consumes the same pair.
Its force-pushed data branch is independent of this repository's protected
application branches. The private `eoz-pack-last-success` epoch advances atomically
only after all enabled destinations succeed. Bad clocks trigger a rebuild.
Default/manual runs force a build, and `--local-only` always builds without
publishing or advancing freshness. An unpublished staged manifest never counts as
a success. The desktop checks the public manifest at startup/hourly and replaces
its cache only after a changed pack passes validation. Both staging and the public
export derive from production; SQL/account/settings data never goes to the public
dataset. See [the shared timing, failure, and installation policy](../PROJECT.md#unified-data-refresh-policy).
Its separate JSON validator sets a `768M` CLI bound and reads code from stdin to
avoid cPanel selector filename checks on multiline arguments. A failed validation
preserves the existing pack; source-only synthetic wrapper coverage lives in
[`ops/test-eoz-refresh-wrapper.sh`](../ops/test-eoz-refresh-wrapper.sh).

Full schema-3 builds include the public [observed drops by NPC](CLIENT_API.md#downloading-observed-loot-by-npc)
from `EQLClientData\CumulativeDropReader::exportObservedDrops()`. This
versioned map preserves the individual item names behind the NPC overlay
and their zone, difficulty and instance scopes. It has no dependency on
the existence of a rich item or NPC page. Authored sources, set membership
and editorial completeness counts are independent of observations.

The producer exports explicit usable class codes for Itembox `Class: ALL except`
restrictions. `ALL` means unrestricted, `NONE` means no playable class, and an
empty class list means missing/unknown metadata. Literal weapon stat fields
export `BACKSTAB_DMG` for `BACKSTAB`/`Backstab DMG`/`Backstab Damage`, `DELAY`
for `Delay`/`Atk Delay`/`Attack Delay`, and `DMG_BONUS` for the written damage
bonus aliases. Explicit zero values survive; missing fields are not inferred
from damage or tier. A filtered dataset rebuild is required to deliver these
fields to clients. Intrinsic `SV Void`/`SV Corruption` and their explicit compact,
dotted or underscored aliases export as `SV_CORRUPTION`, including written zero
and negative values. Only standalone fields or consecutive recognized numeric
stat fields establish a value; effect/note prose and unexpanded protected or
template content do not. Conflicting aliases or an explicit unknown/malformed
value retain `null`, while an absent field stays absent. The original display
lines and item revision remain intact; the producer never generates a tier bonus.
Grouped save prefixes accept normal `SV. MAGIC`/`SV. VOID` separator variants;
unsafe huge numeric literals remain unknown instead of saturating an integer.
Its zone catalog resolves exact
wiki category, field, and title-suffix aliases while retaining existing canonical
viewer names. Recognized explicit NPC template zones take precedence and retain
all listed zones; categories are a fallback, then the article-title suffix.
Stale categories must not override explicit fields or discard a second zone.
An exact literal NPC `zone = Various` additionally exports `zoneScope: various`
on that template's records. It includes a client's current zone without inventing
additional map locations; concrete category rows remain intact for dynamic lists.
The marker does not cross normal/raid template scopes or apply to surrounding prose.
NPC `categoryZones` separately retains verified concrete zone categories, because
DynamicZoneList builds a short NPC description before parsing the whole zone
table. It removes mechanics tables and headings and shortens long descriptions
as plain text. Full abilities remain on the NPC article. This keeps markup from
one NPC out of the following rows.

DynamicZoneList's NPC table uses the zone/NPC category intersection even when an
explicit spawn field names another zone. This is presence evidence for the normal
dynamic list, not a replacement spawn/stat identity or a raid-membership claim.
Unknown zones remain unmapped unless a categorized zone article with a Raid
Instance section establishes a new canonical zone. NPC locations keep the wiki's
displayed `Y, X, Z` order. Source-only synthetic coverage lives in
[`ops/test-eoz-exporter.php`](../ops/test-eoz-exporter.php).

Raid discovery reads `Category:Zones` articles and latches onto `Raid Instance`
headings at any wiki heading level; it has no raid-zone allowlist. Monster/boss
table fields establish membership within that section. Entrance prose, unrelated
links, nested NPC-template descriptions, and later sibling sections do not.
Explicit raid-only annotations, respawn fields, and `Raid Encounters` categories
establish exclusivity; explicit per-template sections take precedence. NPC and
individual item-source records expose `raidInstance`, `instanceType`, and public
`instanceSources` provenance. Identity includes zone/name/instance variant. Shared
NPCs keep both variants, and derived raid copies omit the public spawn location.
For an identical zone/name pair, raid records precede normal records so older
Eye of Zomm clients that collapse the pair with last-record-wins retain normal
coordinates and stats. Variant-aware clients still keep both identities.
Item source sections preserve both variants without marking a whole item raid.
Drop-source parsing unwraps the presentation-only `VeliousGray` template and
ignores `Era`/`Loc` annotations. NPC identity comes from the actual wiki-link
destination, preserving its drop/stat-page association across display labels and
revamp notes. Wrapped zone headings still establish the next source list's zone;
real nested NPC bullets remain valid, while coordinate-only bullets, file links,
and unresolved templates cannot become monsters. Plain non-NPC sources such as
Ground Spawn remain item sources. This correction requires a fresh published
dataset after producer deployment; no article or database edit is needed.
Structured `ItemWhereRow` sources supply explicit Zone/NPC fields, preserving
piped links and multiline/numeric positional arguments. Area/Loc columns and
the `ItemWhereTable` wrapper do not create identities or alter surrounding zone
scope. Unknown/multiple zone fields remain unresolved rather than guessed.
Explicit normal/raid zone anchors on a row take precedence over its section.
See [`ops/test-eoz-raid-exporter.php`](../ops/test-eoz-raid-exporter.php).

Eye of Zomm's Upgrade Suggestions uses `dropSources` and optional
`acquisitionSources` on rich item records. The latter contains up to 100
references from one literal Itempage on the matching public revision.
The exporter reads seller and zone links from `soldby` ItemWhereRows,
tradeskill links from `playercrafted`, zone links from `foraged` and quest
links from `relatedquests`. Only explicit reward labels make a quest an
acquisition method. Other quest links use `kind: related`. The `recipes`
field lists uses of the item as an ingredient. None of these fields changes
NPC loot counts or authorizes automatic article edits. Old datasets can
omit these references. A fresh publication carries them to the desktop.

The exporter reconciles NPC-template `known_loot` and `common_loot` with item `dropsfrom`, because
editors maintain these lists independently. Leading item transclusions or direct
item links join exact exported item page titles (preserving internal case after
MediaWiki first-letter/space normalization), with bounded local redirect
resolution for aliases. They add distinct zone/name/instance sources and public
NPC revision/field provenance in `lootSources`; item metadata, classes and eras
remain authoritative on the item record. Missing/statless items are not invented.
Normal/raid template and loot-section scope is preserved through the existing
instance index. An unlabeled public template beside a separate explicit raid NPC
template keeps its own loot; one shared template still supplies both variants.
Explicit loot sections remain sources when the corresponding stat block is
missing; they never synthesize NPC stats. A sibling heading restores the enclosing
template's instance. Comments, namespace links, unknown wrappers, prose and links in
rarity notes do not establish additional drops. `meta.npcLootSourcesIncluded`
marks completion; `npcLootSourceCounts` reports candidate titles, distinct
resolved items, unresolved titles, enriched items and added source variants.
This is a filtered dataset change requiring a rebuild/publication after source
deployment, without article edits or a database migration.

A single literal `Neg=yes` exports the optional rich item boolean
`amplifyNegatives: true`. Omission preserves ordinary reductions. The
+11 Amplification slot belongs to an individual item preview or observation.

Each rich item also carries `contributionCard: {schemaVersion: 1, complete,
questContext}`. This is an absence proof for quiet routine decisions, separate
from source coverage or item importance. Completeness requires one balanced
literal Itempage, unique static fields, known card/acquisition context, literal
stats, and every normalized stat line present in the exported sixteen-line
bound. Unknown auxiliary fields, dynamic/protected stats, unknown context
templates, variants or truncated lines withhold proof. The producer checks the
same anonymous current public source and revision used by the rich record.
Standard merchant, recipe, forage and related-quest fields are context; a
`relatedquests` field sets `questContext` without declaring an important reward.
Effects, binding and special modifiers remain consumer importance checks.

`maintenance/ItemLootSourceCounts.php` independently exports global loot
classification metadata. `meta.lootSourceCountsVersion = 2` identifies the
additive `lootSourceCounts` catalog, keyed by canonical item title, including
statless categorized items and NPC-authored links to missing item pages. Every
entry has `lootSourceCount`, `lootSourceCountComplete`, and `lootSourceNpcs`;
rich `items` records mirror these fields. The count unions direct Itempage
sources with all public NPC Common/Unique fields across zones and instances.
Canonical page IDs deduplicate redirects. Count names require an actual current
public NPC/Merchant card; NPC redlinks and unrelated existing pages cannot
inflate the verified monster lower bound. An authored redlink remains positive
relationship evidence and makes its affected item count incomplete. Rich NPC
records also expose public redirect `aliases` for
offline pending-source deduplication. Explicit pet labels are excluded.
Counts use anonymous read permission and current `FOR_PUBLIC` main-slot content,
independently of the builder account. Partial builds, unreadable/suppressed
sources, malformed or unknown source syntax, unresolved identities and safety
limits leave an explicit incomplete lower bound. Six verified distinct mobs
already establish Common; fewer than six establish Unique only when complete.
The global collector alone accepts repeated exact static `Namedmobpage`
parameters using the final value, including Common/Unique fields. Dynamic keys,
case collisions and unknown wrappers remain incomplete; ordinary renderer/helper
calls retain strict parsing. Reviewed metadata-only templates are ignored, while
zero-argument legacy item templates require a separately verified public current
revision containing a literal unconditional item hover. Template proof keys
preserve case after the first letter.
The global item parser can recover a literal source list from a single
Itempage with repeated lower-case `notes`. A sole `* None` is an explicit
empty direct list. NPC-side evidence still contributes. These concessions
do not change renderer parsing, contribution permissions or quiet-card proof.
The count parser also validates nested zone lists, separate ground locations
and a small registry of reviewed annotations against public evidence. It
excludes explicitly unconfirmed sublists from positive counts. For public
Itempages outside Category:Items a display variant can only corroborate
literal NPC references to that exact page. See
[source limits and aggregate diagnostics](LOOT_SOURCE_GROUP_COUNTS.md#direct-item-evidence).

`meta.lootSetsVersion = 1` identifies an additive `lootSets` map from canonical
set title to `{items, complete, source}`. Literal positional members of public top-level
`Gear Set` cards and approved unconditional list pools establish membership.
The public source page/revision records membership provenance. The collector expands NPC set references
to member items, deduplicating direct and nested paths by canonical mob identity;
set titles are omitted from item counts. Unknown members, cycles and bounded
expansion leave lower bounds incomplete. Membership never comes from name guesses
or arbitrary template expansion. Conditional tables remain incomplete and never
create a positive member cross-product. Bounded possible members use separate
`possibleItems`/`possibleItemsComplete` uncertainty metadata; only those item
counts become incomplete. Unknown expansion remains conservatively incomplete.
An unbounded undefined group can make the entire global scan incomplete;
a fresh dataset does not manufacture complete Unique counts from that gap.
The reviewed legacy Research domain and literal self-title stubs can instead
bound possible identities. A standalone image named after its article is
also a self-title stub when it has no caption or link options. The exporter
records the rule in `possibleRule` and the public revision in `source`.
Research includes `possibleSource` for its second page. These groups remain
incomplete, have no positive members, and
never expand NPC loot in the renderer. See [the source investigation and
fail-closed contract](LOOT_SOURCE_GROUP_COUNTS.md). The producer also augments
the curated map catalog from public canonical Category:Zones pages; new normal
zones need no map ID or raid heading, and only unambiguous literal normal
overview `/who` values add aliases.
Safe positive/finite-set coverage and verified six-monster Common lower bounds
remain usable independently. Unresolved Unique placement requires review.

`meta.wikiRelationshipCoverageVersion = 1` identifies `wikiRelationshipCoverage`,
keyed by canonical public page title before rich stat filtering. Records retain
the current public revision, entity kind, exact positive edges, affected field
and normal/raid scopes, verified collection references, and independent
`state`/`complete` capabilities. A parsed zone record also exposes the optional
boolean `hasRaidHeader` for active Raid Instance or Raid Zone headings, even
before any monsters are listed. EoZ uses that signal to decide whether to ask
about an unmarked visit. An NPC's raid status alone cannot trigger the question.
Broad, unsupported and variant capabilities
apply to the affected field. Unrelated Various prose does not block an entire
item, NPC or zone. Zone capabilities describe existing nested summary cells and
exact DynamicZoneList category consumers; missing optional summaries do not
block independent NPC/item loot facts. See the
[source research](AUTOMATIC_CONTRIBUTION_COVERAGE_RESEARCH.md).
This is cached dataset metadata, with no new count API or per-contribution wiki
queries. Run [`ops/test-eoz-loot-counts.php`](../ops/test-eoz-loot-counts.php),
deploy the reviewed maintenance/helper sources, then separately rebuild and
publish the GitHub dataset before claiming clients have the new counts.

The additive `wikiEntities` presence index contains NPC/item candidate titles,
recognized template name aliases, and public main-namespace titles including
redirects. In a full export, a verified apostrophe variant redirect to a
complete, uncategorized item can be a `{name, wikiTitle}` entry in `titles`.
The name stays searchable and the redirect target supplies identity. The
typed lists remain unchanged. Skipped stat records remain known. Private/user namespaces and account
data are excluded. `meta.wikiEntitiesComplete` is true only for full exports;
clients must not infer absence from an old/limited pack or a filtered intel list.

Keep this producer/catalog aligned with the
[Eye of Zomm producer source](https://github.com/Maergoth/EQL-EOZ/tree/main/server).
Merging desktop changes does not update this producer. Reviewed producer files
must reach the target wiki's `maintenance/` directory, followed by a separate
scheduled or owner-authorized rebuild/publication before clients receive new
records. No database migration or article edits are required; private database
snapshots, settings, and generated packs do not belong in a contribution PR.

## Wiki/forum integration

SMF lives under [`bb/`](../bb/) (checked-in entrypoint reports 2.1.7). MediaWiki
is the intended identity/password source; SMF keeps separate shadow accounts,
database, sessions, and cookies. These are related systems, not one database.

| File | Role |
| --- | --- |
| [`wiki_session_bridge.php`](../wiki_session_bridge.php) | POST/shared-secret validation of an existing wiki session and identity |
| [`wiki_auth_bridge.php`](../wiki_auth_bridge.php) | Legacy POST/shared-secret password-hash verification; distinct from a full AuthManager/OATH login flow |
| [`bb/smf_mediawiki_auto_login.php`](../bb/smf_mediawiki_auto_login.php) | Session bridge, find/create shadow account, set forum cookie; uses direct DB access instead of the broken SSI integration path |
| [`bb/smf_mediawiki_login.php`](../bb/smf_mediawiki_login.php) | Older explicit username/password bridge used by patched default login forms |
| [`bb/smf_create_member.php`](../bb/smf_create_member.php) | Account creation at wiki LocalUserCreated or lazily on forum entry; direct mysqli schema-aware insert |
| [`eql_logout.php`](../eql_logout.php), [`bb/smf_mediawiki_logout.php`](../bb/smf_mediawiki_logout.php) | Unified logout versus forum-only cookie removal |
| [`bb/Themes/PurpleHaze/index.template.php`](../bb/Themes/PurpleHaze/index.template.php) | EQL header/menu/theme integration, session check, wiki login/account links, paste-image script |
| [`bb/Themes/default/Login.template.php`](../bb/Themes/default/Login.template.php) | Patched upstream default login/reset wiring; an SMF upgrade can overwrite it |

In [`BridgeSecrets.example.php`](../BridgeSecrets.example.php), `wikiAuth` must
match `forumAuth` and `wikiSession` must match `forumSession`; use separate local,
staging, and live keys. Existing same-name forum members require matching
nonempty emails for automatic linking; mismatches need owner review. Avoid
rewriting identity/session logic as incidental UI cleanup.

`bb/.htaccess` redirects normal forum login/reset/registration/account routes
to the wiki and disables caching. Local PHP routing does not reproduce these
Apache restrictions. PurpleHaze `scripts/themeswitch.js` uses its own browser
`theme` key and data-theme attribute, separately from wiki preferences.

Forum paste/drop images use `scripts/eql_paste_image_upload.js` with
`bb/eql_inline_image_upload.php` and `bb/eql_inline_image_finalize.php`.
Textarea/SCEditor inserts a temporary BBCode URL, then finalization rewrites it
to a permanent year/month path. Endpoints authenticate the SMF cookie, validate
image MIME and a 10MB limit, and restrict temporary files to their owner.
Temporary files are cleaned after 24 hours during upload. These uploads are
mutable assets outside Git. The theme exposes a CSRF variable, but the current
client/endpoints do not consume it; do not claim token protection merely from
that variable existing.

## Smaller features, host jobs, and historical tools

- `upload-purge.js` adds `eqlReturnTo`/`eqlAlsoPurge` to NPC upload links.
  `upload-converter.js` prepares local files on the native `#mw-upload-form`
  before submission, using the current `wpDestFile` extension. It decodes and
  re-encodes PNG destinations (including PNG-to-PNG repair), and converts other
  browser-decodable images to JPEG/WebP when their detected bytes differ from
  the destination format. A lazy, bundled MIT-licensed gifenc 1.0.3 package
  also encodes cross-format GIF destinations with up to 256 colors and one-bit
  transparency. Matching JPEG/WebP/GIF bytes remain unchanged. Cross-format
  animated inputs become a static image. JPEG uses the historical black
  transparency backdrop. Inputs must be decodable by the current browser;
  unreadable formats get a retryable error rather than a mislabeled upload.
  Failed reads/encodes or changed source, destination, or account stop the
  attempt with a visible retry message. Normal resubmission preserves the upload
  button, other fields, destination title, and MediaWiki's server validation;
  disabled local sources, URL uploads, stash confirmations and cancellation
  retain their native paths. The module also tracks purge/return state with
  guarded account-bound session storage and a 15-minute expiry, passively
  observes final `formdata`, and preserves warning/stash return context.
  This navigation/cache context never authorizes uploads; the server uses the
  committed File title. Prefilled destinations retain their requested name;
  ordinary uploads keep native source-name autofill and extension filtering.
  The converter runs from the skin's Git module and needs
  no database-page publication. Its predecessor was removed when
  [Common.js revision 149515](https://eqlwiki.com/index.php?title=MediaWiki:Common.js&diff=149515&oldid=149510)
  blanked that page; do not restore the old Common.js wholesale.
- `spellblade-indicator.js` uses rendered cast/reuse values to mark eligible
  spell rows, excluding Bard songs and zero-cast spells. Keep tooltip field
  semantics aligned with the templates.
- Filename trap: `checkbox-lists.js` implements Category:Spells lazy section
  loading; `spell-lazy-loader.js` stabilizes spell-page item hovers.
  `upload-links.js` intentionally contains no obsolete checkbox handler;
  Common.js is the persistent-state owner.
- Some skin hover/help/contribution links contain production URLs. Staging's
  explicit preparation list rewrites known files; local development and future
  files do not automatically inherit that rewrite.
- Host `eqlwiki-run-jobs.sh`: locked, low-priority, bounded CLI jobs; web job
  execution is disabled (`wgJobRunRate=0`). `eql-icon-cache-refresh.sh` is the
  isolated, locked icon rebuild wrapper. `eql-worker-watch.sh` captures worker
  incident diagnostics. These are source copies of privately installed jobs.
- Application deployment uses the runner's `ops/build-release.py` and privately
  installed `ops/deploy-receive.sh`/`deploy-files.php`. It leases a Git delta
  against the actual host revision, backs up only touched files, and retains a
  complete-repair path and guarded reverse rollback chain. The staging wrapper
  and preparer are part of that private installation, not normal release content;
  see [incremental deployment](INCREMENTAL_DEPLOYMENT.md).
- Root `fix-bard-instrument-resonance.php`, `fix-item-transclusion-tags.php`,
  `fix-shopkeeper-class.php`, and maintenance `AddQuestItemsCategory.php`,
  `tagRedirectsWithEra.php`, `migrateItemPages.php` are historical data-repair
  tools. Inspect dry-run/write flags before use. `migrateItemPages` uses `--save`
  and should receive an explicit private preview directory. `backfill_smf_accounts.php`
  writes by default; use `--dry-run` for inspection and keep account output private.

## Enabled upstream components and inactive copies

The live inventory also enables these upstream components. Use their official
documentation for standard behavior:

- [Vector](https://www.mediawiki.org/wiki/Skin:Vector),
  [ConfirmEdit/Turnstile](https://www.mediawiki.org/wiki/Extension:ConfirmEdit), and
  [ParserFunctions](https://www.mediawiki.org/wiki/Extension:ParserFunctions).
- [CategoryTree](https://www.mediawiki.org/wiki/Extension:CategoryTree),
  [Variables](https://www.mediawiki.org/wiki/Extension:Variables),
  [Scribunto](https://www.mediawiki.org/wiki/Extension:Scribunto),
  [Labeled Section Transclusion](https://www.mediawiki.org/wiki/Extension:Labeled_Section_Transclusion),
  and [DynamicPageList](https://www.mediawiki.org/wiki/Extension:DynamicPageList_%28Wikimedia%29)
  (`extensions/intersection`).
- [VisualEditor](https://www.mediawiki.org/wiki/Extension:VisualEditor),
  [Replace Text](https://www.mediawiki.org/wiki/Extension:Replace_Text),
  [OATHAuth](https://www.mediawiki.org/wiki/Extension:OATHAuth), and
  [UserPageEditProtection](https://www.mediawiki.org/wiki/Extension:UserPageEditProtection).

Site-specific settings include Magelo namespaces 500–503, protected Template
namespace, owner/sysop user-page editing, and 2FA permissions. The Magelo
namespace/style presence does not mean its old PHP extension is enabled.

| Present source | Status and caution |
| --- | --- |
| [`EQLIconIndex`](../extensions/EQLIconIndex/) | Disabled in the checked config and absent from live inventory. Older API/job-based index; current workflow uses static JSON/host builder. Do not run its installer/patcher as current setup. |
| [`Magelo`](../extensions/Magelo/) | Not loaded. Historical APIs/SQL need compatibility review before enabling; namespace/template/CSS support remains. |
| [`SecureLinkFixer`](../extensions/SecureLinkFixer/) | Installed upstream extension but not loaded. |
| [`EQLImmersiveOLD`](../skins/EQLImmersiveOLD/) | Historical skin sharing the active name/namespace; do not load both. |
| [`EQLClientData-Staged-Terminal-1.2.2`](../extensions/EQLClientData-Staged-Terminal-1.2.2/) | Historical rollout snapshots/scripts, not the active extension or current feature flags. |
| [`extensions/BACKUPS`](../extensions/BACKUPS/), tracked `.bak2`/`.save` siblings | Historical copies. Edit the active file, not its backup. Existing tracked copies are still tracked despite ignore rules. |

For ordinary PHP extension registration, templates, parser behavior, APIs,
ResourceLoader, skins, sessions, and maintenance, start with the official
[MediaWiki technical manual](https://www.mediawiki.org/wiki/Manual:Contents).
