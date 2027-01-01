# EQL Immersive skin

The active skin is `eqlimmersive`, under `skins/EQLImmersive/`, with PHP namespace
`EQLImmersive` and body class `skin-eqlimmersive`. It extends Vector 2022 and uses
Vector services/modules; keep Vector loaded. See the root [README](../../README.md),
[component map](../../docs/EQL_COMPONENTS.md), and
[development guide](../../docs/EQL_DEVELOPMENT.md).

## Entry points

| File | Role |
| --- | --- |
| [skin.json](skin.json) | Skin registration, SearchMappings, ResourceLoader scripts/styles and their ordering |
| [includes/DeploymentAssets.php](includes/DeploymentAssets.php) | Registration callback and HTML cache validation for release-specific local asset URLs; [deployment contract](../../docs/DEPLOYMENT_ASSETS.md) |
| [includes/HomepageCache.php](includes/HomepageCache.php) | Shared five-minute Main Page/News freshness and immediate Main Page invalidation after News edits |
| [includes/SkinEQLImmersive.php](includes/SkinEQLImmersive.php) | SkinVector22 subclass; finalizes source-first navigation after extension hooks |
| [includes/Hooks.php](includes/Hooks.php) | Sidebar/navigation hooks and conditional module loading |
| [includes/templates/skin.mustache](includes/templates/skin.mustache) | Active outer layout, native search, menus, article/sticky-header slots and footer |
| [includes/SearchMySQL.php](includes/SearchMySQL.php) | Case-insensitive title-prefix completion/submitted title matches; normal full-text behavior remains upstream |
| [resources/](resources/) | Custom layout, game-page styles and browser behavior |

The historical `EQLImmersiveOLD` copy registers the same name/namespace and should
not be loaded alongside this skin. This is not the old `EQLImmersiveTEST` skin.
Some inherited template files are unused by the active outer template;
`Header.mustache` is not the active search header.

Hooks also provide Verify2Edit when a named user's edit permission requires
email confirmation,
Watch/Unwatch header links, and `__EQL_PAGE_TOOLS__` / `__EQL_ADMIN_TOOLS__`
sidebar placeholders. Admin tools require the configured privileged wiki groups
and the relevant action permissions; preserve those checks when changing menus.

## Modules and template contracts

`skins.EQLImmersive.core`, `.base`, and `.eraFilter` are global skin modules.
Hooks load other modules from rendered HTML markers, including
`class-guides-dropdown`, `eql-mobpage`, `eql-factionpage`, `eql-spellpage`,
`eql-spell-lazy`, `eql-spellpage-items`, `itemeff`, `merchant-page-items-sold`,
`spell-hbdiv`, `eql-lucy-images-grid`, and `id="eql-icon-catalog"`.
EQLClientData separately controls the verification module. Preserve these markers
or update both producer and consumer when changing database templates.

