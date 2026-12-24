# EQLWiki client API and optional observations

The public endpoint is `https://eqlwiki.com/api.php`. The reviewed public page
source is [API_Documentation](../ops/api-documentation.wiki). It documents normal
MediaWiki login/query/parse/edit/upload and the optional EQLClientData observation
contract. Other tools need no EoZ secret, privileged proxy or special User-Agent.
Keep ordinary account attribution, email/block/protection/challenge rules and
CSRF/account assertions. Standard [MediaWiki edits](https://www.mediawiki.org/wiki/API:Edit)
already support page creation and updates; do not build a second write API.

`action=eqlmetadata` remains a bounded read-only POST. Its response adds a
documentation URL without removing existing fields. `action=eozobservations`
is a distinct, authenticated data-only POST. It does not edit wiki pages, infer
drop rates or supply an encounter denominator.

## Content licensing and service access

[EQLWiki:Copyrights](https://eqlwiki.com/EQLWiki:Copyrights) sets the default
for new original wiki contributions from the December 24, 2026 notice onward.
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) permits
noncommercial reuse with attribution and ShareAlike. Earlier grants, including
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), remain in
effect. Check the history and source notices for mixed pages and exports.
Contributors separately allow EQLWiki to host and display their work alongside
ads while access remains free. That permission applies only to EQLWiki.

## App keys and signed lookups

External callers using the Action API without a named session must present a
key starting **December 31, 2026 at 17:00 UTC** (noon Eastern). During the
grace period an unkeyed call still works. Use the HTTPS header
`X-EQL-App-Key` and check `X-EQL-App-Key-Status: accepted`. The cutoff in
`AppKeyHook` is absolute. Afterward an absent, invalid or revoked key returns
403 with `eql-key-required` for covered requests. A registry outage during
verification returns 503. Avoid retry loops. Normal account authorization,
the scoped login and siteinfo handshake, same-origin wiki clients and internal
requests remain independent. Browser metadata is a compatibility signal and
can be imitated by non-browser clients. Keep access controls on private data
and independent scraper defenses in place.

