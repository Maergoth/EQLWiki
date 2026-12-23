<?php
declare( strict_types = 1 );

namespace EQLClientData;

use PDO;
use RuntimeException;

/** Per-profile signature validation and atomic replay accounting. */
final class AppDevice {
    public const HEADER = 'X-EQL-Device';

    public static function publicKey( string $pub ): \OpenSSLAsymmetricKey|false {
        if ( !preg_match( '~^[A-Za-z0-9+/]{122}==$~D', $pub ) ) {
            return false;
        }
        $key = @openssl_pkey_get_public( "-----BEGIN PUBLIC KEY-----\n$pub\n-----END PUBLIC KEY-----\n" );
        if ( !$key ) {
            return false;
        }
        $details = openssl_pkey_get_details( $key );
        return ( $details['ec']['curve_name'] ?? '' ) === 'prime256v1' &&
            preg_replace( '~-----[^-]+-----|\s~', '', $details['key'] ) === $pub ? $key : false;
    }

    /** Return the attribution only once the signature AND the nonce have been accepted. */
    public static function verify(
        $request, string $proof, string $dir, int $now, $user, string $secret, ?SignedApp &$identity,
        string $path = '/api.php'
    ): string {
        $identity = null;
        if ( $request->getProtocol() !== 'https' || strlen( $proof ) > 1024 ) {
            return 'invalid';
        }
        $parts = explode( '.', $proof, 10 );
        $v2 = count( $parts ) === 9 && $parts[0] === 'v2';
        if ( !$v2 && count( $parts ) !== 4 ) {
            return 'invalid';
        }
        $fields = $v2 ? array_slice( $parts, 1, 4 ) : [];
        [ $pub, $stamp, $nonce, $sig ] = array_slice( $parts, -4 );
        if ( !preg_match( '~^[0-9]{10}$~D', $stamp ) || abs( (int)$stamp - $now ) > 90 ||
            !preg_match( '~^[a-f0-9]{32}$~D', $nonce ) ||
            !preg_match( '~^[A-Za-z0-9+/]{88,96}={0,2}$~D', $sig )
        ) {
            return 'invalid';
        }
        $account = $user->isNamed() ? $user->getId() : 0;
        $method = $request->getMethod();
        $body = '';
        if ( $method === 'POST' && ( $v2 || $account > 0 ) &&
            strtolower( trim( explode( ';', (string)$request->getHeader( 'Content-Type' ), 2 )[0] ) )
                === 'application/x-www-form-urlencoded'
        ) {
            $body = $request->getRawInput();
        } elseif ( $method !== 'GET' || $request->getRawInput() !== '' ) {
            return 'invalid';
        }
        $raw = $request->getRawQueryString();
        // Dataset requests sign the exact route without query parameters. Never
        // allow a public API proof to cross the dataset authorization boundary.
        if ( $path !== '/api.php' ) {
            if ( !$v2 || $method !== 'GET' || $request->getRequestURL() !== $path ) {
                return 'invalid';
            }
            $raw = '';
        }
        $url = 'https://eqlwiki.com' . $path . ( $raw !== '' ? '?' . $raw : '' );
        $message = implode( "\n", [
            $v2 ? 'EQL-APP-2' : 'EQL-EOZ-1', ...$fields, $stamp, $nonce, $method, $url, hash( 'sha256', $body ),
        ] );
        $signature = base64_decode( $sig, true );
        $key = self::publicKey( $pub );
        if ( !$key || !$signature || openssl_verify( $message, $signature, $key, OPENSSL_ALGO_SHA256 ) !== 1 ) {
            return 'invalid';
        }
        $app = null;
        if ( $v2 ) {
            $app = SignedApp::identify( $fields, $pub, $request, $user, $now, $secret );
            if ( is_string( $app ) ) {
                return $app;
            }
        }
        $db = self::database( $dir, true );
        $profile = substr( hash( 'sha256', $pub ), 0, 16 );
        $args = [ $profile, $nonce, $now, $account ];
        if ( $app ) {
            $insert = $db->prepare( 'INSERT OR IGNORE INTO calls(profile, nonce, seen, account, app, username, ip, linked)
                VALUES(?, ?, ?, ?, ?, ?, ?, ?)' );
            // Resolve confirmed IDs at display time so hidden accounts stay hidden.
            array_push( $args, $app->app, $account || $app->linked ? null : $app->username, $app->ip, $app->linked );
        } else {
            $insert = $db->prepare( 'INSERT OR IGNORE INTO calls(profile, nonce, seen, account) VALUES(?, ?, ?, ?)' );
        }
        $insert->execute( $args );
        if ( !$insert->rowCount() ) {
            return 'replayed';
        }
        if ( $db->lastInsertId() % 32 === 0 ) {
            $db->prepare( 'DELETE FROM calls WHERE rowid IN (SELECT rowid FROM calls WHERE seen < ? LIMIT 512)' )
                ->execute( [ $now - 86400 ] );
        }
        $identity = $app;
        return 'accepted';
    }

    private static function database( string $dir, bool $write = false ): PDO {
        $file = dirname( AppKeyRegistry::path( $dir ) ) . '/profiles.sqlite';
        if ( !is_file( $file ) || is_link( $file ) ) {
            throw new RuntimeException();
        }
        $db = new PDO( 'sqlite:' . $file, null, null, [
            PDO::SQLITE_ATTR_OPEN_FLAGS => $write ? PDO::SQLITE_OPEN_READWRITE : PDO::SQLITE_OPEN_READONLY,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ] );
        $db->exec( 'PRAGMA busy_timeout=20' );
        if ( $write ) {
            $db->exec( 'PRAGMA synchronous=NORMAL; PRAGMA max_page_count=32768' );
        }
        return $db;
    }

    /** Administrator-only summary with a bounded list of most active installations. */
    public static function report( string $dir, int $now ): array {
        return SignedAppReport::summarize( self::database( $dir ), $now );
    }
}