| Area | Resources / dependencies |
| --- | --- |
| Header, menu, TOC and cards | `main.js`, `main.css`, header/sidebar/layout/responsive styles; native Vector TOC is disabled |
| Personal todo list | `todo.js/css`, `todo-store.js`; global page/section references and private rich-text notes, loaded on first interaction |
| Wiki tutorial | `tutorial-launcher.js` and lazy `tutorial/` module with section links, real-page highlights and temporary examples |
| Search | `header-search.js/css`, native Vector/MediaWiki suggestion UI and SearchMySQL.php |
| Talk activity | `talk-unread.js/css`, `skins.EQLImmersive.talkUnread`, server-provided subject/Talk pairing and read-only revision metadata |
| Era/verification | `era-filter.js/css`, `verified-pages.js`, EQLClientData and database PageEra/VerifiedPages configuration |
| Item/spell hovers | `item-hover.js`, `spell-effect-hover.js`, `merchant-spell-hover.js`, AjaxHoverHelper and compatible template HTML |
| Interactive Character sheets | `character-sheet.js/css`, ParserAfterParse and the separately published schema-1 templates; [contract and tests](../../docs/CHARACTER_SHEETS.md) |
| Optional Character screenshots | `includes/CharacterScreenshot.php` registered on ParserFirstCallInit, main-template `#tag:eqlcharacterscreenshot`, Character CSS; native owned File rendering or upload placeholder, no renderer content writes. `CharacterScreenshotOwnership` separately guards File mutations and invalidates bounded same-owner pages after upload. |
| Spell sections | `checkbox-lists.js` currently performs Category:Spells lazy loading; `spell-lazy-loader.js` stabilizes item hovers |
| Game-page layouts | `mobpage.css`, `factionpage.css`, `spellpage.css`, `magelo.css`, item/spell/table styles |
| Icon List | `icon-list.js/css` adds the Icon Finder button above the article and browses the lightweight catalog in the database page's catalog container. Opening the button loads `MediaWiki:IconFinder.js`. |
| Waypoint copying | `copy-waypoints.js/css`, inline coordinate buttons in rendered articles; copies `/way` commands and refreshes with `wikipage.content` |
| Upload workflow | `upload-purge.js`, `upload-converter.js`: browser-readable local images convert to PNG/JPEG/WebP/GIF at the current destination name; PNG repair and native upload return/purge tracking retain guarded account-bound storage. Matching JPEG/WebP/GIF bytes remain unchanged. GIF output lazily loads the bundled gifenc package. No preset name keeps native autofill. |
| Smaller controls | Announcements, Spellblade indicators, missing-image prompts, diagnostics and contribution links |
| Optional ads | `ads.js`, footer X/1/2 radios and `Ads.php`; X Off, 1 Bottom horizontal Multiplex grid, 2 Right vertical grid outside content cards. Fresh anonymous readers default to Right in landscape and Bottom in portrait/square windows; explicit choices last 24 hours without renewal on reads. Named accounts default Off and keep independent saved choices. Independent blank-by-default production/staging publisher and slot settings gate real ads; staging alone can show synthetic previews. Separate preference configuration keeps the selector on category, special/account, talk and edit/history pages without Google, previews or reloads; provider eligibility remains article-only. Blank production settings/local clones keep controls hidden with no ad-option reads. Off readers can still change their choice. Normal flow, narrow-screen fallback and one requested unit per document. [Preference, consent and activation contract](../../docs/ADS.md) |

Use `mw.hook('wikipage.content')` and existing refresh APIs when inserting parsed
content. CSS order in skin.json and the database Common.css cascade both matter.

The Main Page announcement title shares one header band with its Show/Hide button
at narrow widths and on touch devices. `homepage-mobile.css` resets the desktop
title translation and reserves space on both sides for the button; keep the
existing collapse state and announcement-entry markup intact.

`homepage.css` styles the existing direct `Player_List` link beneath the Main
Page logo as a compact gold Character Database button, with hover and keyboard
focus states. Its label, URL and native link behavior stay in the page content;
the logo's separate file link is outside the selector. No database-page sync or
JavaScript is required.

NPC Known/Unique and Common Loot lists use stable CSS grid cells in `mobpage.css`,
with a single column below 900px. Do not restore balanced CSS columns: opening an
embedded item hover can rebalance them and move the item under the pointer.
Only direct loot lists are grids, preserving nested item tooltip content. The
shared `.hbdiv` wrapper stays positioned before and during hover so both authored
and generated item cards retain the same anchor. No database template publication
is required for these layout rules.

## Item list typography

The base skin sets bold type on item names in equipment, quest-item,
merchant and spell-page lists and on item links in list and table hover
wrappers. The Drop Database stylesheet owns the corresponding NPC loot
and database item links. Check that the source, quest and notes columns,
report percentages and tooltip bodies keep their own weight. Test long
names on narrow screens and ensure ordinary article links remain unchanged.

## Wiki tutorial

Use **Wiki tutorial** in the user dropdown or open `/Main_Page#wiki-tutorial`.
The welcome screen links to seven sections. Select a topic directly or use Next
to follow the full route. Back follows visited screens, including jumps. Escape
and Skip Tutorial dismiss the dialog. On editing and account pages the menu
opens a separate tab so the current form stays in place.

The first-visit prompt runs on ordinary article, category and help views without
a fragment. For a named account, `userjs-eql-tutorial-v1` records first display
(`seen`), dismissal or completion through the options API with an identity
assertion. A per-account local marker covers delayed or failed requests. Guests
get a tab marker on display and a wiki-scoped local marker on dismissal or
completion. Guest data never transfers to accounts. If storage is blocked,
guests may see the prompt again. The menu works independently of these markers.

