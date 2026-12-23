#!/usr/bin/env bash
# Local disposable packs, no MediaWiki calls, credentials or network.
set -Eeuo pipefail
umask 077
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
export EQL_EOZ_PRIVATE="$work/private" EQL_WIKI_ROOT="$ROOT"
mkdir "$work/private"
ch="$work/private/eoz-channel"
stage="$work/private/eoz-dataset"
channel(){ php "$ROOT/ops/host-bin/eoz-channel.php" "$1"; }
pack(){ bash "$ROOT/ops/host-bin/eoz-publish-dataset.sh" "$work/input" "$stage" >/dev/null; }
channel init
test "$(cat "$ch/mode")" = open
printf '{"meta":{"schemaVersion":3},"items":[1]}' > "$work/input"
pack
channel prepare
test ! -e "$ch/manifest.json"
channel activate
channel check
first="$(sha256sum "$ch/manifest.json")"
cp "$stage/eqlwiki-eye-of-zomm-data.json.gz" "$work/old.gz"
php -r '
require getenv("EQL_WIKI_ROOT")."/extensions/EQLClientData/includes/DatasetStore.php";
$store = new EQLClientData\DatasetStore($argv[1]);
$m = $store->manifest();
if (file_get_contents($store->path($m)) !== file_get_contents($argv[2])) exit(1);
foreach([1,2] as $i) $store->record(["app"=>"Fixture","credential"=>"Key 1","account"=>12],"download",$m["version"],$m["bytes"]);
$row=$store->summary()[0];
if ($row["requests"]!==2 || $row["bytes"]!==2*$m["bytes"]) exit(1);
' "$ch" "$work/old.gz"
printf '{"meta":{"schemaVersion":3},"items":[2]}' > "$work/input"
pack
channel prepare
# A failed legacy push leaves the visible version alone.
test "$first" = "$(sha256sum "$ch/manifest.json")"
echo corrupt >> "$stage/eqlwiki-eye-of-zomm-data.json.gz"
if channel prepare >/dev/null 2>&1; then exit 1; fi
test "$first" = "$(sha256sum "$ch/manifest.json")"
pack
channel prepare
channel activate
channel check
test "$first" != "$(sha256sum "$ch/manifest.json")"
test "${first%% *}" = "$(sha256sum "$ch/previous.json" | cut -d' ' -f1)"
echo restricted > "$ch/mode"
channel check | grep -q '^restricted '
sed -i 's/"signature":"/"signature":"X/' "$ch/manifest.json"
if channel check >/dev/null 2>&1; then exit 1; fi
echo 'Synthetic signed dataset checks passed.'
