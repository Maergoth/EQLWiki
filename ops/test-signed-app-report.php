<?php
declare( strict_types = 1 );

// Entirely synthetic. No wiki credentials, account lookups or registry files.
namespace MediaWiki\SpecialPage {
    class SpecialPage {
        public bool $admin = false;
        public string $html = '';
        public function __construct( ...$args ) {}
        public function getOutput() { return $this; }
        public function getRequest() { return $this; }
        public function getUser() { return $this; }
        public function getMetadata() { return $this; }
        public function getPageTitle() { return $this; }
        public function getLocalURL() { return '/Special:ApiKeys'; }
        public function getConfig() { return $this; }
        public function get( $key ) { return 'fixture'; }
        public function getProtocol() { return 'https'; }
        public function wasPosted() { return false; }
        public function getBool( $name ) { return $name === 'all'; }
        public function getInt( $name, $default ) { return $default; }
        public function getBlock() { return true; }
        public function getId() { return 1; }
        public function isAllowed( $right ) { return $this->admin && $right === 'eql-manage-app-keys'; }
        public function addHTML( $html ) { $this->html .= $html; }
        public function __call( $name, $args ) {
            if ( !in_array( $name, [ 'setHeaders', 'disallowUserJs', 'disableClientCache', 'lowerCdnMaxage',
                'setRobotPolicy', 'setPreventClickjacking', 'requireNamedUser', 'checkPermissions', 'addModuleStyles' ], true ) ) {
                throw new \LogicException( $name );
            }
        }
    }
}
namespace MediaWiki\User {
    class UserFactory {
        public function newFromId( $id ) {
            return new class( $id ) {
                public function __construct( private int $id ) {}
                public function isNamed() { return true; }
                public function isHidden() { return $this->id === 8; }
                public function getName() { return $this->isHidden() ? 'PrivateName' : 'Confirmed'; }
                public function getTalkPage() { return $this; }
                public function getLocalURL() { return '/User_talk:' . $this->getName(); }
            };
        }
    }
}
namespace EQLClientData {
    use PDO;
    use MediaWiki\User\UserFactory;

    class AppKeyRegistry {
        public function listing() { return []; }
    }
    class AppKeyHook {
        public const CUTOFF = 0;
    }
    class AppDevice {
        public static array $report;
        public static int $reads = 0;
        public static function report() { self::$reads++; return self::$report; }
    }

    require __DIR__ . '/../includes/parser/Sanitizer.php';
    require __DIR__ . '/../includes/Html/Html.php';
    require __DIR__ . '/../extensions/EQLClientData/includes/SignedAppReport.php';
    require __DIR__ . '/../extensions/EQLClientData/includes/SpecialApiKeys.php';
    function check( bool $value, string $reason ): void {
        if ( !$value ) {
            throw new \RuntimeException( $reason );
        }
    }

    $db = new PDO( 'sqlite::memory:', null, null, [ PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC ] );
    $now = 1800000000;
    $db->exec( "CREATE TABLE calls(profile TEXT, seen INTEGER, account INTEGER);
        INSERT INTO calls VALUES ('shared', $now, 7), ('old', $now - 86400, 0)" );
    $legacy = SignedAppReport::summarize( $db, $now );
    check( $legacy['calls'] === 1 && $legacy['apps'][0]['app'] === null &&
        $legacy['accounts']['shared'][0]['account'] === 7, 'Unmigrated calls remain unnamed' );

    $db->exec( "ALTER TABLE calls ADD COLUMN app TEXT;
        ALTER TABLE calls ADD COLUMN username TEXT;
        ALTER TABLE calls ADD COLUMN ip TEXT;
        ALTER TABLE calls ADD COLUMN linked INTEGER;
        INSERT INTO calls VALUES
        ('shared', $now, 0, 'map', 'Confirmed', '192.0.2.1', NULL),
        ('shared', $now, 0, 'map', 'Confirmed', '192.0.2.1', NULL),
        ('shared', $now - 3600, 0, 'map', 'Confirmed', '192.0.2.2', NULL),
        ('shared', $now - 60, 0, 'map', '<example>', '192.0.2.2', NULL),
        ('shared', $now, 0, 'tracker', NULL, '2001:db8::1', 7),
        ('shared', $now, 7, 'tracker', NULL, '2001:db8::1', NULL),
        ('other', $now, 0, 'tracker', NULL, '2001:db8::2', 8)" );
    $report = AppDevice::$report = SignedAppReport::summarize( $db, $now );
    check( $report['calls'] === 7 && $report['profiles'] === 2, 'Shared keys only counted once overall' );
    check( array_column( $report['apps'], 'day' ) === [ 4, 3, 1 ] &&
        array_column( $report['apps'], 'profiles' ) === [ 1, 2, 1 ], 'Separate per-app totals including old clients' );
    check( $report['rows'][0]['hour'] === 3 && $report['rows'][0]['peak'] === 2, 'Hour boundary and minute peak' );
    $contacts = $report['accounts'];
    check( count( $contacts['shared'] ) === 1 && count( $contacts['map:shared'] ) === 3 &&
        $contacts['map:shared'][0]['hits'] === 2, 'Separate apps, usernames and IPs' );
    check( count( $contacts['tracker:shared'] ) === 2 && array_sum( array_column( $contacts['tracker:shared'], 'linked' ) ) === 7,
        'Same person, separate session and linked calls' );

    $page = new SpecialApiKeys( new UserFactory() );
    $page->execute( null );
    check( AppDevice::$reads === 0 && !str_contains( $page->html, '192.0.2.1' ), 'All parameter alone grants no report access' );
    $page->admin = true;
    $page->execute( null );
    check( AppDevice::$reads === 1 && str_contains( $page->html, 'Legacy (unnamed)' ) &&
        str_contains( $page->html, '2001:db8::1' ) && str_contains( $page->html, 'Signed in · <a' ) &&
        str_contains( $page->html, 'Linked · <a' ) && str_contains( $page->html, 'Unverified · <bdi>Confirmed</bdi>' ),
        'Only verified account IDs generate links' );
    check( !str_contains( $page->html, 'PrivateName' ) && str_contains( $page->html, 'Linked · Unavailable' ) &&
        str_contains( $page->html, '&lt;example' ), 'Hidden accounts and escaped app input' );

    $insert = $db->prepare( "INSERT INTO calls VALUES ('large', ?, 0, ?, ?, '192.0.2.3', NULL)" );
    for ( $i = 0; $i < 610; $i++ ) {
        $insert->execute( [ $now, 'client-' . ( $i % 101 ), 'Player' . $i ] );
    }
    $busy = SignedAppReport::summarize( $db, $now );
    check( count( $busy['apps'] ) === 100 && count( $busy['rows'] ) === 100 &&
        array_sum( array_map( 'count', $busy['accounts'] ) ) === 500, 'Bounded administration display' );
    echo "Signed app reporting, account visibility and administrator access passed.\n";
}