Sign in at [Special:ApiKeys](https://eqlwiki.com/Special:ApiKeys) to create,
rotate and revoke keys. A named unblocked account with the private-info right
can generate 20 credentials per rolling day and hold 10 active keys. Names
are unique per account and app among active keys. The private registry stores
the issuing account ID and name, app and key names and a SHA-256 verifier for
a random 256-bit secret. The response shows the secret once. A key holder
cannot act as the creator. Distribute no shared secret in a client. See
[OWASP API key guidance](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html#api-keys).

The issuer sees their own records. Only `eql-manage-app-keys` holders can
use the all-apps view and revoke other keys. Approximate counts use a private
24-hour ring per key. A busy lock drops a sample. Processing stops before the
counter for requests that fail earlier MediaWiki checks. This view does not
measure wall time or identify an individual using a copied key.

Eye of Zomm 1.1.5 signs fixed-origin lookups with a per-profile P-256 key.
`AppDevice` validates the method, URL, body digest, timestamp and nonce. A
valid signature permits only the supported public GET query shapes without
an app key. The existing session and CSRF rules govern submissions. Signed
URL-encoded posts from a named session also contribute to the profile totals.
Multipart uploads retain the ordinary MediaWiki flow. The administrative
report groups signed calls by a random profile fingerprint. On authenticated
calls the verified session supplies a numeric user ID. Administrators see
per-account counts and links to current, visible user talk pages. Guest calls
stay separate even on shared profiles. The report stores no IP addresses,
hardware identifiers or query text. It cannot prove official
binary provenance. Reinstalling or copying a profile can change the counts.
Nonce and time records share the private report database. Reports show 24
hours. Older rows are pruned in bounded batches as new calls arrive.

### Installation and recovery

Run `php ops/test-app-keys.php` (synthetic local OpenSSL and PDO SQLite).
With the owner-approved release installed, create a new owner-only directory
outside any web root on local storage. From the wiki root, initialize it once.

```sh
umask 077
mkdir -m 700 "$HOME/eql-app-keys"
php -r 'require "extensions/EQLClientData/includes/AppKeyRegistry.php"; EQLClientData\AppKeyRegistry::install($argv[1]);' "$HOME/eql-app-keys"
```

Back up the current ignored settings privately under the deployment lock.
Apply the two reviewed lines following the EQLClientData registration in
`LocalSettings.example.php` to the appropriate private settings. Keep a
separate registry for every environment. The empty default disables the hook.
Verify the hash, syntax, anonymous health check, sign-in redirect and exact
response headers. Test issuance, isolation, signed reads, expiry and revocation
in a synthetic wiki. Never submit live edits to test this feature. To roll
back, remove only the added private settings under the same lock and retain
the private registry. The public API documentation is a separate database
publication with a reviewed revision and a fresh private backup.

## Source and authentication

The active extension is `extensions/EQLClientData/`, registered by the actual
environment configuration. Version 1.2.0 source introduces `ApiObservations`,
`ObservationPayload`, `ObservationRepository`, schema hooks and three own tables.
Collection is **disabled by default**. Source deployment alone neither installs
the tables nor enables collection or publishes API_Documentation.

The module requires a named, unblocked account, the ordinary
`eoz-submit-observations` right (granted to the user group), confirmed email by
default, POST and a CSRF token. Actor identity is acquired on the server from the
authenticated user; submitted actor/account fields are rejected. Optional public
character attribution requires explicit consent, described below. Clients
also send `assert=user` and `assertuser` in the same cookie session. There is no
shared bot credential. Query current login requests and module parameters; the
read-only baseline on 2026-10-24 exposed login/clientlogin/edit/upload and normal
password/remember-me requests. This is not a successful real-account login test.
Scoped bot passwords can request the separate `eozobservations` grant; this grants
only the observation right, never article editing or elevated wiki permissions.

## Sharing from another local tool

`Special:DropDatabase` includes a collapsed **Share observations from another
tool** guide. It shows the current wiki's API endpoint, a copyable synthetic
schema-1 event batch, request limits, authentication/retry steps and links to the
full public documentation and tracked event/storage schemas. It does not submit
the example or introduce another upload endpoint.

Other tools convert their own recorded events to the existing
`action=eozobservations` contract below. Aggregate counts cannot be expanded into
invented events or treated as per-kill drop chances. Named-account attribution,
confirmed-email/block rules, CSRF, assertions and stable event/batch identities
apply to normal login and scoped bot passwords alike. The wiki derives the
contributor identity; clients do not send actor/account fields.

## Observation schema 1 and backlog delivery

Form parameters include `action=eozobservations`, `operation=status|submit|supplement`, CSRF
`token`, account assertions and `format=json&formatversion=2`. Status returns
`{eozobservations:{schemaVersion:1,enabled,available,account:{id,name},limits}}`.
Disabled status avoids database access. It never accepts an observation.

Submit adds `batch`, a JSON object with `schemaVersion:1`, `batchId`,
`clientVersion` and 1–100 `events`. The UTF-8 batch limit is 262144 bytes; a
normalized event is limited to 4096 bytes. Batch/event identifiers match
`[A-Za-z0-9_-]{8,120}`. Unknown envelope/event fields reject. Events permit only:

`id`, `kind`, `observedAt`, `server`, `zone`, `zoneTitle`, `npc`, `npcTitle`,
`item`, `itemTitle`, `quantity`, `tier`, `instance`, `sourceKind`, `sourceToken`,
`sessionToken`, `sequence`, `catalogVersion`, and optional `characterName`.

`limits.optionalEventFields:["characterName"]` advertises optional public
character attribution. Clients must omit this field unless the contributor opted
in and explicitly configured their character identity. Never silently publish a
log-derived name or wiki account. Names are 1–120 Unicode characters excluding
controls, paths and URLs. Absence remains absence during normalization, preserving
historical event hashes. Do not retrofit names onto old records or rewrite frozen
batches. Character names are self-reported, not proof of account ownership.

The per-request limits are not a backlog limit. Send further bounded batches,
newest observed timestamps first, until the pending queue is empty. Complete an
already prepared immutable batch before selecting new records. Login inside EoZ
is required; website login is a different session. Timeouts preserve the exact
batch for idempotent retry, and disabled collection must remain opted out.

- Kills require npc, no item, quantity 1 and sourceKind `kill-line`.
- Loot requires item and quantity 1–1000; npc/zone may be unknown. Source kinds
  are `explicit-corpse`, `explicit-source`, `recent-kill`, `encounter-target`
  and `unknown`. Attributed source kinds require npc. Inference remains visible.
- Instance is normal/raid/unknown; nullable tier is an integer 0–10. Canonical
  optional titles are main namespace only, without markup. Text/identifier caps
  are specified by the validator and public page, not a free-form log archive.
- UTC observedAt permits seconds or three fractional digits and no more than
  five minutes of future drift. Old offline data has no arbitrary past expiry.
  Store observedAt and server receivedAt separately. Apart from explicitly opted-in
  character attribution, no player names, raw chat,
  paths, coordinates, screenshots or credentials belong in these records.

The inner receipt has schemaVersion, batchId, server-derived account, accepted,
duplicates and conflicts arrays of IDs, rejected `[{id,code}]`, receivedAt and
limits. A valid input ID appears in exactly one partition. Invalid ID can be
reported as null; clients validate IDs before submitting. A repeated actor/event
ID with identical canonical normalized payload is duplicate; a changed payload
is conflict. Exact batch replay changes accepted IDs to duplicates, without
re-insertion. Reusing a batch ID for changed content is `eoz-batch-conflict`.

Clients acknowledge only accepted/duplicate IDs after verifying exhaustive,
disjoint partitions and exact batch/account identity. Preserve pending data on
timeouts, disabled/schema/capacity/rate errors, conflicts or malformed receipts.
There is no page-edit transaction across events and articles.

### Adding missing details

Submit eligible kills and loot right away, even if some context is missing.
Older clients can keep sending exactly the same schema-1 batches and retries.

1. POST the existing `operation=status` in the authenticated session.
   `status` is a form parameter value. The **new response field** is
   `eozobservations.limits.supplementFields`. Require `enabled` and `available`.
   If the list is absent, use only the original operations. Never assume a
   particular deployment supports follow-ups.
2. Use `operation=submit` for the original batch. Keep a stable unique event
   ID per actual observation. Send `instance: "unknown"` when needed and
   omit unknown optional fields. Wait for an accepted or duplicate receipt.
3. POST `operation=supplement` with the same session, CSRF token, assertions
   and schema-1 envelope. Use a **new batch ID** and the **original event IDs**.
   Include only the missing fields advertised for this account. Never resend
   changed originals via submit. A timeout retries the identical operation,
   batch ID and payload.

An example status response can include
`"supplementFields":["instance","zone","npc","tier","server"]` inside `limits`.
The following two JSON values are for the `batch` form field of successive
requests. All values are synthetic.

**First request with `operation=submit`**

```json
{"schemaVersion":1,"batchId":"facts_0001","clientVersion":"Example/1.0","events":[
  {"id":"kill_0001","kind":"kill","observedAt":"2026-10-24T10:00:00Z","npc":"Example guardian","instance":"unknown"},
  {"id":"loot_0001","kind":"loot","observedAt":"2026-10-24T10:00:05Z","npc":"Example guardian","item":"Example blade","sourceKind":"explicit-corpse","quantity":2}
]}
```

**Later request with `operation=supplement`**

```json
{"schemaVersion":1,"batchId":"details_0001","clientVersion":"Example/1.0","events":[
  {"id":"kill_0001","zone":"Example valley","instance":"normal"},
  {"id":"loot_0001","zone":"Example valley","instance":"normal","tier":0}
]}
```

The result is still one kill and one loot report for two items. A later
batch can add the server. An explicit corpse report without a zone becomes
eligible when the missing zone arrives. Supplying an NPC name preserves the
original source evidence. A guess can never become an explicit corpse drop.

| Field | Allowed when missing |
| --- | --- |
| `instance` | Replace `unknown` with `normal` or `raid` |
| `zone`, `npc` | Up to 230 characters when both raw name and title are absent |
| `tier` | Loot only, integer 0–10. Zero is a known tier |
| `server` | Up to 80 characters |

The original item, timestamp, quantity, provenance, titles and character
credit stay fixed. Send no identities, chat, paths or log lines. The same
batch size, hourly budget and receipt partitions apply. `accepted` means new
details were stored, `duplicates` means every supplied field already matched,
and `conflicts` means the entire event amendment was skipped because at least
one known value disagreed. Invalid fields are rejected per event. An absent
event and another actor's event both return `unknown-event`. Keep unresolved
details for review. Never treat a supplement receipt as an additional kill or
drop, or as proof of an article edit.

#### Activation and rollback

The optional [details table](../extensions/EQLClientData/sql/mysql/observation-details.sql)
is separate from the original three tables. Source deployment leaves existing
installations in legacy mode. After a private backup and review, validate the
new readers, writer and matching private projection repair helper on staging.
Under the host maintenance lock with ingestion paused, deploy all readers and
writers before separately installing the single table with the site's table
prefix. Verify authenticated status, retries and scoped counts with approved
test events. Production schema and configuration changes require owner approval.
The guarded `API_Documentation` publisher is separate. Do not publish the
tracked source over an unreviewed page revision.

For the details table, place the matching private installer and SQL outside
the served root with their relative paths intact. The installer is excluded
from application releases. Review the exact target database and SHA256 for
`observation-details.sql`. With collection disabled, the following command
is a dry run.

```text
php maintenance/run.php /PRIVATE_BUNDLE/ops/install-eoz-observations.php --details --expected-db EXACT_DB --expected-sha256 REVIEWED_DETAILS_HASH
```

After review, use the same command with `--apply --backup FRESH_PRIVATE_FILE`.
The helper requires all three existing base tables and the state row. It
creates only the absent details table under the normal installer lock.
The private receipt records the pre-install state. Keep the separate database
backup. Inspect the primary key and columns before enabling collection.
Omitting `--details` keeps the original three-table installer behavior.

If rollback is needed after supplements have been accepted, pause ingestion,
preserve the detail table, receipts and original observations together, and
keep detail-aware readers and rebuild tools in service. Older readers ignore
the overlay. Reconcile summaries before restoring writes. The schema-1 submit
path does not need a backfill or a desktop upgrade.

## Storage, quotas and retention

MySQL/MariaDB tables are `eql_eoz_state`, `eql_eoz_batches` and
`eql_eoz_observations`. A locked single state row serializes quotas and actor/event
deduplication; all event/receipt/counter writes occur in one transaction. Separate
unique actor/key indexes prevent cross-account or retry overwrites. Raw records
and contributor identities remain private. Version 1.3 adds the aggregate-only
browser and read API described below.

Default pacing is 120 new batches/account/hour. There is no default lifetime
entry or batch-receipt quota: `EQLClientDataObservationMaxEvents`,
`ActorMaxEvents`, `MaxBatches` and `ActorMaxBatches` are zero (unlimited).
Operators can still configure positive emergency capacity bounds; a positive
bound rejects explicitly and never evicts saved data. Exact retries do not consume
another receipt. The rate window and small requests protect normal wiki traffic
while the client continues automatically after backoff. No automatic expiry,
drop-probability calculation or destructive compaction is implemented. Operators must review
capacity/retention before changing quotas or removing data; preserve receipts
for retry semantics. Multiple accounts can report the same real encounter.

## Browsing observed loot (1.5, read schema 2)

`Special:DropDatabase` browses existing accepted observations without changing
articles or installing tables. Its Zone, NPC and Item fields match any part of
the respective name, ignoring case; for example, Item `flask` matches `Water
Flask`. Filled fields combine with AND. General Search spans zone/NPC/item,
Instance stays exact, and results have 50 aggregate entries per page.
The read-only GET API `action=eqldrops&format=json` exposes the same projection,
with optional `zone`, `npc`, `item`, `instance`, `q`, `offset` and
`limit` (1–500). Source filters use exact reported/canonical title identities.
An exact item filter accepts either the base name or its ranked form.
Direct local item redirects are resolved when observations are classified.
Mana Robe and Manna Robe retain the observed spelling even if a client
supplied a different wiki title. NPC pool rows may include `itemAliases`
for matching authored links. For Sebilis, send the original entry text in
`zone` and the page name Old Sebilis in `zoneTitle`. The browser and API
display Old Sebilis and expose optional `difficulty` (Solo or Group)
separately from `instance`. A base-zone query includes every difficulty.
Use the full label with its suffix for a single difficulty. The scope
denominator is specific to zone, difficulty, NPC and instance.
Both `item=Ring` and `item=Ring%20%2B4` return the complete
Ring group. General search matches the displayed base name. These title
claims are not an editorial verification of the reports.
The browser uses the repository's `searchSummary()` path, and scoped HTTP API
requests use exact `getSummary()` identity filters. These two reads share the
same full source denominator and snapshot/history rules. Browser search treats
`%`, `_` and quotes literally rather than as query syntax.

For a single NPC's combined loot list, send `pool=npc` with its exact `npc`
title. This mode returns one count per item across all reported zones,
difficulties and instances, with that NPC's total eligible reports as the
denominator before paging. Use `offset` and `limit` to page the results. The
existing scoped summary supplies submission history.

Each pooled row can include `lootSet`, the title of a public equipment set
or Classic treasure page that explicitly lists the item. This optional display
hint can appear for a single item on one page. The overlay decides whether to
group it after loading the other pages. Clients must keep the individual report
counts and cannot infer that the NPC drops every member of the set. The scoped
summary and submission history do not use this field.

Only explicit-corpse loot with a zone, NPC and item qualifies. Provider wording
can describe merchants; recent-kill/target inference and unknown sources are
excluded. Capability-message pseudo-zones (`a/an area where…`) are excluded
from both raw zone and zone-title claims without rewriting stored observations
or guessing the missing zone. A source/item entry appears with its first eligible
accepted event. An ingestion replay contributes no new event. Each row groups
all servers and item tiers within the same zone, NPC and instance. A terminal
numeric rank such as `+0`, `+2` or `+10 (Exaltation)` is removed from the
canonical item title or, if absent, its reported name. This includes items
observed exclusively at higher ranks. Counts and quantities sum across ranks.
Contributors are counted once across the group. One history spans all ranks.
Contributor counts do not establish independent encounters.
No actor, event, batch, source or session identifiers leave the projection.

`reportShare` is the item's percentage of all eligible loot-event reports for
the same zone/NPC/instance. The denominator includes every server and tier and
single-report items. It counts reports, not item
quantity or kills. The logs lack complete corpse coverage, zero-drop encounters
and shared encounter IDs, so this is **not drop chance**. `reports`, `quantity`,
`contributors` and `totalReports` are separate API fields. The browser shows
Times reported and moves item quantity into the expanded submission history.
The database browser and API retain numeric percentages from the first report.
The NPC display has a separate ten-report percentage floor described below.

Each aggregate has an opaque `entryId`; the response carries a `snapshot` token.
GET `action=eqldrops&detail=ENTRY&snapshot=TOKEN&offset=0&limit=25` returns
one bounded history page (maximum 50 rows). Only currently published groups can
be expanded, including entries with one eligible report; entries outside the
summary's public membership and stale snapshots are refused. Details
contain only observed time, server-received submission time, quantity,
explicit-corpse category and an optional consented character name. Historical
names are null and shown as Not provided; wiki account names are never inferred.
The browser loads history on expansion with a normal history-page fallback.

With the separately installed and reconciled cumulative schema, `historyMode`
is `cumulative`, `cumulativeStatus` is `ready`, `windowed` is false and
`windowLimit` is null. Persistent aggregate tables include all eligible accepted
history without a lifetime entry cutoff. Raw observations and receipt hashes
remain unchanged. Public reads group stored entries before applying the page
limit. Submission reads use indexed records and bounded pages. Offset traversal is linear
within the matching index; it is not keyset paging. Page size and native-integer
offsets remain bounded; out-of-range offsets skip the SQL page query. Normalized
public filters allow 256 codepoints so first-letter case expansion of a valid
230-codepoint input stays exactly filterable. Ingestion's 230-input limit and
legacy hashes are unchanged.

Summary `snapshot` and detail requests retain read schema 2. The shared WAN cache
stores at most 500 displayed entries' count/revision boundaries per snapshot for
five minutes. Groups spanning physical names also store a scope key and base
item, with no per-submission member list. It must persist across PHP
requests. Cache write failure returns `detailsAvailable:false` with usable counts;
the browser disables history links. An evicted/expired snapshot returns
`eqldrops-detail-stale`. New accepted rows do not change an open snapshot's history.
The recent-window read cache includes the publication minimum, so an old
minimum-two cache cannot hide first reports after a source update. New snapshot
tokens include that minimum. Existing cumulative history manifests retain their
namespace and remain usable until normal expiry; a refreshed recent-window
snapshot can require the usual stale-token reload.

Before installation and while backfill is incomplete, `historyMode` remains
`recent-window`; `cumulativeStatus` is `not-installed` or `backfilling`. This
fallback reads at most 100,000 most recently received loot candidates in 500-row
chunks and uses the existing five-minute bounded member lookup. `windowed`
and the browser warning disclose excluded older candidates. Partial derived
totals are never presented as cumulative. Absence of the original observation
schema returns `available:false`; reads never install tables. See the
[separate schema/backfill/rollback contract](CUMULATIVE_DROPS.md). Source-only
deployment does not activate cumulative storage or publish public documentation.

On EQLImmersive NPC articles using `.eql-mobpage`, the conditional ResourceLoader
module annotates manual item links with grey percentages and appends unmatched
items in grey. Matching uses the same-origin link destination, including links
generated by item transclusions, independently of display labels or rarity notes
such as `[[Item Link]] (Common)`. Internal title case stays exact; underscores and
the wiki's first letter are normalized. Each NPC has one observed loot pool
in its loot list. An unmatched base item appears from its first eligible report,
subject to the display filters below.
An explicit authored loot-rate annotation takes precedence at every sample size.
Ambiguous legacy blocks containing several percentages are preserved whole.
When no authored rate exists, a grey percentage appears only after at least ten
reports of that item for the exact NPC across all its recorded contexts. Below
ten, the list shows the item names and any authored rarity and rate.
All eligible reports remain in the denominator, including items below the floor.
The NPC presentation shows item name, an eligible grey percentage and optional
rarity, with no share-explanation disclosure or extra
database link in the loot table. Authored rate text, including `.ddb`
annotations, remains visible; inline item stat cards are hidden. Native hover
data and original article/template source remain intact. A failed read leaves
the manual list usable. The registered `BeforePageDisplay` hook loads `ext.eqlDropDatabase` only
for EQLImmersive main-namespace pages containing the native NPC markup. Normal
application deployment activates this display; no database-page JavaScript or
template publication, setting, schema or backfill is required.

Authors can use one plain item name or ordinary wikilink per bullet/line, with
optional rarity such as `* Test Blade (Common)` or
`* [[Canonical Blade|My label]] (Rare)`. Special spans, `.ddb` annotations and
item transclusions are unnecessary. The overlay matches whole plain names
or explicit link destinations, preserves authored labels/rarity/notes and lets
manual entries replace matching generated rows. Plain-name linking and display
deduplication do not create an editorial relationship or prove page existence;
ordinary wikilinks retain the native reciprocal-source contract.

The [NPC loot display](NPC_RECORDED_LOOT.md#observed-loot-display) hides
positive rank variants, Motes and Potential upgrades. Two distinct observed
base items from the same armor set, weapon set or Classic treasure tier qualify
for one link in place of generated rows. The link has no combined percentage.
Set links are specific to NPC cards. Database listings retain individual base
items. Stored events, article source and report-share denominators stay intact.

Checks: `php ops/test-drop-cumulative.php` exercises more than 100,000 legacy
records, exact cumulative counters, resumable/late-ID backfill, atomic ingestion,
Unicode title expansion, privacy and revision-bound paging. The optional fixed
loopback MariaDB fixture checks actual InnoDB DDL and repeatable-read behavior;
it is separate from a real wiki or host activation. `php ops/test-drop-database.php` exercises synthetic aggregates,
privacy, thresholds, denominators, pagination, caching and bounded reads.
`php ops/test-drop-integration.php` validates the rendered collapsed guide and
its synthetic JSON against the actual event validator. Browser field-search
fixtures cover mixed case, Unicode and literal wildcard/quote handling while
checking that exact API filters and report denominators stay unchanged.
`node ops/test-drop-browser.cjs` checks lazy expansion, timestamps, optional names,
pagination and failures. `node ops/test-drop-overlay.cjs` (jsdom) exercises actual renderer matching,
notes, append behavior, source scopes and failures. These do not establish live
authentication or uploads. Verify real article integration separately on staging.

### Downloading observed loot by NPC

Use the [live Trakanon example](https://eqlwiki.com/api.php?action=eqldrops&format=json&formatversion=2&pool=npc&npc=Trakanon&limit=500&origin=*)
to read the individual items that feed the grey loot display. Replace `npc`
with the exact, URL-encoded NPC name. For a public browser request use
`origin=*` without credentials. Check `eqldrops.available`, read
`eqldrops.rows`, and advance `offset` by the page length while
`eqldrops.hasMore` is true. `formatversion=2` returns JSON booleans.
Omit `pool=npc` for separate zone and instance rows. The page's wikitext
alone does not contain this overlay.

For offline use, fetch the [GitHub manifest](https://raw.githubusercontent.com/Maergoth/EQL-EOZ/dataset/manifest.json),
verify the compressed pack's byte length and SHA-256, then gunzip and parse
the JSON. Full schema-3 packs with `meta.observedDropsVersion === 1` contain
`observedDrops`, keyed by exact NPC name. A missing version means the
dataset predates this field or is a limited build. Each NPC maps to a list
of scopes with `zone`, `instance`, optional `difficulty`, `totalReports`
and `items`. Each item has `item` (base name), `reports` and `quantity`.
`meta.counts.observedDrops` counts item rows across scopes.

```js
function reportedLoot(pack, npc) {
  if (pack.meta.observedDropsVersion !== 1) throw new Error('Refresh the dataset');
  const scopes = Object.hasOwn(pack.observedDrops, npc) ? pack.observedDrops[npc] : [];
  const items = new Map();
  let totalReports = 0;
  for (const scope of scopes) {
    totalReports += scope.totalReports;
    for (const row of scope.items) {
      const sum = items.get(row.item) ?? { item: row.item, reports: 0, quantity: 0 };
      sum.reports += row.reports;
      sum.quantity += row.quantity;
      items.set(row.item, sum);
    }
  }
  return { totalReports, items: [...items.values()] };
}
```

The table preserves single reports, set members, motes and items without
wiki articles. The wiki hides motes, groups sets, and gives authored loot
precedence when rendering. To show both kinds of evidence, also match
`items[].dropSources[].name` against the NPC, retain the authored item on
overlap and attach its observed counts. A report share uses the report total
once per scope. Kill counts and per-kill probabilities are unknown.

## Separate, narrow activation

1. Review/deploy exact extension source through staging, then scoped production
   promotion. Confirm API health/active registration and keep collection false.
   Follow PROJECT shared deployment lock and data-refresh exclusions.
2. Review the fixed `extensions/EQLClientData/sql/mysql/observations.sql` hash.
   Run `php maintenance/run.php ./ops/install-eoz-observations.php --expected-db
   EXACT_DB --expected-sha256 REVIEWED_SHA` in the intended configured wiki.
   Dry-run is the default. It refuses a wrong database, enabled collection,
   unsupported dialect or partial existing tables.
3. Only after review, repeat with `--apply --backup FRESH_PRIVATE_FILE`. The
   receipt is created exclusively, verified and mode 0600 outside the served root
   (or in blocked `.local`). A DB advisory lock prevents concurrent installers.
   Only three absent tables are created; never run a blind core update, DROP,
   ALTER or counter reset. MySQL DDL can partially commit on failure: retain the
   receipt, keep collection disabled and inspect; do not auto-retry a partial set.
4. Existing tables are never rewritten. Review their full DDL/indexes/counters
   against the SQL source before enabling; the helper checks required fields
   and state presence but is not a full structural migration engine.
5. Separately activate the reviewed collection flag/quotas in ignored environment
   configuration. Confirm authenticated status. Real observation writes require
   explicit activation acceptance, not a routine smoke test under the owner.
   The owner-approved `test-eoz-observations-staging.php` is hard-bound to
   `https://test.eqlwiki.com` plus an exact database and existing operator. Its
   explicit `--transaction-test` runs real repository accept/replay/conflict checks
   inside a cancelable outer transaction, always rolls back, then verifies all
   three table counts/counters and absence of its temporary ID. This is separate
   from a real authenticated HTTP login test and must never run on production.
6. Publish the reviewed public page with `sync-api-documentation.php`, current
   `--expected-page REV` (0=create only), dry-run, then explicit `--apply` plus a
   fresh verified private backup. PageUpdater uses compare-and-swap and preserves
   the recovery receipt. Git deployment does not publish this database page.

The ordinary schema hook supports future deliberately invoked MediaWiki updates
on MySQL; other dialects skip this optional feature. This does not authorize
running all core/extension migrations as a feature test.

## Focused verification

`php ops/test-eoz-observations.php` exercises pure validation, transactional
repository rollback/dedup/quotas and API authorization with synthetic doubles.
It does not create a database, account or real authenticated HTTP session. Lint
the new PHP/JSON and run the existing metadata/skin checks for touched contracts.
The desktop independently tests named-session transport, exhaustive receipt
validation, unknown-write retries and persistent outbox semantics.

The optional case-sensitive Itempage field `Neg=yes` maps to the rich item
boolean `amplifyNegatives: true`. Omitted, blank and `no` use the default
reduction. Preserve authored fields on unrelated edits. +11 Amplification
belongs to an individual preview or observation. Never infer it from a rank,
an Augmented label or the sign of a stat.

For article drafts, preserve current Help blueprint revisions, canonical identity,
normal/raid selection, item onlyinclude and guarded per-page partial retry.
Monster locations keep the wiki/log convention **Y, X, Z**, not internal viewer
world X,Y,Z. Unknown fields stay unknown; do not fabricate narrative or classes.
Real screenshots are explicit user-selected PNGs with reviewed caption/license,
unique file names, SHA/account reconciliation, then dependent article edits.
Refer to [the official upload API](https://www.mediawiki.org/wiki/API:Upload).
