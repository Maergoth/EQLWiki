<?php
declare( strict_types = 1 );

/**
 * From the installed wiki root, under the deployment lock:
 * php /private/path/upgrade-signed-apps.php /private/registry [--apply]
 * Run before deploying the new reader. Requires only the original AppKeyRegistry.
 */
use EQLClientData\AppKeyRegistry;

if ( PHP_SAPI !== 'cli' ) {
    exit( 1 );
}
if ( !in_array( $argc, [ 2, 3 ], true ) || str_starts_with( $argv[1], '-' ) ||
    ( $argc === 3 && $argv[2] !== '--apply' )
) {
    fwrite( STDERR, "Usage: php upgrade-signed-apps.php REGISTRY_DIRECTORY [--apply]\n" );
    exit( 2 );
}

const SIGNED_FIELDS = [ 'app' => 'TEXT', 'username' => 'TEXT', 'ip' => 'TEXT', 'linked' => 'INTEGER' ];

function openProfiles( string $file, bool $write = false ): PDO {
    if ( !is_file( $file ) || is_link( $file ) || is_link( "$file-shm" ) || is_link( "$file-wal" ) ||
        ( DIRECTORY_SEPARATOR === '/' && ( fileperms( $file ) & 0077 ) )
    ) {
        throw new RuntimeException();
    }
    return new PDO( 'sqlite:' . $file, null, null, [
        PDO::SQLITE_ATTR_OPEN_FLAGS => $write ? PDO::SQLITE_OPEN_READWRITE : PDO::SQLITE_OPEN_READONLY,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_TIMEOUT => 5,
    ] );
}

/** Accept only the full old or new schema, with replay protection intact. */
function hasSignedFields( PDO $db ): bool {
    $base = [ 'profile' => 'TEXT', 'nonce' => 'TEXT', 'seen' => 'INTEGER', 'account' => 'INTEGER' ];
    $fields = $db->query( 'PRAGMA table_info(calls)' )->fetchAll();
    $types = array_column( $fields, 'type', 'name' );
    $ready = $types === $base + SIGNED_FIELDS;
    $indexes = $db->query( "SELECT name FROM pragma_index_list('calls')
        WHERE origin = 'u' AND [unique] = 1 AND partial = 0" )->fetchAll( PDO::FETCH_COLUMN );
    if ( ( !$ready && $types !== $base ) ||
        $indexes !== [ 'sqlite_autoindex_calls_1' ] ||
        $db->query( 'PRAGMA index_info(sqlite_autoindex_calls_1)' )->fetchAll( PDO::FETCH_COLUMN, 2 ) !== [ 'profile', 'nonce' ] ||
        $db->query( 'PRAGMA index_info(by_time)' )->fetchAll( PDO::FETCH_COLUMN, 2 ) !== [ 'seen' ]
    ) {
        throw new RuntimeException();
    }
    foreach ( $fields as $field ) {
        if ( (bool)$field['notnull'] !== isset( $base[$field['name']] ) || $field['dflt_value'] !== null ) {
            throw new RuntimeException();
        }
    }
    return $ready;
}

umask( 0077 );
$stage = 'checking the private registry and schema';
try {
    require getcwd() . '/extensions/EQLClientData/includes/AppKeyRegistry.php';
    $directory = dirname( AppKeyRegistry::path( $argv[1] ) );
    $file = $directory . '/profiles.sqlite';
    $apply = $argc === 3;
    $db = openProfiles( $file, $apply );
    if ( $db->query( 'PRAGMA journal_mode' )->fetchColumn() !== 'wal' ) {
        throw new RuntimeException();
    }
    if ( hasSignedFields( $db ) ) {
        echo "Signed app columns already installed.\n";
        exit( 0 );
    }
    if ( version_compare( $db->query( 'SELECT sqlite_version()' )->fetchColumn(), '3.27.0', '<' ) ) {
        fwrite( STDERR, "SQLite 3.27 or later is needed for a live snapshot.\n" );
        exit( 1 );
    }
    if ( !$apply ) {
        echo "Dry run passed. Four nullable columns are needed in profiles.sqlite.\n";
        exit( 0 );
    }

    // Snapshot the live WAL database before the brief schema lock. Existing
    // writers can keep recording calls throughout the copy and its checks.
    $stage = 'backing up profiles.sqlite';
    $backup = $directory . '/profiles-before-v2-' . bin2hex( random_bytes( 12 ) ) . '.sqlite';
    $handle = fopen( $backup, 'xb' );
    if ( !$handle ) {
        throw new RuntimeException();
    }
    fclose( $handle );
    if ( DIRECTORY_SEPARATOR === '/' && !chmod( $backup, 0600 ) ) {
        throw new RuntimeException();
    }
    $db->exec( 'PRAGMA synchronous=FULL' );
    $db->prepare( 'VACUUM INTO ?' )->execute( [ $backup ] );
    $copy = openProfiles( $backup );
    if ( hasSignedFields( $copy ) || $copy->query( 'PRAGMA integrity_check' )->fetchColumn() !== 'ok' ) {
        throw new RuntimeException();
    }
    unset( $copy );
    echo 'Verified private snapshot in registry: ' . basename( $backup ) . "\n";

    $stage = 'upgrading profiles.sqlite';
    $db->exec( 'BEGIN IMMEDIATE' );
    try {
        if ( hasSignedFields( $db ) ) {
            throw new RuntimeException();
        }
        foreach ( SIGNED_FIELDS as $name => $type ) {
            $db->exec( "ALTER TABLE calls ADD COLUMN $name $type" );
        }
        if ( !hasSignedFields( $db ) ) {
            throw new RuntimeException();
        }
        $db->exec( 'COMMIT' );
    } catch ( Throwable $error ) {
        $db->exec( 'ROLLBACK' );
        throw $error;
    }
    echo "Signed app columns installed.\n";
} catch ( Throwable ) {
    fwrite( STDERR, "Stopped while $stage. Verify the installation before retrying.\n" );
    exit( 1 );
}
