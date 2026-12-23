<?php
declare( strict_types = 1 );

use EQLClientData\AppDevice;
use EQLClientData\AppKeyHook;
use MediaWiki\Config\Config;
use MediaWiki\Rest\Handler;
use MediaWiki\Rest\Module\Module;

// Synthetic headers, registry and signing key from test-app-keys.php.
if ( PHP_SAPI !== 'cli' || !isset( $sign, $registry ) ) {
    exit( 1 );
}
$restricted = new AppKeyHook( new Config( $dir, [ 'SampleBot', 'SampleBotEQL-Wiki-Sync' ] ) );
$testAccess = static function ( RequestFixture $req, bool $deny, ?AppKeyHook $policy = null )
    use ( $restricted, $now, $dir ) {
    $policy ??= $restricted;
    foreach ( [ $now - 60, $now + 60 ] as $when ) {
        $req->result = [];
        try {
            $policy->check( $req, $req, $dir, $when );
            check( !$deny, 'Restricted request was allowed' );
        } catch ( LogicException $e ) {
            check( $deny && $e->getCode() === 403 && $e->getMessage() === 'eql-app-blocked',
                'Unexpected app restriction or fallback' );
            check( !array_filter( $req->result, static fn ( $v ) => str_contains( $v, 'accepted' ) ||
                str_contains( $v, 'Device-Link' ) ), 'No success or link for denied app' );
        }
    }
    $error = null;
    $allowed = $policy->onRestCheckCanExecute( new Module(), new Handler(), '/page/Example', $req, $error );
    check( $allowed === !$deny && ( $deny
        ? $error?->getCode() === 403 && $error->getErrorData()['code'] === 'eql-app-blocked'
        : $error === null ), 'REST policy result' );
};
$restrictedKey = $registry->issue( 43, 'Example', 'Sample Bot EQL Wiki Sync', 'Primary' );
$otherKey = $registry->issue( 44, 'Other', 'Other App', 'SampleBot' );
$probe = new RequestFixture();
$probe->headers = [ 'User-Agent' => 'SampleBotEQL-wiki-sync/1.0 (+contact)' ];
$testAccess( $probe, true );
$probe->method = 'POST';
$probe->headers[AppKeyHook::HEADER] = $otherKey;
$testAccess( $probe, true );
$probe->named = true;
$probe->headers['Sec-Fetch-Site'] = 'same-origin';
$testAccess( $probe, true );
$testAccess( $probe, false, $hook );
$probe->internal = true;
$msg = null;
$restricted->onApiCheckCanExecute( $probe, $probe, $msg );
$probe = new RequestFixture();
$probe->headers = [ 'Api-User-Agent' => 'SAMPLEBOT/2.0' ];
$testAccess( $probe, true );
$probe->headers = [ AppKeyHook::HEADER => $restrictedKey ];
$testAccess( $probe, true );
$probe->named = true;
$testAccess( $probe, true );
$probe->headers = [ 'User-Agent' => 'Other/1.0 (+https://example.org/SampleBot)', AppKeyHook::HEADER => $otherKey ];
$testAccess( $probe, false );
$probe->headers = [ 'User-Agent' => 'SampleBotFan/1.0' ];
$testAccess( $probe, false );
$probe->headers = [ 'User-Agent' => 'EQLQuestFinder/1.0' ];
$testAccess( $probe, false );
$probe->params = [ 'action' => 'query', 'meta' => 'userinfo' ];
$probe->headers = [ AppDevice::HEADER => "context.sample-bot.$pub" ];
$testAccess( $probe, true );
$probe = new RequestFixture();
$sign( $probe, 'sample-bot-eql-wiki-sync' );
$testAccess( $probe, true );
$probe->headers[AppKeyHook::HEADER] = $otherKey;
$testAccess( $probe, true );
$good = new RequestFixture();
$sign( $good, 'other-app', 'SampleBot' );
$restricted->check( $good, $good, $dir, $now );
check( $header( $good, 'X-EQL-Device-Status' ) === 'accepted', 'Username is not an app' );
echo "App policy checks passed on both APIs.\n";