Keep section and topic order stable. A link such as
`/Build_Guides#wiki-tutorial/2/1` names a section and topic, counting from one.
Topic zero opens that section's overview. Only titles in `tutorial/guide.js`
are used for cross-page navigation. A short tab-local stack of indices keeps
Back working across articles. Without it, Back follows the section order.
Missing controls fall back to a nearby heading or an explanatory note.

Examples use the current page's widgets and release their changes on exit,
navigation or cancellation. The to-do example clones synthetic controls without
opening the list. The rank preview and equipment lookup use dedicated events to
avoid saving defaults. Never submit an edit, upload, open a file dialog or
trigger a saved preference in a demonstration. The tour ships with the skin
and requires no database page publication.

## Header and personal todo list

The actual site header stays at the top while scrolling, including on narrow
screens. Body height follows document content and horizontal overflow uses
`clip` so it does not become a false scroll container for the sticky header.
`main.js` measures the header for anchor offsets and floating menu containment.
`SkinEQLImmersive.php` omits the inherited duplicate Vector sticky header before
rendering and removes its enabled class so native header takeover cannot initialize.
Navigation is finalized
after extension hooks so one `Edit` action opens source editing, including when
VisualEditor loads later. Native editor switching and Verify2Edit remain.

The todo icon replaces the direct header Watchlist shortcut; Watchlist remains
in the personal menu, and page Watch/Unwatch actions are unchanged. The server
template reserves the icon's fixed header slot and core-loaded `todo.css` draws
its checkbox without a font or script. It is visible but disabled until `todo.js`
binds that existing button; no-JavaScript pages retain the same inert control.
Binding enables it without changing its geometry or loading private list data.
An older cached hidden button is still recognized, and repeated initialization
does not create duplicate controls or dialogs. Clicking an
article title or heading (or its keyboard-accessible plus button) asks for
confirmation, then adds only the page name or `page > heading`, with its actual
section anchor. Links and section-edit controls retain their normal action.
The add button uses the header's checklist icon with a small green plus.
It and the section-edit pencil appear on heading hover or keyboard focus;
devices without hover keep these controls visible for touch access.
Entries deduplicate by page/anchor, collapse independently, and support rich-text
notes with nested checklist items. An optional 0–100 progress slider checks the
entry at 100 and unchecks it below 100; the main checkbox also updates progress.
Notes are rebuilt through a strict HTML allowlist on paste and rendering; media,
styles, scripts and event handlers are excluded. No article bodies are fetched.

