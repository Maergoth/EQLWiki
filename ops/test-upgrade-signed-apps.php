<?php
declare( strict_types = 1 );

// Only synthetic PDO SQLite registries in new private temporary directories.
use EQLClientData\AppKeyRegistry;

if ( PHP_SAPI !== 'cli' ) {
    exit( 1 );
}
require __DIR__ . '/../extensions/EQLClientData/includes/AppKeyRegistry.php';

function checkMigration( bool $ok, string $message ): void {
    if ( !$ok ) {
        throw new RuntimeException( $message );
    }
}

function runUpgrade( string $dir, int $expected, string ...$options ): string {
    $child = proc_open( [ PHP_BINARY, __DIR__ . '/upgrade-signed-apps.php', $dir, ...$options ],
        [ 1 => [ 'pipe', 'w' ], 2 => [ 'pipe', 'w' ] ], $pipes, dirname( __DIR__ ) );
    $output = stream_get_contents( $pipes[1] ) . stream_get_contents( $pipes[2] );
    fclose( $pipes[1] );
    fclose( $pipes[2] );
    checkMigration( proc_close( $child ) === $expected, 'Unexpected migration result: ' . $output );
    checkMigration( !str_contains( $output, 'fixture-profile' ), 'Leaked profile' );
    return $output;
}

umask( 0077 );
$dir = sys_get_temp_dir() . '/signed-apps-' . bin2hex( random_bytes( 12 ) );
checkMigration( mkdir( $dir, 0700 ), 'Create fixture directory' );
try {
    runUpgrade( $dir, 1, '--apply' );
    checkMigration( !file_exists( "$dir/profiles.sqlite" ), 'Do not initialize a missing registry' );
    AppKeyRegistry::install( $dir );
    $hash = hash_file( 'sha256', "$dir/keys.sqlite" );
    checkMigration( str_contains( runUpgrade( $dir, 0, '--apply' ), 'already installed' ), 'Fresh installation' );

    $file = "$dir/profiles.sqlite";
    $db = new PDO( 'sqlite:' . $file );
    $db->exec( "DROP TABLE calls;
        CREATE TABLE calls(profile TEXT NOT NULL, nonce TEXT NOT NULL, seen INTEGER NOT NULL,
            account INTEGER NOT NULL, UNIQUE(profile, nonce));
        CREATE INDEX by_time ON calls(seen);
        INSERT INTO calls VALUES ('fixture-profile','one',12345,7), ('fixture-profile','two',12346,0)" );
    // Keep uncheckpointed rows and an open pre-upgrade connection.
    checkMigration( filesize( "$file-wal" ) > 0, 'Fixture must have a live WAL' );
    runUpgrade( $dir, 2, '--wrong' );
    checkMigration( str_contains( runUpgrade( $dir, 0 ), 'Dry run passed' ), 'Preflight legacy registry' );
    $columns = static fn () => $db->query( 'PRAGMA table_info(calls)' )->fetchAll( PDO::FETCH_COLUMN, 1 );
    $backups = static fn () => glob( "$dir/profiles-before-v2-*.sqlite" );
    checkMigration( count( $columns() ) === 4 && !$backups(), 'Dry run leaves data alone' );
    runUpgrade( $dir, 0, '--apply' );
    checkMigration( $columns() === [ 'profile', 'nonce', 'seen', 'account', 'app', 'username', 'ip', 'linked' ],
        'New columns' );
    checkMigration( count( $backups() ) === 1, 'One backup' );
    $backup = $backups()[0];
    checkMigration( DIRECTORY_SEPARATOR !== '/' || ( fileperms( $backup ) & 0777 ) === 0600, 'Private snapshot' );
    $snapshot = new PDO( 'sqlite:' . $backup );
    $query = 'SELECT profile, nonce, seen, account FROM calls ORDER BY nonce';
    $rows = $snapshot->query( $query )->fetchAll( PDO::FETCH_NUM );
    checkMigration( $rows === [ [ 'fixture-profile', 'one', 12345, 7 ], [ 'fixture-profile', 'two', 12346, 0 ] ] &&
        $db->query( $query )->fetchAll( PDO::FETCH_NUM ) === $rows &&
        count( $snapshot->query( 'PRAGMA table_info(calls)' )->fetchAll() ) === 4, 'Restore point and live rows' );
    checkMigration( $db->query( 'SELECT COUNT(*) FROM calls WHERE app IS NULL AND username IS NULL
        AND ip IS NULL AND linked IS NULL' )->fetchColumn() === 2, 'No inferred attribution' );
    $legacy = "INSERT OR IGNORE INTO calls(profile,nonce,seen,account) VALUES('fixture-profile','one',12347,0)";
    checkMigration( $db->exec( $legacy ) === 0 && $db->exec( str_replace( "'one'", "'three'", $legacy ) ) === 1,
        'Replay protection and prior writers' );
    checkMigration( $db->query( 'PRAGMA journal_mode' )->fetchColumn() === 'wal', 'Keep WAL mode' );
    runUpgrade( $dir, 0, '--apply' );
    $db->exec( 'ALTER TABLE calls RENAME COLUMN linked TO unexpected' );
    runUpgrade( $dir, 1, '--apply' );
    checkMigration( count( $backups() ) === 1 && in_array( 'unexpected', $columns(), true ), 'No changes on rerun or drift' );
    checkMigration( hash_file( 'sha256', "$dir/keys.sqlite" ) === $hash, 'Credential store untouched' );
    echo "Private snapshot, migration, replay protection and compatibility checks passed.\n";
} finally {
    unset( $columns, $db, $snapshot );
    foreach ( glob( "$dir/*" ) as $file ) {
        unlink( $file );
    }
    rmdir( $dir );
}
