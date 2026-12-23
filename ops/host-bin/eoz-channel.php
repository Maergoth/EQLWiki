<?php
// Install outside public_html. Run under eoz-pack.lock. Production never exposes staged files.
declare(strict_types=1);

use EQLClientData\DatasetStore;

if (PHP_SAPI !== 'cli' || $argc !== 2) { exit(2); }
umask(0077);
$home = getenv('HOME');
$private = getenv('EQL_EOZ_PRIVATE') ?: "$home/private-cache/mediawiki";
$root = getenv('EQL_WIKI_ROOT') ?: "$home/public_html";
require_once "$root/extensions/EQLClientData/includes/DatasetStore.php";
$dir = "$private/eoz-channel";
$stage = "$private/eoz-dataset";
$key = "$private/eoz-pack-signing.pem";
function checkChannel(bool $ok): void {
    if (!$ok) throw new RuntimeException('Dataset channel verification failed');
}
function replaceChannelFile(string $target, string $bytes): void {
    $tmp = $target . '.' . bin2hex(random_bytes(8)) . '.tmp';
    try {
        checkChannel(file_put_contents($tmp, $bytes) === strlen($bytes) && chmod($tmp, 0600) && rename($tmp, $target));
    } finally {
        if (is_file($tmp)) unlink($tmp);
    }
}
if ($argv[1] === 'init') {
    checkChannel(!file_exists($dir) && !file_exists($key) && !is_link($dir) && !is_link($key));
    checkChannel(mkdir($dir,0700));
    $pair = openssl_pkey_new(['private_key_type'=>OPENSSL_KEYTYPE_EC, 'curve_name'=>'prime256v1']);
    checkChannel((bool)$pair && openssl_pkey_export($pair, $pem));
    replaceChannelFile($key, $pem);
    replaceChannelFile("$dir/dataset.pub", openssl_pkey_get_details($pair)['key']);
    $db = new PDO("sqlite:$dir/usage.sqlite");
    $db->exec('CREATE TABLE activity(hour INTEGER NOT NULL, account INTEGER NOT NULL,
        app TEXT NOT NULL, credential TEXT NOT NULL, version TEXT NOT NULL, kind TEXT NOT NULL,
        requests INTEGER NOT NULL, bytes INTEGER NOT NULL, last INTEGER NOT NULL,
        PRIMARY KEY(hour,account,app,credential,version,kind)) WITHOUT ROWID');
    replaceChannelFile("$dir/mode", "open\n");
    exit;
}
$store = new DatasetStore($dir);
if ($argv[1] === 'check') {
    $m = $store->manifest();
    checkChannel(hash_file('sha256', $store->path($m)) === $m['sha256']);
    echo $store->mode . ' ' . $m['version'] . ' ' . $m['bytes'] . "\n";
    exit;
}
if ($argv[1] === 'prepare') {
    checkChannel(!is_link($key) && (fileperms($key) & 0077) === 0);
    $m = json_decode(file_get_contents("$stage/manifest.json"),true,8,JSON_THROW_ON_ERROR);
    $m = array_intersect_key($m, array_flip(['schemaVersion','product','version','generatedAt','pack','encoding','sha256','bytes','source']));
    $message = DatasetStore::message($m);
    $pack = "$stage/" . DatasetStore::PACK;
    checkChannel(is_file($pack) && !is_link($pack) && filesize($pack) === $m['bytes'] &&
        hash_file('sha256',$pack) === $m['sha256']);
    $target = $store->path($m);
    if (!file_exists($target)) replaceChannelFile($target, file_get_contents($pack));
    checkChannel(!is_link($target) && hash_file('sha256',$target) === $m['sha256']);
    checkChannel(openssl_sign($message, $sig, file_get_contents($key), OPENSSL_ALGO_SHA256));
    checkChannel(openssl_verify($message, $sig, file_get_contents("$dir/dataset.pub"), OPENSSL_ALGO_SHA256) === 1);
    $m['signature'] = base64_encode($sig);
    replaceChannelFile("$dir/next.json", json_encode($m,JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR) . "\n");
    exit;
}
if ($argv[1] !== 'activate') exit(2);
$m = json_decode(file_get_contents("$dir/next.json"),true,8,JSON_THROW_ON_ERROR);
$source = json_decode(file_get_contents("$stage/manifest.json"),true,8,JSON_THROW_ON_ERROR);
checkChannel(DatasetStore::message($m) === DatasetStore::message($source) &&
    openssl_verify(DatasetStore::message($m), base64_decode($m['signature'],true),
        file_get_contents("$dir/dataset.pub"), OPENSSL_ALGO_SHA256) === 1 &&
    hash_file('sha256',$store->path($m)) === $m['sha256']);
if (is_file("$dir/manifest.json")) replaceChannelFile("$dir/previous.json",file_get_contents("$dir/manifest.json"));
checkChannel(rename("$dir/next.json","$dir/manifest.json"));
$store->manifest();
// Keep the previous snapshot even when publications are infrequent.
$keep = [$m['sha256']];
if (is_file("$dir/previous.json")) $keep[] = json_decode(file_get_contents("$dir/previous.json"), true)['sha256'] ?? '';
foreach (glob("$dir/*.gz") as $file) {
    $id = basename($file,'.gz');
    if (preg_match('/^[a-f0-9]{64}$/D',$id) && !is_link($file) && !in_array($id,$keep,true) && filemtime($file)<time()-7*86400) unlink($file);
}