`todo-store.js` owns a cross-page `userjs-eql-todo-v1` account option through
[API:Options](https://www.mediawiki.org/wiki/API:Options). It does not reuse the
per-page Common.js state buckets. Anonymous storage uses the wiki-scoped
`eql-todo-v1:<wiki identity>:anon` key and never imports into an account. Account
reads/writes assert the signed-in state and expected username. Lists load on
demand; autosaves wait two seconds after the last change and serialize requests,
including edits made while a previous save is still running. Failures keep drafts
visible with retry and a navigation warning. The backup button downloads the current draft
as JSON, including oversized notes; it does not publish notes as wiki pages.

The sword checkbox in Equipment By Class toggles a saved comparison in the
Equipment panel. On small screens use the Equipment tab. Search restores
checked rows. Only adding a target requests the item's rendered article for
its icon and linked drop sources. If unavailable, the search source remains.
Saved percentages describe the chosen character and placement when added.
Open targets sort by descending percent, then point-only and unscored targets.
Checking off a target moves it below open targets. The normal page entry and
its notes remain independent.

The same version 1 list can contain a `gear` snapshot or a `task: true`
personal reminder from Eye of Zomm. Gear is unique by title, slot and character.
Reopening a clean signed-in list refreshes it. Edits in progress keep their
existing baseline. Browser-only and desktop-only lists stay separate.

Limits are 100 entries, 16,000 note characters per entry and 60,000 UTF-8 bytes
per list. Exceeding them reports an error without truncating existing saved data.
A fresh baseline check blocks known concurrent changes and preserves the draft
for backup/recovery. API:Options has no atomic compare-and-swap, so truly
simultaneous writes across devices can still race. Account lists are private
preferences subject to normal wiki administration and database backup access.
Staging account lists can reset during the staging database refresh.

## Selected-text search

Selecting up to 120 characters of rendered article text offers a small
`Search wiki` link beside the selection. The label is plain text, and following
the link opens the native `Special:Search` results for that text. No request is
sent merely by selecting text. Escape, scrolling or resizing dismisses it;
forms, editable notes, hover content and active VisualEditor sessions are excluded.
It uses the current wiki's URLs, including on staging, and needs no extension
permissions or external search service. The following header remains the primary
search control; there is no separate quick-search panel.

Submitted simple title searches of at least three characters also return
case-insensitive whole-title-prefix matches. For example, entering `Raku` and
submitting now lists `Rakusha Cloak`, whether or not a suggestion was chosen.
The same result family is used on every page of results. Quoted/boolean/wildcard
queries, short queries, unmatched prefixes and non-ASCII-leading submitted
searches retain native title search; normal body/full-text search stays upstream.
Native MediaWiki may still show its create-page link alongside matching results.
ASCII prefixes use at most sixteen B-tree ranges over their first four characters,
then validate the entire escaped folded prefix, including later words.

## Responsive header search

The inline search field shrinks with the actual space left by the logo and
other controls in its header row. It remains inline down to 76px, roughly twice
the 38px search icon's width. Below 180px, the field hides its submit button and
reduces icon padding; Enter still submits immediately. When less than 76px is
available, it collapses to the existing 38px icon centered in the available
header space. Opening that icon uses the fixed overlay and native suggestions;
Escape returns focus to the icon.

`header-search.js` measures available header space rather than using a fixed
viewport cutoff. A ResizeObserver accommodates changing Talk badge, account,
page-tool, and font widths. The same search input retains its value and caret
when resizing between inline and overlay layouts. Keep the minimum width in
`header-search.css` aligned with the JavaScript layout calculation.

At 980px or less, account overflow links use the existing user menu once that
menu has initialized; until then their native header links remain available.

The subject tab remains first, with Talk immediately before Read, followed by
editing, history, and watch actions. Read carries a thin leading divider to
separate it from Talk. The divider remains on phones and is omitted only when
the Read action is absent, such as during page creation.

At 640px or less, search, era, and account controls occupy the upper header row.
The full page-action toolbar moves to a row below and wraps as needed; every
available subject, Talk, Read, edit, History, and Watch button stays visible.
Responsive styling does not hide page-action buttons. The wordmark is shortened
at 640px and hidden at 420px, with tighter spacing on small phones.

## Unseen Talk changes

`skins.EQLImmersive.talkUnread` adds a green counter beside Talk navigation for
changes since this visitor last opened the Talk page. It counts revisions rather
than topics or comments, displays 1–99 and then `99+`, and includes readable
history on a first visit. The subtle swirl stops when reduced motion is requested.
Missing or unreadable Talk pages and API failures leave the counter hidden.

The skin hook supplies the associated Talk title and the revision actually
rendered. A normal current Talk view advances the seen marker only while the
page is visible, through that displayed revision; newer edits remain unseen.
Old revisions, diffs, editors, and background tabs do not mark changes as seen.
Talk redirects share the destination's marker; redirects outside a Talk
namespace do not produce a counter. A recreated page starts with a new marker.

Markers use browser local storage under `eql-talk-seen-v1`, scoped to the wiki,
account ID (or anonymous visitor), and canonical Talk destination title. They do
not sync across devices or import anonymous state when someone logs in. This
module does not use or alter Common.js/EQLUserState. Other tabs and browser
back/forward restoration refresh the counter; there is no timer polling.

The module makes at most two bounded read-only API requests per refresh, asking
for revision IDs/timestamps and read permission, not comment text or authors.
For the upstream API contracts see [Revisions](https://www.mediawiki.org/wiki/API:Revisions)
and [Info](https://www.mediawiki.org/wiki/API:Info). Deploying these skin resources
needs no database-page sync or private host/settings change.

## Main Page and News freshness

`HomepageCache` limits rendered Main Page and main-namespace `News` content to
shared five-minute UTC windows. Parser entries expire at the next window boundary;
pre-deployment or older-window entries are rejected only for those two pages.
Their Last-Modified validation uses the same window, so a browser cannot keep an
older document through repeated conditional 304 responses. The CDN lifetime is
only lowered to the remaining window; existing private/no-store policies and
shorter limits stay in force. Ordinary articles keep their normal cache behavior.
These two pages bypass optional MediaWiki HTML file caching, whose responses are
served before parser hooks and could otherwise outlive this freshness limit.

Saving `News` immediately invokes MediaWiki's native Main Page purge, refreshing
the home page's transcluded announcements without waiting for link-update jobs.
This does not create a revision or a Recent Changes entry. Announcements' local
collapse/read markers remain separate and do not store page HTML. Refresh happens
on navigation/reload; there is no per-visitor polling or forced page reload.
No private settings, cron job or database-script installation is required.

Run `php ops/test-homepage-cache.php` for focused boundary, cache-cap, conditional
request and News-save purge fixtures. Use the normal staged deployment and verify
actual Main Page/News parser expiry comments plus an ordinary reload afterward.

## Copyable waypoints

`skins.EQLImmersive.waypoints` recognizes two- or three-number coordinate tuples
in article text, including signed decimals. Parenthesized tuples work without a
label; plain tuples work in location/evacuation fields and standalone coordinate
paragraphs, list entries and cells.
Click or activate a coordinate with the keyboard to copy `/way 107, -438`, in the
same coordinate order as displayed. Hover/focus is gold, and successful copying
briefly replaces the coordinate with **Copied** without shifting the surrounding
layout. Clipboard failures leave the original coordinate visible and announce
the failure rather than claiming success.

The enhancer preserves inline markup and ignores code, editors, diffs and ordinary
links. A single numeric `Template:Loc` link copies on an ordinary click while
retaining its destination for modified clicks and leaving the map icon alone.
Arbitrary labels and multi-location map links keep their navigation behavior.
It runs idempotently for `wikipage.content` refreshes. It does
not change article wikitext or require a database script/template update.
The normal deployment asset version covers its JavaScript and CSS.

Unlabeled, unspaced numbers that resemble thousands grouping, such as `(1,234)`,
are deliberately left alone. Use `(1, 234)` or `Location: (1,234)` for coordinates.

## Database scripts remain active

**Do not clear MediaWiki:Common.js or Common.css.** The current site is not fully
contained in the skin directory. The [component map](../../docs/EQL_COMPONENTS.md)
explains these database-owned features:

- Common.js: EQLUserState/EQLPersistentContent, Raid Instance view, editor-loader
  import, Skill_Dual_Wield calculator, Plane of Sky rewards and connection-map view.
- Common.css: additional game-page, mobile, tooltip, raid and Sky styles.
- BlueprintLoader.js/IconFinder.js: active source-editor tools; tracked mirrors
  are under `extensions/EQL-Editor-Tools-Icon-Finder/`.
- ClassGuideDropdown.js: database script loaded by `classguide-loader.js`.

`resources/sky-rewards.js` is a reviewed section of Common.js, not a registered
skin module. `ops/sync-sky-rewards.php` replaces only that section with a revision
check and private backup. `toc-h1-override.js/css` also exist but are not registered
in the active manifest. `upload-links.js` intentionally does not restore the old
local-only checkbox handler; Common.js owns account-backed state.

## Checking changes

Run syntax and relevant regressions from the repository root; see the
[check matrix](../../docs/EQL_DEVELOPMENT.md#checks-by-component). Browser checks
should cover native search/keyboard navigation, source edit/VisualEditor,
item/spell/merchant hovers, lazy content, era controls, anonymous/account state,
narrow layouts, and the page-specific feature changed.

Some resources still contain absolute live URLs. Staging rewrites an explicit
file list; local development does not automatically rewrite all links or hover
requests. Inspect the network target when testing environment isolation.

For ordinary platform behavior use official
[skin development](https://www.mediawiki.org/wiki/Manual:Skinning),
[ResourceLoader](https://www.mediawiki.org/wiki/ResourceLoader), and
[hook documentation](https://www.mediawiki.org/wiki/Manual:Hooks).

Navigation labels are **Talk** and **History** throughout the wiki. The registered
navigation hook also applies those labels to other skins; EQL page-tool/sidebar
links and overflow menus use the same wording. Only EQL Immersive moves Talk
beside Read; other skins keep their native placement. The primary Talk link keeps
`ca-talk`, and its overflow copy uses `ca-more-talk` to avoid duplicate IDs. The
unread counter covers both links. Page/action URLs remain unchanged.
