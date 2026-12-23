<?php
// Included by signed-app-cases.php with a synthetic registry and throwaway keys.
use EQLClientData\AppDevice;
use EQLClientData\DatasetAccess;
use EQLClientData\AppKeyRegistry;
require __DIR__ . '/../extensions/EQLClientData/includes/DatasetAccess.php';
$account = new class {
    public bool $blocked = false;
    public function newFromId( $id ) { return $id === 7 ? $this : null; }
    public function getName() { return 'Test Player'; }
    public function isRegistered() { return true; }
    public function isAllowed( $right ) { return $right === 'read'; }
    public function getBlock() { return $this->blocked; }
};
$access = static function ( $req, $blocked = [] ) use ( $account, $dir, $now ) {
    return DatasetAccess::identify( $req, $req, new MediaWiki\Config\Config( $dir, $blocked ),
        $account, $req->path, $now );
};
$probe = new RequestFixture();
$probe->path = '/Special:Dataset/manifest';
check( $access( $probe ) === 'required', 'No anonymous dataset exception' );
$probe->named = true;
check( $access( $probe )['credential'] === 'Session', 'Manual signed-in access' );
$probe->headers['X-EQL-App-Key'] = 'wrong';
check( $access( $probe ) === 'invalid', 'No session fallback on invalid key' );
$probe->named = false;
$keys = new AppKeyRegistry( $dir, true );
$probe->headers['X-EQL-App-Key'] = $keys->issue( 7, 'Test Player', 'Dataset tool', 'Daily' );
$keyAccess = $access( $probe );
check( $keyAccess['account'] === 7 && $keyAccess['app'] === 'Dataset tool', 'Key owner checked' );
check( $access( $probe, [ 'Dataset Tool' ] ) === 'blocked', 'App block with valid key' );
$account->blocked = true;
check( $access( $probe ) === 'blocked', 'Blocked account with valid key' );
$account->blocked = false;
$keys->revoke( 7, (int)substr( $keyAccess['credential'], 4 ), false );
check( $access( $probe ) === 'invalid', 'Key revocation' );
$probe->headers = [];
$sign( $probe, 'eye-of-zomm', 'Test Player' );
check( $access( $probe ) === 'unlinked', 'No unverified signature' );
$auth = new RequestFixture();
$auth->named = true;
EQLClientData\SignedApp::context( $auth, "context.eye-of-zomm.$pub", $auth, $now, $dir );
$verified = $header( $auth, 'X-EQL-Device-Link' );
$sign( $probe, 'eye-of-zomm', 'Test Player', $verified );
$probe->path = '/Special:Dataset/download';
check( $access( $probe ) === 'invalid', 'No proof reuse across routes' );
$probe->path = '/Special:Dataset/manifest';
check( $access( $probe )['account'] === 7, 'Linked device' );
check( $access( $probe ) === 'replayed', 'Reject replay' );
unset( $keys );
echo "Account, device, key and dataset access checks passed.\n";
