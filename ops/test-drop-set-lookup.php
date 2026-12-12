<?php
/** Real MediaWiki queries against synthetic in-memory tables. No wiki bootstrap or settings. */
declare( strict_types = 1 );

namespace MediaWiki\User {
	class UserFactory {
		public function newAnonymous() { return 'anonymous'; }
	}
}
namespace MediaWiki\Title {
	class Title {
		public function __construct( public string $key ) {}
		public function getText() { return str_replace( '_', ' ', $this->key ); }
	}
	class TitleFactory {
		public function makeTitleSafe( $ns, $key ) { return $ns === NS_MAIN ? new Title( $key ) : null; }
	}
}
namespace MediaWiki\Permissions {
	class PermissionManager {
		public const RIGOR_SECURE = 'secure';
		public function userCan( $action, $reader, $title, $rigor ) {
			\check( [ $action, $reader, $rigor ] === [ 'read', 'anonymous', self::RIGOR_SECURE ], 'Require anonymous read.' );
			return $title->key !== 'Restricted';
		}
	}
}
namespace MediaWiki\Revision {
	class RevisionLookup {
		public array $records = [];
		public array $reads = [];
		public function getRevisionByTitle( $title, $id, $flags ) {
			\check( !$id && $flags === \Wikimedia\Rdbms\IDBAccessObject::READ_LATEST, 'Require current revision.' );
			$this->reads[] = $title->key;
			return $this->records[$title->key];
		}
	}
	class RevisionRecord {
		public const FOR_PUBLIC = 1;
		public function __construct( private int $id, private ?string $text ) {}
		public function getId() { return $this->id; }
		public function getContent( $slot, $audience ) {
			\check( $slot === 'main' && $audience === self::FOR_PUBLIC, 'Require public main slot.' );
			return $this->text === null ? null : new class( $this->text ) {
				public function __construct( private string $text ) {}
				public function getModel() { return 'wikitext'; }
				public function getText() { return $this->text; }
			};
		}
	}
}
namespace {
	use EQLClientData\NpcLootSets;
	use MediaWiki\Revision\RevisionLookup;
	use MediaWiki\Revision\RevisionRecord;
	use Wikimedia\Rdbms\DatabaseSqlite;

	const NS_MAIN = 0;
	const NS_CATEGORY = 14;
	function check( bool $ok, string $message ): void {
		if ( !$ok ) { throw new RuntimeException( $message ); }
	}
	function wfDebugLog( $channel, $message ): void {
		global $logs;
		$logs[] = $message;
	}

	require __DIR__ . '/../includes/AutoLoader.php';
	require __DIR__ . '/../extensions/DynamicZoneList/NpcLootWikitext.php';
	require __DIR__ . '/../extensions/EQLClientData/includes/NpcLootSets.php';

