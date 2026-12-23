<?php
declare( strict_types = 1 );

use EQLClientData\AppDevice;

// Included by test-app-keys.php with a synthetic registry and generated local key.
if ( PHP_SAPI !== 'cli' || !isset( $expect, $pub, $pair ) ) {
    exit( 1 );
}
$encode = static fn ( $s ) => rtrim( strtr( base64_encode( $s ), '+/', '-_' ), '=' );
$sign = static function (
    RequestFixture $r, string $app = 'map-tools', string $name = 'Zoë Example', string $link = '-',
    ?int $time = null, ?string $nonce = null
) use ( $pair, $pub, $now, $encode ) {
    $r->result = [];
    $fields = [ $app, $encode( $name ), $encode( $r->ip ), $link ];
    $time ??= $now;
    $nonce ??= bin2hex( random_bytes( 16 ) );
    $url = 'https://eqlwiki.com' . ( $r->path ?: '/api.php?' . $r->getRawQueryString() );
    $message = implode( "\n", [ 'EQL-APP-2', ...$fields, $time, $nonce, $r->method, $url, hash( 'sha256', $r->body ) ] );
    openssl_sign( $message, $signature, $pair, OPENSSL_ALGO_SHA256 );
    $r->headers[AppDevice::HEADER] = implode( '.', [ 'v2', ...$fields, $pub, $time, $nonce, base64_encode( $signature ) ] );
};
$header = static function ( $r, $field ) {
    foreach ( $r->result as $value ) {
        if ( str_starts_with( $value, $field . ': ' ) ) {
            return substr( $value, strlen( $field ) + 2 );
        }
    }
    return null;
};
$sync = new RequestFixture();
$sync->params = [ 'action' => 'query', 'meta' => 'userinfo', 'uiprop' => 'rights|blockinfo', 'format' => 'json' ];
$sync->headers[AppDevice::HEADER] = "context.eye-of-zomm.$pub";
$expect( $sync, $now, 200 );
check( $header( $sync, 'X-EQL-Device-IP' ) === $sync->ip && !$header( $sync, 'X-EQL-Device-Link' ), 'Guest context' );
$sync->named = true;
$sync->result = [];
$expect( $sync, $now, 200 );
$link = $header( $sync, 'X-EQL-Device-Link' );
check( $link && preg_match( '~^[\w-]+$~D', $link ), 'Named session link' );
$sync->params['list'] = 'search';
$sync->named = false;
$sync->result = [];
$expect( $sync, $now, 403 );
check( !$header( $sync, 'X-EQL-Device-IP' ), 'No mixed bootstrap' );

$r = new RequestFixture();
$r->params = [ 'action' => 'parse', 'page' => 'Example' ];
$sign( $r );
$expect( $r, $now, 200 );
check( $header( $r, 'X-EQL-Device-Status' ) === 'accepted', 'Public parse' );
$expect( $r, $now, 403 );
$sign( $r, 'another', nonce: $nonce );
$expect( $r, $now, 403 );
check( $header( $r, 'X-EQL-Device-Status' ) === 'replayed', 'Replay registry shared across names and versions' );
foreach ( [ [ '', 'Player' ], [ 'App', 'Player' ], [ 'a/b', 'Player' ], [ 'ok', '' ],
    [ 'ok', ' ' ], [ 'ok', "A\nB" ], [ 'ok', '192.0.2.4' ], [ 'ok', str_repeat( 'a', 256 ) ] ] as $invalid ) {
    $sign( $r, ...$invalid );
    $expect( $r, $now, 403 );
}
$sign( $r );
$expect( $r, $now + 91, 403 );
foreach ( [ 1 => 'other', 2 => $encode( 'Other' ), 3 => $encode( '192.0.2.8' ), 4 => $link ] as $idx => $field ) {
    $sign( $r );
    $parts = explode( '.', $r->headers[AppDevice::HEADER] );
    $parts[$idx] = $field;
    $r->headers[AppDevice::HEADER] = implode( '.', $parts );
    $expect( $r, $now, 403 );
    check( $header( $r, 'X-EQL-Device-Status' ) === 'invalid', 'Each attribution field signed' );
}
$sign( $r, 'eye-of-zomm', $sync->name, $link );
$r->ip = '192.0.2.8';
$expect( $r, $now, 403 );
check( $header( $r, 'X-EQL-Device-Status' ) === 'ip-changed', 'Use server address' );
$r->ip = $sync->ip;
$expect( $r, $now, 200 );
$sign( $r, 'eye-of-zomm', $sync->name );
$expect( $r, $now, 200 );
$sign( $r, 'other', $sync->name, $link );
$expect( $r, $now, 403 );
$sign( $r, 'eye-of-zomm', 'Second User', $link );
$expect( $r, $now, 403 );
$sign( $r, 'eye-of-zomm', $sync->name, $link, $now + 900 );
$expect( $r, $now + 900, 403 );
check( $header( $r, 'X-EQL-Device-Status' ) === 'stale-link', 'Link expiry' );
$r->named = true;
$sign( $r, 'eye-of-zomm', 'Second User', $link );
$expect( $r, $now, 200 );
check( $header( $r, 'X-EQL-Device-Status' ) === 'invalid', 'Mismatched declaration cannot override named login' );
$sign( $r, 'eye-of-zomm', $r->name, $link );
$expect( $r, $now, 200 );
$r->named = false;
$report = AppDevice::report( $dir, $now );
$fingerprint = substr( hash( 'sha256', $pub ), 0, 16 );
$group = $report['accounts']["eye-of-zomm:$fingerprint"];
check( count( $group ) === 3 && array_sum( array_column( $group, 'account' ) ) === 7 &&
    array_sum( array_column( $group, 'linked' ) ) === 7 &&
    array_values( array_filter( array_column( $group, 'username' ) ) ) === [ $r->name ],
    'Same claimed app and name, three distinct levels of attribution' );
check( $report['accounts']["map-tools:$fingerprint"][0]['username'] === 'Zoë Example', 'UTF-8 name' );

$r->method = 'POST';
$r->headers['Content-Type'] = 'application/x-www-form-urlencoded;charset=UTF-8';
$r->params = [ 'action' => 'eqlmetadata' ];
$r->body = 'titles=Test+Page';
$sign( $r );
$r->body .= '2';
$expect( $r, $now, 403 );
$sign( $r );
$expect( $r, $now, 200 );
$r->headers['Content-Type'] = 'application/x-www-form-urlencoded-invalid';
$sign( $r );
$expect( $r, $now, 403 );
$r = new RequestFixture();
foreach ( [ 'internal' => true, 'write' => true, 'token' => 'csrf' ] as $flag => $value ) {
    $r->$flag = $value;
    $sign( $r );
    $expect( $r, $now, 403 );
    $r->$flag = false;
}
$r->params['meta'] = 'siteinfo|tokens';
$sign( $r );
$expect( $r, $now, 403 );
unset( $r->params['meta'] );
$r->params['generator'] = 'allpages';
$r->generator = new RequestFixture();
$r->generator->write = true;
$sign( $r );
$expect( $r, $now, 403 );
$r->generator->write = false;
for ( $i = 0; $i < 40; $i++ ) {
    $sign( $r, 'another-tool' );
    $expect( $r, $now, 200 );
}
require __DIR__ . '/dataset-access-cases.php';
echo "Signed reads, identity, consent boundaries and login link checks passed.\n";
