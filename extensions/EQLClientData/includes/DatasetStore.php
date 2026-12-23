<?php
declare( strict_types = 1 );

namespace EQLClientData;

use PDO;
use RuntimeException;

/** Published copies only. The daily exporter's work directory is never served. */
final class DatasetStore {
    public const PACK = 'eqlwiki-eye-of-zomm-data.json.gz';
    public const VERSION = '/^\d{8}T\d{6}Z-[a-f0-9]{12}$/D';
    public readonly string $mode;

    public function __construct( private readonly string $dir ) {
        if ( !$dir || !is_dir( $dir ) || realpath( $dir ) !== $dir ||
            ( DIRECTORY_SEPARATOR === '/' && ( fileperms( $dir ) & 0077 ) ) ) {
            throw new RuntimeException( 'Invalid private dataset directory' );
        }
        $this->mode = trim( (string)file_get_contents( "$dir/mode" ) );
        if ( !in_array( $this->mode, [ 'open', 'transition', 'restricted' ], true ) ) {
            throw new RuntimeException( 'Invalid dataset mode' );
        }
    }

    public static function message( array $m ): string {
        if ( ( $m['schemaVersion'] ?? null ) !== 1 || ( $m['pack'] ?? '' ) !== self::PACK ||
            ( $m['encoding'] ?? '' ) !== 'gzip' || !preg_match( self::VERSION, $m['version'] ?? '' ) ||
            !preg_match( '/^[a-f0-9]{64}$/D', $m['sha256'] ?? '' ) ||
            !is_int( $m['bytes'] ?? null ) || $m['bytes'] <= 0 || $m['bytes'] > 64 * 1024 * 1024 ||
            !preg_match( '/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d)$/D', $m['generatedAt'] ?? '' ) ) {
            throw new RuntimeException( 'Invalid EQLWiki snapshot' );
        }
        return implode( "\n", [ 'EQL-DATASET-1', $m['version'], $m['sha256'], $m['bytes'], $m['generatedAt'] ] );
    }

    public function manifest(): array {
        $m = json_decode( file_get_contents( $this->dir . '/manifest.json' ), true, 8, JSON_THROW_ON_ERROR );
        $message = self::message( $m );
        $public = file_get_contents( $this->dir . '/dataset.pub' );
        $sig = base64_decode( $m['signature'] ?? '', true );
        if ( !$sig || openssl_verify( $message, $sig, $public, OPENSSL_ALGO_SHA256 ) !== 1 ) {
            throw new RuntimeException( 'Invalid dataset signature' );
        }
        $file = $this->path( $m );
        if ( !is_file( $file ) || is_link( $file ) || filesize( $file ) !== $m['bytes'] ) {
            throw new RuntimeException( 'Dataset unavailable' );
        }
        return $m;
    }

    public function path( array $manifest ): string {
        self::message( $manifest );
        return $this->dir . '/' . $manifest['sha256'] . '.gz';
    }

    private function ledger(): PDO {
        $file = $this->dir . '/usage.sqlite';
        if ( !is_file( $file ) || is_link( $file ) ) {
            throw new RuntimeException( 'Missing private usage store' );
        }
        $db = new PDO( 'sqlite:' . $file, null, null, [ PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC ] );
        $db->exec( 'PRAGMA busy_timeout=50' );
        return $db;
    }

    public function record( array $identity, string $kind, string $version = '', int $bytes = 0 ): void {
        try {
            $db = $this->ledger();
            $now = time();
            $db->prepare( 'INSERT INTO activity(hour, account, app, credential, version, kind, requests, bytes, last)
                VALUES(?,?,?,?,?,?,1,?,?) ON CONFLICT DO UPDATE SET requests=requests+1,
                bytes=bytes+excluded.bytes,last=excluded.last' )->execute( [
                    intdiv( $now, 3600 ), $identity['account'] ?? 0, $identity['app'] ?? '',
                    $identity['credential'] ?? '', $version, $kind, $bytes, $now
                ] );
            if ( random_int( 1, 32 ) === 1 ) {
                $db->prepare( 'DELETE FROM activity WHERE hour < ?' )->execute( [ intdiv( $now, 3600 ) - 7 * 24 ] );
            }
        } catch ( \Throwable ) {
            // A busy statistics store cannot grant or deny access.
        }
    }

    public function summary(): array {
        $q = $this->ledger()->prepare( 'SELECT account,app,credential,version,kind,SUM(requests) AS requests,
            SUM(bytes) AS bytes,MAX(last) AS last FROM activity WHERE hour >= ?
            GROUP BY account,app,credential,version,kind ORDER BY last DESC LIMIT 100' );
        $q->execute( [ intdiv( time(), 3600 ) - 23 ] );
        return $q->fetchAll();
    }
}
