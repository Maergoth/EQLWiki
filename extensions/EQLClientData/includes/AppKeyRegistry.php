<?php
declare( strict_types = 1 );

namespace EQLClientData;

use DomainException;
use PDO;
use RuntimeException;

/** Private, single-host registry. Only key management writes to SQLite. */
final class AppKeyRegistry {
    private PDO $db;

    public static function path( string $dir ): string {
        $real = realpath( $dir );
        if ( !$real || !is_dir( $real ) || is_link( $dir ) ||
            ( DIRECTORY_SEPARATOR === '/' && ( fileperms( $real ) & 0077 ) ) ) {
            throw new RuntimeException( 'Use an owner-only registry directory.' );
        }
        foreach ( [ dirname( __DIR__, 3 ), $_SERVER['DOCUMENT_ROOT'] ?? '' ] as $root ) {
            if ( $root && realpath( $root ) && str_starts_with(
                $real . DIRECTORY_SEPARATOR, realpath( $root ) . DIRECTORY_SEPARATOR
            ) ) {
                throw new RuntimeException( 'Registry must be outside the web root.' );
            }
        }
        return $real . '/keys.sqlite';
    }

    public static function install( string $dir ): void {
        if ( PHP_SAPI !== 'cli' ) {
            throw new RuntimeException();
        }
        $file = self::path( $dir );
        $mask = umask( 0077 );
        try {
            $handle = fopen( $file, 'xb' );
            if ( !$handle ) {
                throw new RuntimeException( 'Use a new registry.' );
            }
            fclose( $handle );
            $db = new PDO( 'sqlite:' . $file );
            $db->exec( 'CREATE TABLE app_keys (
                id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL, creator TEXT NOT NULL,
                app TEXT NOT NULL, label TEXT NOT NULL, digest TEXT UNIQUE, created INTEGER NOT NULL,
                revoked INTEGER
            );
            CREATE UNIQUE INDEX active_names ON app_keys(owner, app, label) WHERE revoked IS NULL;
            CREATE INDEX issued ON app_keys(owner, created);' );
            $usage = $dir . '/profiles.sqlite';
            $handle = fopen( $usage, 'xb' );
            if ( !$handle ) {
                throw new RuntimeException( 'Use a new profiles database.' );
            }
            fclose( $handle );
            $db = new PDO( 'sqlite:' . $usage );
            $db->exec( 'PRAGMA journal_mode=WAL;
                CREATE TABLE calls(profile TEXT NOT NULL, nonce TEXT NOT NULL, seen INTEGER NOT NULL, account INTEGER NOT NULL,
                    app TEXT, username TEXT, ip TEXT, linked INTEGER,
                    UNIQUE(profile, nonce));
                CREATE INDEX by_time ON calls(seen);' );
        } finally {
            umask( $mask );
        }
    }

    public function __construct( private string $dir, bool $manage = false ) {
        $file = self::path( $dir );
        if ( !is_file( $file ) || is_link( $file ) ) {
            throw new RuntimeException( 'Registry unavailable.' );
        }
        $this->db = new PDO( 'sqlite:' . $file, null, null, [
            PDO::SQLITE_ATTR_OPEN_FLAGS => $manage ? PDO::SQLITE_OPEN_READWRITE : PDO::SQLITE_OPEN_READONLY,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ] );
        $this->db->exec( $manage ? 'PRAGMA busy_timeout=1000' : 'PRAGMA busy_timeout=15' );
    }

    public function issue( int $owner, string $creator, string $app, string $label ): string {
        $app = trim( $app );
        $label = trim( $label );
        foreach ( [ $app, $label ] as $value ) {
            if ( $owner <= 0 || $creator === '' || !preg_match( '~^[\pL\pN][\pL\pM\pN ._()+-]{0,63}$~uD', $value ) ) {
                throw new DomainException( 'Use 1–64 letters, numbers, spaces or simple punctuation for each name. Start with a letter or number.' );
            }
        }
        $token = 'eql1_' . bin2hex( random_bytes( 32 ) );
        $now = time();
        // Serialize the limit and the insert, including concurrent form submissions.
        $this->db->exec( 'BEGIN IMMEDIATE' );
        try {
            $check = $this->db->prepare( 'SELECT COUNT(*) FILTER (WHERE revoked IS NULL) AS active,
                COUNT(*) FILTER (WHERE created >= ?) AS recent,
                COUNT(*) FILTER (WHERE app = ? AND label = ? AND revoked IS NULL) AS duplicate
                FROM app_keys WHERE owner = ?' );
            $check->execute( [ $now - 86400, $app, $label, $owner ] );
            $counts = $check->fetch();
            $check->closeCursor();
            if ( $counts['active'] >= 10 || $counts['recent'] >= 20 ) {
                throw new DomainException( 'Each account can have 10 active keys and create 20 per day.' );
            }
            if ( $counts['duplicate'] ) {
                throw new DomainException( 'You already have this key name for this app. Choose another name.' );
            }
            $this->db->prepare( 'INSERT INTO app_keys (owner, creator, app, label, digest, created)
                VALUES (?, ?, ?, ?, ?, ?)' )->execute( [ $owner, $creator, $app, $label, hash( 'sha256', $token ), $now ] );
            $this->db->exec( 'COMMIT' );
        } catch ( \Throwable $e ) {
            $this->db->exec( 'ROLLBACK' );
            throw $e;
        }
        return $token;
    }

    public function revoke( int $owner, int $id, bool $admin ): bool {
        $sql = 'UPDATE app_keys SET revoked = ?, digest = NULL WHERE id = ? AND revoked IS NULL';
        $query = $this->db->prepare( $sql . ( $admin ? '' : ' AND owner = ?' ) );
        $query->execute( $admin ? [ time(), $id ] : [ time(), $id, $owner ] );
        return $query->rowCount() === 1;
    }

    public function lookup( #[\SensitiveParameter] string $token, ?string &$app = null, ?int &$owner = null ): int {
        $query = $this->db->prepare( 'SELECT id, app, owner FROM app_keys WHERE digest = ? AND revoked IS NULL' );
        $query->execute( [ hash( 'sha256', $token ) ] );
        $row = $query->fetch();
        $app = $row['app'] ?? null;
        $owner = $row ? (int)$row['owner'] : null;
        return (int)( $row['id'] ?? 0 );
    }

    /** Explicit projection excludes even the verifier. */
    public function listing( int $owner, bool $admin, int $before ): array {
        $sql = 'SELECT id, owner, creator, app, label, created, revoked FROM app_keys WHERE id < ?';
        $query = $this->db->prepare( $sql . ( $admin ? '' : ' AND owner = ?' ) . ' ORDER BY id DESC LIMIT 51' );
        $query->execute( $admin ? [ $before ] : [ $before, $owner ] );
        return $query->fetchAll();
    }
}