	$db = DatabaseSqlite::newStandaloneInstance( ':memory:' );
	$provider = new class( $db ) implements Wikimedia\Rdbms\IConnectionProvider {
		public function __construct( public ?DatabaseSqlite $db ) {}
		public function getReplicaDatabase( $domain = false, $group = null ): DatabaseSqlite {
			return $this->db ?? throw new RuntimeException( 'Offline' );
		}
		public function getPrimaryDatabase( $domain = false ): DatabaseSqlite { throw new LogicException(); }
		public function commitAndWaitForReplication( $fname, $ticket, array $opts = [] ) { throw new LogicException(); }
		public function getEmptyTransactionTicket( $fname ) { throw new LogicException(); }
	};
	$revisions = new RevisionLookup();
	$lookup = new NpcLootSets( $provider, new MediaWiki\Title\TitleFactory(), $revisions,
		new MediaWiki\Permissions\PermissionManager(), new MediaWiki\User\UserFactory() );
	$logs = [];
	$db->query( 'CREATE TABLE page (page_id INTEGER PRIMARY KEY, page_title TEXT, page_latest INTEGER,
		page_namespace INTEGER DEFAULT 0, page_is_redirect INTEGER DEFAULT 0, page_len INTEGER DEFAULT 100)' );
	$db->query( 'CREATE TABLE linktarget (lt_id INTEGER PRIMARY KEY, lt_namespace INTEGER, lt_title TEXT)' );
	$db->query( 'CREATE TABLE categorylinks (cl_from INTEGER, cl_target_id INTEGER)' );
	$db->query( 'CREATE TABLE pagelinks (pl_from INTEGER, pl_target_id INTEGER)' );
	$db->query( 'CREATE TABLE templatelinks (tl_from INTEGER, tl_target_id INTEGER)' );
	$db->query( "INSERT INTO linktarget VALUES (1,14,'Armor_Sets'), (2,0,'Test_Boots'), (3,0,'Test_Metal'),
		(4,0,'Mid_Gem'), (5,0,'High_Gem'), (6,0,'Raid_Gem'), (7,0,'Other_Item')" );

	$add = static function ( string $key, ?string $text, int $target, bool $armor = true, bool $transcluded = false )
		use ( $db, $revisions ) {
		$id = count( $revisions->records ) + 1;
		$db->insert( 'page', [ 'page_id' => $id, 'page_title' => $key, 'page_latest' => $id ] );
		if ( $armor ) { $db->query( "INSERT INTO categorylinks VALUES ($id,1)" ); }
		$table = $transcluded ? 'templatelinks' : 'pagelinks';
		$db->query( "INSERT INTO $table VALUES ($id,$target)" );
		$revisions->records[$key] = new RevisionRecord( $key === 'Stale' ? $id + 1 : $id, $text );
	};

	$gear = '{{Gear Set|[[test Boots|Boots]]|Test Hat}} Made with [[Test Metal]].';
	$add( 'Zeta_Armor_Set', $gear, 2 );
	$add( 'Basic_Gear', $gear, 2 );
	$add( 'Test_Armor_Set', $gear, 2 );
	$db->query( 'INSERT INTO pagelinks VALUES (3,3)' );
	$db->query( 'INSERT INTO templatelinks VALUES (3,2)' );
	$add( 'Classic_Mid-Tier_Treasures', '* [[Mid Gem]]', 4, false );
	$add( 'Classic_High_Tier_Treasures', '* {{:High Gem}}', 5, false, true );
	$add( 'Classic_Raid_Tier_Treasures', '* [[Raid Gem|Gem]]', 6, false );
	$other = '{{Gear Set|Other Item}}';
	$add( 'Classic_Other_Treasures', $other, 7, false );
	$add( 'Uncategorized_Armor_Set', $other, 7, false );
	$add( 'Restricted', $other, 7 );
	$add( 'Hidden', null, 7 );
	$add( 'Stale', $other, 7 );
	$add( 'Redirect', $other, 7 );
	$add( 'Nonarticle', $other, 7 );
	$add( 'Oversize', $other, 7 );
	$db->query( "UPDATE page SET page_namespace = 1 WHERE page_title = 'Nonarticle'" );
	$db->query( "UPDATE page SET page_len = 65537 WHERE page_title = 'Oversize'" );
	$db->query( "UPDATE page SET page_is_redirect = 1 WHERE page_title = 'Redirect'" );

	$names = [ 'Alias', 'Test Hat', 'Test Metal', 'Test Ring', 'Test boots', 'Mid Gem', 'High Gem', 'Raid Gem', 'Other Item' ];
	$rows = array_map( static fn ( $item ) => [ 'item' => $item, 'itemTitle' => null,
		'reports' => 2, 'totalReports' => 18, 'quantity' => 5 ], $names );
	$rows[0]['itemTitle'] = 'Test Boots';
	$expected = $rows;
	$expected[0]['lootSet'] = $expected[1]['lootSet'] = 'Test Armor Set';
	$expected[5]['lootSet'] = 'Classic Mid-Tier Treasures';
	$expected[6]['lootSet'] = 'Classic High Tier Treasures';
	$expected[7]['lootSet'] = 'Classic Raid Tier Treasures';
	check( $lookup->annotate( $rows ) === $expected, 'Only literal, visible set members gain hints. Preserve counts and order.' );
	check( !$logs && !array_intersect( $revisions->reads, [ 'Restricted', 'Redirect', 'Classic_Other_Treasures',
		'Uncategorized_Armor_Set', 'Nonarticle', 'Oversize' ] ), 'Do not read restricted or unrelated pages.' );
	check( count( array_keys( $revisions->reads, 'Test_Armor_Set' ) ) === 1, 'Read a catalog once across backlinks.' );
	check( in_array( 'Hidden', $revisions->reads, true ) && in_array( 'Stale', $revisions->reads, true ),
		'Hidden and mismatched revisions were considered but rejected.' );
	$revisions->records['Test_Armor_Set'] = new RevisionRecord( 3, null );
	check( $lookup->annotate( [ $rows[0] ] )[0]['lootSet'] === 'Zeta Armor Set', 'Recheck visibility on each lookup.' );
	$revisions->reads = [];
	for ( $i = 0; $i < 33; $i++ ) { $add( "Extra_$i", $other, 7 ); }
	check( $lookup->annotate( $rows ) === $rows && !$revisions->reads && !$logs, 'Excessive discovery leaves the pool intact.' );
	$provider->db = null;
	check( $lookup->annotate( $rows ) === $rows && count( $logs ) === 1, 'Replica failure leaves the pool intact.' );
	echo "NPC set lookup passed with in-memory SQLite and synthetic public revisions.\n";
}
