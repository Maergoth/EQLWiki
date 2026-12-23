<?php
declare( strict_types = 1 );

namespace EQLClientData;

use PDO;
use RuntimeException;

/** Self-signed EoZ profiles distinguish installations. They confer no account rights. */
final class AppDevice {
    public const HEADER = 'X-EQL-Device';

    public static function allowsRead( $request, string $action ): bool {
        if ( $request->getMethod() !== 'GET' || $action !== 'query' ||
            $request->getVal( 'format' ) !== 'json' || $request->getVal( 'generator' ) !== null ||
            $request->getVal( 'meta' ) !== null
        ) {
            return false;
        }
        $prop = $request->getVal( 'prop' );
        $list = $request->getVal( 'list' );
        if ( $list !== null ) {
            return $prop === null && in_array( $list, [ 'prefixsearch', 'search', 'backlinks', 'categorymembers' ], true );
        }
        return in_array( $prop, [ 'info', 'info|revisions', 'revisions|categories', 'imageinfo' ], true )
            && $request->getVal( 'titles' ) !== null && $request->getVal( 'rvlimit', '1' ) === '1';
    }

    /**
     * Bind the proof to one production request. No trust in the user agent, IP,
     * or any claim to be an official binary. A profile can always be replaced.
     */
    public static function verify( $request, string $proof, string $dir, int $now, int $account ): string {
        if ( $request->getProtocol() !== 'https' || strlen( $proof ) > 300 ||
            !preg_match( '~^([A-Za-z0-9+/]{122}==)\.([0-9]{10})\.([a-f0-9]{32})\.([A-Za-z0-9+/]{88,96}={0,2})$~D', $proof, $p ) ||
            abs( (int)$p[2] - $now ) > 90
        ) {
            return 'invalid';
        }
        $method = $request->getMethod();
        $body = '';
        if ( $method === 'POST' && $account > 0 &&
            str_starts_with( (string)$request->getHeader( 'Content-Type' ), 'application/x-www-form-urlencoded' )
        ) {
            $body = $request->getRawInput();
        } elseif ( $method !== 'GET' ) {
            return 'invalid';
        }
        $raw = $request->getRawQueryString();
        $url = 'https://eqlwiki.com/api.php' . ( $raw !== '' ? '?' . $raw : '' );
        $message = implode( "\n", [ 'EQL-EOZ-1', $p[2], $p[3], $method, $url, hash( 'sha256', $body ) ] );
        $signature = base64_decode( $p[4], true );
        $key = @openssl_pkey_get_public( "-----BEGIN PUBLIC KEY-----\n" . $p[1] . "\n-----END PUBLIC KEY-----\n" );
        if ( !$key || !$signature ) {
            return 'invalid';
        }
        $details = openssl_pkey_get_details( $key );
        if ( ( $details['ec']['curve_name'] ?? '' ) !== 'prime256v1' ||
            preg_replace( '~-----[^-]+-----|\s~', '', $details['key'] ) !== $p[1] ||
            openssl_verify( $message, $signature, $key, OPENSSL_ALGO_SHA256 ) !== 1
        ) {
            return 'invalid';
        }
        $db = self::database( $dir, true );
        $profile = substr( hash( 'sha256', $p[1] ), 0, 16 );
        $insert = $db->prepare( 'INSERT OR IGNORE INTO calls(profile, nonce, seen, account) VALUES(?, ?, ?, ?)' );
        $insert->execute( [ $profile, $p[3], $now, $account ] );
        if ( !$insert->rowCount() ) {
            return 'replayed';
        }
        if ( $db->lastInsertId() % 32 === 0 ) {
            $db->prepare( 'DELETE FROM calls WHERE rowid IN (SELECT rowid FROM calls WHERE seen < ? LIMIT 512)' )
                ->execute( [ $now - 86400 ] );
        }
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
        $db = self::database( $dir );
        $day = $now - 86400;
        $hour = $now - 3600;
        $q = $db->prepare( 'SELECT COUNT(*) calls, COUNT(DISTINCT profile) profiles FROM calls WHERE seen > ?' );
        $q->execute( [ $hour ] );
        $total = $q->fetch();
        $q = $db->prepare( 'SELECT profile, SUM(recent) hour, SUM(n) day, MAX(n) peak, MAX(last_seen) last FROM (
            SELECT profile, COUNT(*) n, SUM(CASE WHEN seen > ? THEN 1 ELSE 0 END) recent, MAX(seen) last_seen
            FROM calls WHERE seen > ? GROUP BY profile, seen / 60
        ) GROUP BY profile ORDER BY hour DESC, day DESC, profile LIMIT 100' );
        $q->execute( [ $hour, $day ] );
        $rows = $q->fetchAll();
        $accounts = [];
        if ( $rows ) {
            $ids = array_column( $rows, 'profile' );
            $params = implode( ',', array_fill( 0, count( $ids ), '?' ) );
            $q = $db->prepare( "SELECT profile, account, COUNT(*) AS hits, MAX(seen) AS last
                FROM calls WHERE seen > ? AND profile IN ($params)
                GROUP BY profile, account ORDER BY last DESC LIMIT 500" );
            $q->execute( [ $day, ...$ids ] );
            foreach ( $q as $row ) {
                $accounts[$row['profile']][] = $row;
            }
        }
        return $total + [ 'rows' => $rows, 'accounts' => $accounts ];
    }
}
