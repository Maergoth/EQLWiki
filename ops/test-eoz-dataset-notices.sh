#!/usr/bin/env bash
# Run the real public sync against an isolated bare repository. No network.
set -Eeuo pipefail
umask 077
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
export EQL_WIKI_ROOT="$work/wiki" EQL_EOZ_PRIVATE="$work/private"
export EQL_EOZ_GITHUB_REMOTE="$work/remote.git" EQL_EOZ_DATA_BRANCH=dataset
export EQL_EOZ_DEPLOY_KEY="$work/unused-key" EQL_PHP_BIN="$(command -v php)"
export GIT_ALLOW_PROTOCOL=file
mkdir -p "$EQL_WIKI_ROOT/skins/EQLImmersive/includes"
cp "$root/CLAUDE.md" "$root/robots.php" "$EQL_WIKI_ROOT/"
cp "$root/skins/EQLImmersive/includes/SeoConfig.php" "$EQL_WIKI_ROOT/skins/EQLImmersive/includes/"
touch "$EQL_EOZ_DEPLOY_KEY"
git init -q --bare "$EQL_EOZ_GITHUB_REMOTE"
stage="$work/stage"
printf '%s\n' '{"meta":{"schemaVersion":3},"items":["Example"]}' > "$work/input"
bash "$root/ops/host-bin/eoz-publish-dataset.sh" "$work/input" "$stage" >/dev/null
printf 'private fixture' > "$stage/extra.txt"
printf 'stale notice' > "$stage/CLAUDE.md"
printf 'stale notice' > "$stage/robots.txt"

sync_dataset() { bash "$root/ops/host-bin/eoz-sync-github.sh" "$stage"; }
dataset_git() { git --git-dir="$EQL_EOZ_GITHUB_REMOTE" "$@"; }
sync_dataset
pack=eqlwiki-eye-of-zomm-data.json.gz
diff -u <(printf '%s\n' CLAUDE.md "$pack" manifest.json robots.txt) <(dataset_git ls-tree --name-only dataset)
for file in manifest.json "$pack"; do
  dataset_git show "dataset:$file" | cmp - "$stage/$file"
done
dataset_git show dataset:CLAUDE.md | cmp - "$root/CLAUDE.md"
HTTP_HOST=eqlwiki.com "$EQL_PHP_BIN" "$root/robots.php" > "$work/expected"
dataset_git show dataset:robots.txt | cmp - "$work/expected"

previous="$(dataset_git rev-parse dataset)"
reject_publication() {
  if sync_dataset >/dev/null 2>&1; then echo 'Published incomplete notices' >&2; exit 1; fi
  test "$(dataset_git rev-parse dataset)" = "$previous"
}
mv "$EQL_WIKI_ROOT/CLAUDE.md" "$work/saved.md"
reject_publication
ln -s "$work/saved.md" "$EQL_WIKI_ROOT/CLAUDE.md"
reject_publication
mv -f "$work/saved.md" "$EQL_WIKI_ROOT/CLAUDE.md"
printf 'User-agent: *\nDisallow: /\n' > "$EQL_WIKI_ROOT/robots.php"
reject_publication
echo 'Public dataset contains only the unchanged pair and both current notices.'
