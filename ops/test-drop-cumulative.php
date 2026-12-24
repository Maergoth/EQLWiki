<?php
/** Synthetic SQL regression. Default SQLite memory DB; --mysql-fixture uses ONLY local port3319 / fixed disposable DB. */
declare( strict_types = 1 );
namespace Wikimedia\Rdbms { interface IConnectionProvider {} }
namespace MediaWiki\User {
	interface UserIdentity { public function getId();public function getName(); }
	class ActorStore { public function acquireActorId( $user, $db ): int { return $user->getId() + 100; } }
}
namespace MediaWiki\Config { abstract class Config { abstract public function get( $key ); } }
namespace MediaWiki\Maintenance {
	class Maintenance {
		public array $options = [];public $services;public int $commits = 0;
		public function __construct() {}public function addDescription( $x ): void {}public function addOption( ...$x ): void {}
		public function getOption( $key, $default = null ) { return $this->options[$key] ?? $default; }
		public function hasOption( $key ): bool { return isset( $this->options[$key] ); }
		public function getServiceContainer() { return $this->services; }public function output( $x ): void {}
		public function fatalError( $x ): void { throw new \RuntimeException( $x ); }
		protected function commitTransactionRound( string $caller ): void { $this->commits++; }
	}
}
namespace {
use EQLClientData\CumulativeDropReader as Reader;
use EQLClientData\CumulativeDropStore as Store;
require __DIR__ . '/../includes/libs/rdbms/encasing/Subquery.php';
require __DIR__ . '/../extensions/EQLClientData/includes/ObservationPayload.php';
require __DIR__ . '/../extensions/EQLClientData/includes/DropIdentity.php';
require __DIR__ . '/../extensions/EQLClientData/includes/DropReplay.php';
require __DIR__ . '/../extensions/EQLClientData/includes/DropObservationSummary.php';
require __DIR__ . '/../extensions/EQLClientData/includes/CumulativeDropStore.php';
require __DIR__ . '/../extensions/EQLClientData/includes/CumulativeDropReader.php';
require __DIR__ . '/../extensions/EQLClientData/includes/ObservationRepository.php';
require __DIR__ . '/../extensions/EQLClientData/includes/DropDatabaseRepository.php';
$checks = 0;
function check( bool $value, string $label ): void { global $checks;if ( !$value ) { throw new \RuntimeException( $label ); }$checks++; }
function refuses( callable $call, string $code ): void { try { $call(); } catch ( \Throwable $error ) { check( $error->getMessage() === $code, 'Expected ' . $code . ', got ' . $error->getMessage() );return; }throw new \RuntimeException( 'Expected refusal ' . $code ); }
class WANObjectCache {
	public array $values = [];public bool $fail = false;
	public function makeKey( ...$parts ): string { return implode( ':', $parts ); }
	public function set( $key, $value, $ttl ): bool { if ( $this->fail ) { return false; }$this->values[$key] = $value;return true; }
	public function get( $key ) { return $this->values[$key] ?? false; }
	public function getWithSetCallback( $key, $ttl, $callback ) { if ( !isset( $this->values[$key] ) ) { $opts = [];$this->values[$key] = $callback( false, $ttl, $opts ); }return $this->values[$key]; }
}
class SQLFixture {
	public const ATOMIC_CANCELABLE = 'cancelable';public array $selects = [];public bool $recordSelects = false;public ?string $failInsert = null;
	private array $levels = [];private array $prepared = [];
	public function __construct( public \PDO $pdo, public bool $mysql = false ) {
		$pdo->setAttribute( \PDO::ATTR_ERRMODE, \PDO::ERRMODE_EXCEPTION );
		if ( !$mysql ) {
			$pdo->sqliteCreateFunction( 'LOWER', static fn ( $value ) => mb_strtolower( (string)$value, 'UTF-8' ), 1 );
			$pdo->sqliteCreateFunction( 'CONCAT', static fn ( ...$values ) => implode( '', $values ) );
			$pdo->sqliteCreateFunction( 'REGEXP_REPLACE', static fn ( $value, $pattern, $replacement ) =>
				preg_replace( '/' . $pattern . '/iD', $replacement, $value ), 3 );
		}
	}
	public function tableExists( $table, $caller ): bool {
		return $this->mysql ? (bool)$this->pdo->query( 'SHOW TABLES LIKE ' . $this->addQuotes( $table ) )->fetchColumn()
			: (bool)$this->pdo->query( "SELECT name FROM sqlite_master WHERE type='table' AND name=" . $this->addQuotes( $table ) )->fetchColumn();
	}
	public function addQuotes( $value ): string { return $this->pdo->quote( (string)$value ); }
	public function anyString(): object { return (object)[ 'wildcard' => true ]; }
	public function buildLike( ...$parts ): string {
		$text = '';foreach ( $parts as $part ) { $text .= is_object( $part ) ? '%' : strtr( $part, [ '\\' => '\\\\', '%' => '\\%', '_' => '\\_' ] ); }
		return 'LIKE ' . $this->addQuotes( $text ) . ( $this->mysql ? '' : " ESCAPE '\\'" );
	}
	private function where( array $conditions ): string {
		$parts = [];foreach ( $conditions as $key => $value ) {
			if ( is_int( $key ) ) {
				$parts[] = $value;
			}
			elseif ( $value === null ) { $parts[] = $key . ' IS NULL'; }
			elseif ( is_array( $value ) ) { $parts[] = $key . ' IN (' . implode( ',', array_map( fn ( $x ) => $this->addQuotes( $x ), $value ) ) . ')'; }
			else { $parts[] = $key . '=' . $this->addQuotes( $value ); }
		}return $parts ? ' WHERE ' . implode( ' AND ', $parts ) : '';
	}
	public function selectSQLText( $tables, $fields, $conditions, $caller, $options = [], $joins = [] ): string {
		if ( !is_array( $tables ) ) { $tables = [ $tables ]; }
		$from = '';foreach ( $tables as $alias => $table ) {
			$name = is_int( $alias ) ? $table : $table . ' ' . $alias;
			if ( !$from ) { $from = $name; }else { $join = $joins[$alias];$from .= ' ' . $join[0] . ' ' . $name . ' ON ' . $join[1]; }
		}
		if ( is_array( $fields ) ) {
			$fields = implode( ',', array_map( static fn ( $field, $alias ) => is_int( $alias ) ? $field : $field . ' AS ' . $alias,
				$fields, array_keys( $fields ) ) );
		}
		$sql = 'SELECT ' . $fields . ' FROM ' . $from . $this->where( $conditions );
		if ( isset( $options['GROUP BY'] ) ) { $sql .= ' GROUP BY ' . $options['GROUP BY']; }
		if ( isset( $options['ORDER BY'] ) ) { $sql .= ' ORDER BY ' . $options['ORDER BY']; }
		if ( isset( $options['LIMIT'] ) ) { $sql .= ' LIMIT ' . (int)$options['LIMIT']; }
		if ( isset( $options['OFFSET'] ) ) { $sql .= ' OFFSET ' . (int)$options['OFFSET']; }
		if ( $this->mysql && in_array( 'FOR UPDATE', $options, true ) ) { $sql .= ' FOR UPDATE'; }
		if ( !$this->mysql ) {
			// SQLite fixture names are already UTF-8 text with binary comparisons.
			// The disposable MariaDB fixture executes the unmodified cast/collation.
			$sql = str_replace( [ 'CAST(REGEXP_REPLACE(', ') AS BINARY)', 'CONVERT(', ' USING utf8mb4) COLLATE utf8mb4_general_ci',
				' USING utf8mb4)) COLLATE utf8mb4_bin' ], [ 'REGEXP_REPLACE(', ')', '', '', ')' ], $sql );
		}
		return $sql;
	}
	public function select( $tables, $fields, $conditions, $caller, $options = [], $joins = [] ) {
		if ( $this->recordSelects ) { $this->selects[] = [ 'tables' => (array)$tables, 'fields' => $fields, 'options' => $options ]; }
		return $this->pdo->query( $this->selectSQLText( $tables, $fields, $conditions, $caller, $options, $joins ), \PDO::FETCH_OBJ );
	}
	public function selectRow( $table, $fields, $conditions, $caller, $options = [] ) { return $this->select( $table, $fields, $conditions, $caller, $options )->fetch(); }
	public function selectField( $table, $field, $conditions, $caller, $options = [], $joins = [] ) { return $this->select( $table, $field, $conditions, $caller, $options, $joins )->fetchColumn(); }
	public function newSelectQueryBuilder() { return new class( $this ) {
		private $fields;private $table;private $where;private array $options = [];
		public function __construct( private SQLFixture $db ) {}
		public function select( $x ) { $this->fields = $x;return $this; }public function from( $x ) { $this->table = $x;return $this; }
		public function where( $x ) { $this->where = $x;return $this; }public function forUpdate() { $this->options[] = 'FOR UPDATE';return $this; }
		public function caller( $x ) { return $this; }public function fetchRow() { return $this->db->selectRow( $this->table, $this->fields, $this->where, __METHOD__, $this->options ); }
	}; }
	public function insert( $table, $row, $caller ): void {
		if ( $this->failInsert === $table ) { throw new \RuntimeException( 'synthetic-transaction-failure' ); }
		$sql = 'INSERT INTO ' . $table . '(' . implode( ',', array_keys( $row ) ) . ') VALUES(' . implode( ',', array_fill( 0, count( $row ), '?' ) ) . ')';
		( $this->prepared[$sql] ??= $this->pdo->prepare( $sql ) )->execute( array_values( $row ) );
	}
	public function update( $table, $row, $conditions, $caller ): void {
		$sql = 'UPDATE ' . $table . ' SET ' . implode( ',', array_map( static fn ( $key ) => $key . '=?', array_keys( $row ) ) ) . $this->where( $conditions );
		( $this->prepared[$sql] ??= $this->pdo->prepare( $sql ) )->execute( array_values( $row ) );
	}
	public function delete( $table, $conditions, $caller ): void {
		$this->pdo->exec( 'DELETE FROM ' . $table . $this->where( $conditions ) );
	}
	public function insertId(): int { return (int)$this->pdo->lastInsertId(); }
	public function getType(): string { return 'mysql'; }public function getDBname(): string { return 'eql_cumulative_fixture'; }
	public function startAtomic( $caller, $cancelable ): void {
		if ( $this->pdo->inTransaction() ) { $level = 's' . count( $this->levels );$this->pdo->exec( 'SAVEPOINT ' . $level );$this->levels[] = $level; }
		else { $this->pdo->beginTransaction();$this->levels[] = null; }
	}
	public function endAtomic( $caller ): void { $level = array_pop( $this->levels );if ( $level === null ) { $this->pdo->commit(); }else { $this->pdo->exec( 'RELEASE SAVEPOINT ' . $level ); } }
	public function cancelAtomic( $caller ): void { $level = array_pop( $this->levels );if ( $level === null ) { $this->pdo->rollBack(); }else { $this->pdo->exec( 'ROLLBACK TO SAVEPOINT ' . $level );$this->pdo->exec( 'RELEASE SAVEPOINT ' . $level ); } }
}
class Provider implements \Wikimedia\Rdbms\IConnectionProvider { public function __construct( private SQLFixture $db ) {}public function getPrimaryDatabase(): SQLFixture { return $this->db; } }
class Config extends \MediaWiki\Config\Config { public function get( $key ) { return match ( $key ) { 'EQLClientDataEnableObservations' => true,'EQLClientDataObservationHourlyBatches' => 120,default => 0 }; } }
class User implements \MediaWiki\User\UserIdentity { public function getId() { return 7; }public function getName() { return 'Synthetic Observer'; } }
function event( int $id, array $changes = [] ): array { return array_replace( [ 'id' => 'synthetic_event_' . $id,'kind' => 'loot','observedAt' => '2026-10-24T10:00:00.000Z',
	'zone' => 'Legacy zone','npc' => 'a legacy guardian','item' => 'Legacy blade','quantity' => 1,'instance' => 'normal','sourceKind' => 'explicit-corpse' ], $changes ); }
function raw( SQLFixture $db, int $id, array $changes = [], int $actor = 107 ): array {
	$event = event( $id, $changes );$record = [ 'eoo_id' => $id,'eoo_actor' => $actor,'eoo_key' => $event['id'],'eoo_hash' => hash( 'sha256', json_encode( $event ) ),'eoo_batch' => 'synthetic_legacy_batch',
		'eoo_kind' => $event['kind'],'eoo_observed' => '20261024100000','eoo_received' => '20261024100100','eoo_payload' => json_encode( $event, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR ) ];
	$db->insert( 'eql_eoz_observations', $record, __METHOD__ );return $record;
}
function cumulativeDDL( SQLFixture $db ): void {
	$sql = file_get_contents( __DIR__ . '/../extensions/EQLClientData/sql/mysql/drop-summaries.sql' );
	if ( !$db->mysql ) {
		$sql = preg_replace( '/ENGINE=InnoDB DEFAULT CHARSET=binary/', '', $sql );
		$sql = preg_replace( '/\b(?:BIGINT|TINYINT|INT) UNSIGNED\b/', 'INTEGER', $sql );
		$sql = preg_replace( '/\b(?:VAR)?BINARY\(\d+\)/', 'TEXT', $sql );
		$sql = preg_replace( '/^\s*KEY [^\n]+\n/m', '', $sql );
		$sql = preg_replace( '/,\s*\)/', ')', $sql );
	}
	$db->pdo->exec( $sql );
	if ( !$db->mysql ) {
		$db->pdo->exec( 'CREATE INDEX dpr_entry_order ON eql_drop_records(dpr_entry,dpr_observation);CREATE INDEX dpr_entry_sequence ON eql_drop_records(dpr_entry,dpr_sequence);CREATE INDEX den_scope ON eql_drop_entries(den_scope)' );
	}
}
$mysql = in_array( '--mysql-fixture', $argv, true );
if ( $mysql ) {
	$admin = new \PDO( 'mysql:host=127.0.0.1;port=3319;charset=utf8mb4', 'root', 'synthetic-drop-summary-fixture', [ \PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION ] );
	// Fixed disposable name only. No settings, application DB or real account credentials are read.
	$admin->exec( 'DROP DATABASE IF EXISTS eql_cumulative_fixture;CREATE DATABASE eql_cumulative_fixture CHARACTER SET utf8mb4' );
	$connect = static fn () => new \PDO( 'mysql:host=127.0.0.1;port=3319;dbname=eql_cumulative_fixture;charset=utf8mb4', 'root', 'synthetic-drop-summary-fixture' );
	$db = new SQLFixture( $connect(), true );
	$db->pdo->exec( 'SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ' );
} else { $db = new SQLFixture( new \PDO( 'sqlite::memory:' ) ); }
$auto = $mysql ? 'BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
$db->pdo->exec( "CREATE TABLE eql_eoz_state(eos_id INTEGER PRIMARY KEY,eos_events INTEGER,eos_batches INTEGER);INSERT INTO eql_eoz_state VALUES(1,0,0);
CREATE TABLE eql_eoz_observations(eoo_id $auto,eoo_actor INTEGER,eoo_key VARCHAR(120),eoo_hash VARCHAR(64),eoo_batch VARCHAR(120),eoo_kind VARCHAR(8),eoo_observed VARCHAR(14),eoo_received VARCHAR(14),eoo_payload TEXT,UNIQUE(eoo_actor,eoo_key));
CREATE TABLE eql_eoz_batches(eob_id $auto,eob_actor INTEGER,eob_key VARCHAR(120),eob_hash VARCHAR(64),eob_received VARCHAR(14),eob_client VARCHAR(160),eob_receipt TEXT,UNIQUE(eob_actor,eob_key));" );
check( Store::state( $db ) === null, 'Missing optional schema is safe.' );
$notInstalled = ( new \EQLClientData\DropDatabaseRepository( new Provider( $db ), new WANObjectCache() ) )->getSummary();
check( $notInstalled['historyMode'] === 'recent-window' && $notInstalled['cumulativeStatus'] === 'not-installed', 'Missing cumulative schema preserves the existing recent view.' );
cumulativeDDL( $db );
$cache = new WANObjectCache();$repository = new \EQLClientData\DropDatabaseRepository( new Provider( $db ), $cache );
check( Store::state( $db )->dps_ready == 0, 'New schema cannot publish partial cumulative totals.' );
$unavailable = 'Observed drop table is empty, incomplete or not ready.';
$db->pdo->beginTransaction();
$db->pdo->exec( 'UPDATE eql_drop_state SET dps_ready=1 WHERE dps_id=1' );
refuses( fn () => Reader::exportObservedDrops( $db ), $unavailable );
$db->pdo->rollBack();
$building = $repository->getSummary();check( $building['historyMode'] === 'recent-window' && $building['cumulativeStatus'] === 'backfilling', 'Incomplete projection exposes its explicit fallback status.' );
$db->pdo->beginTransaction();
for ( $i = 1; $i <= 100003; $i++ ) {
	if ( $i === 2 ) { continue; } // Leave an intentional low-id hole for late-commit reconciliation.
	raw( $db, $i, $i === 1 ? [ 'quantity' => 2, 'characterName' => 'Consented Character' ] : [] );
}
raw( $db, 100004, [ 'item' => 'Hidden singleton' ] );
raw( $db, 100005, [ 'sourceKind' => 'recent-kill' ] );raw( $db, 100006, [ 'zone' => 'an area where binding is forbidden' ] );
raw( $db, 100007, [ 'server' => 'Other server','tier' => 7 ], 108 );
$db->pdo->commit();
$rawProof = $db->pdo->query( 'SELECT COUNT(*) FROM eql_eoz_observations' )->fetchColumn();
$rawFirst = $db->pdo->query( 'SELECT eoo_payload,eoo_hash FROM eql_eoz_observations WHERE eoo_id=1' )->fetch( \PDO::FETCH_ASSOC );
$partial = Store::backfill( $db, 500 );check( !$partial['complete'] && $partial['processed'] === 500, 'A bounded chunk stays incomplete.' );
$db->startAtomic( __METHOD__, $db::ATOMIC_CANCELABLE );
$db->newSelectQueryBuilder()->select( 'eos_id' )->from( 'eql_eoz_state' )->where( [ 'eos_id' => 1 ] )->forUpdate()->caller( __METHOD__ )->fetchRow();
$ahead = $db->selectRow( 'eql_eoz_observations', '*', [ 'eoo_id' => 100003 ], __METHOD__ );
Store::accepted( $db, [ $ahead ] );$db->endAtomic( __METHOD__ );
check( Store::state( $db )->dps_ready == 0, 'New-writer projection ahead of a running backfill never activates partial totals.' );
refuses( fn () => Reader::exportObservedDrops( $db ), $unavailable );
$seen = $db->pdo->query( 'SELECT COUNT(*) FROM eql_drop_records' )->fetchColumn();$revision = Store::state( $db )->dps_revision;
$db->failInsert = 'eql_drop_entries';
// A new item forces an entry insert; failure must undo marker, source and contributor writes.
$failing = raw( $db, 200000, [ 'item' => 'Rollback item' ] );
$db->startAtomic( __METHOD__, $db::ATOMIC_CANCELABLE );
try { Store::accepted( $db, [ $failing ] );throw new \RuntimeException( 'Failure injection did not fire.' ); }
catch ( \Throwable $error ) { $db->cancelAtomic( __METHOD__ );check( $error->getMessage() === 'synthetic-transaction-failure', 'Projection errors propagate to the owning transaction.' ); }
$db->failInsert = null;
check( Store::state( $db )->dps_revision == $revision && $db->pdo->query( 'SELECT COUNT(*) FROM eql_drop_records' )->fetchColumn() == $seen, 'Failed projection rolls back its complete chunk.' );
$steps = 0;$maximumChunkMs = 0;$fenceMs = 0;
do { $at = microtime( true );$result = Store::backfill( $db, 1000 );$elapsed = ( microtime( true ) - $at ) * 1000;
	$maximumChunkMs = max( $maximumChunkMs, $elapsed );if ( $result['complete'] ) { $fenceMs = $elapsed; }
	$steps++;if ( $steps % 50 === 0 ) { echo "Synthetic backfill committed $steps chunks.\n"; } } while ( !$result['complete'] );
check( $steps > 100 && Store::state( $db )->dps_ready == 1, 'More than 100k legacy rows are fully projected without an entry lifetime cap.' );
$db->recordSelects = true;
$summary = $repository->getSummary( [ 'item' => 'Legacy blade' ] );
check( $summary['historyMode'] === 'cumulative' && !$summary['windowed'] && $summary['rows'][0]['reports'] === 100003, 'All-history total retains the earliest valid evidence beyond 100k.' );
check( $summary['rows'][0]['quantity'] === 100004 && $summary['rows'][0]['contributors'] === 2 && $summary['rows'][0]['totalReports'] === 100005,
	'Quantities, private distinct actors and singleton-inclusive source denominator are exact across servers/tiers.' );
check( (int)$db->selectField( 'eql_drop_entries', 'den_reports', [ 'den_item' => 'Hidden singleton' ], __METHOD__ ) === 1,
	'The existing cumulative schema already stores one-report entries; changing publication needs no data rebuild.' );
check( $db->pdo->query( 'SELECT COUNT(*) FROM eql_eoz_observations' )->fetchColumn() == $rawProof + 1 && $db->pdo->query( 'SELECT eoo_payload,eoo_hash FROM eql_eoz_observations WHERE eoo_id=1' )->fetch( \PDO::FETCH_ASSOC ) === $rawFirst,
	'Backfill preserves raw legacy payload bytes and hashes.' );
// A different connection commits a missing LOWER raw ID after the scan cursor has passed it.
$extraRR = 0;
if ( $mysql ) {
	$db->pdo->beginTransaction();$db->pdo->query( 'SELECT COUNT(*) FROM eql_drop_records' )->fetchColumn();
	$other = new SQLFixture( $connect(), true );
	$other->startAtomic( __METHOD__, $other::ATOMIC_CANCELABLE );
	$newer = raw( $other, 200010 );Store::accepted( $other, [ $newer ] );$late = raw( $other, 2 );
	$other->endAtomic( __METHOD__ );$extraRR = 1;
} else { $late = raw( $db, 2 ); }
$reconcile = Store::backfill( $db, 100 );
check( $reconcile['processed'] === 1 && !$reconcile['complete'], 'Final current-read anti-join finds a late lower ID despite a stale RR snapshot.' );
if ( $mysql ) { $db->pdo->commit(); }
Store::backfill( $db, 100 );$afterLate = $repository->getSummary( [ 'item' => 'Legacy blade' ] );
check( $afterLate['rows'][0]['reports'] === 100004 + $extraRR, 'Late lower IDs cannot be skipped or erase another connection\'s newer committed counters under RR.' );
$beforeReplay = Store::state( $db )->dps_revision;
$db->startAtomic( __METHOD__, $db::ATOMIC_CANCELABLE );Store::accepted( $db, [ $late, $late ] );$db->endAtomic( __METHOD__ );
check( Store::state( $db )->dps_revision == $beforeReplay, 'Unique raw-row marker makes replay/backfill exact once.' );
$entry = $afterLate['rows'][0]['entryId'];$token = $afterLate['snapshot'];
$deepOffset = 100003 + $extraRR;$at = microtime( true );
$history = $repository->getDetail( $entry, $token, $deepOffset, 25 );$deepMs = ( microtime( true ) - $at ) * 1000;
check( count( $history['rows'] ) === 1 && $history['rows'][0]['characterName'] === 'Consented Character' && $history['rows'][0]['quantity'] === 2,
	'Bounded deep history page still reaches the oldest consented submission.' );
$new = raw( $db, 200001 );$db->startAtomic( __METHOD__, $db::ATOMIC_CANCELABLE );Store::accepted( $db, [ $new ] );$db->endAtomic( __METHOD__ );
check( $repository->getDetail( $entry, $token, $deepOffset, 25 ) === $history, 'New ingestion cannot change the count or membership of an open revision-bound history.' );
$rawReads = count( array_filter( $db->selects, static fn ( $select ) => in_array( 'eql_eoz_observations', $select['tables'], true ) ) );
$page = $repository->getSummary( [ 'q' => 'LEGACY', 'item' => 'Legacy blade', 'limit' => 1 ] );$at = microtime( true );$repository->getDetail( $entry, $page['snapshot'], 0, 25 );$firstMs = ( microtime( true ) - $at ) * 1000;
$pageQueries = static fn () => count( array_filter( $db->selects, static fn ( $select ) => is_array( $select['fields'] ) && in_array( $select['fields'][0], [ 'e.*','dpr_observed' ], true ) ) );
$beforeEmpty = $pageQueries();
check( $repository->getSummary( [ 'offset' => PHP_INT_MAX ] )['rows'] === [] && $pageQueries() === $beforeEmpty, 'Out-of-range summary offsets skip the SQL page scan.' );
check( $repository->getDetail( $entry, $page['snapshot'], PHP_INT_MAX, 25 )['rows'] === [] && $pageQueries() === $beforeEmpty, 'Out-of-range history offsets skip the SQL page scan.' );
check( count( array_filter( $db->selects, static fn ( $select ) => in_array( 'eql_eoz_observations', $select['tables'], true ) ) ) === $rawReads, 'Public cumulative requests never scan or parse raw history.' );
foreach ( $cache->values as $manifest ) { check( count( $manifest ) <= 500 && !str_contains( json_encode( $manifest ), 'eoo_' ), 'Snapshot cache holds only bounded displayed-entry revisions/counts.' ); }
$json = json_encode( $history );foreach ( [ 'eoo_', 'dpr_', 'actor', 'account', 'synthetic_event', 'sourceToken', 'sessionToken' ] as $private ) { check( !str_contains( $json, $private ), 'Detail privacy excludes ' . $private ); }
$single = 'drop_' . hash( 'sha256', json_encode( [ 'Legacy zone', 'A legacy guardian', 'Hidden singleton', 'normal' ] ) );
refuses( fn () => $repository->getDetail( $single, $page['snapshot'] ), 'eqldrops-detail-unavailable' );
$singlePage = $repository->getSummary( [ 'item' => 'Hidden singleton' ] );
check( $singlePage['totalRows'] === 1 && $singlePage['rows'][0]['reports'] === 1 && $singlePage['rows'][0]['totalReports'] === $page['rows'][0]['totalReports'] &&
	abs( $singlePage['rows'][0]['reportShare'] - 100 / $page['rows'][0]['totalReports'] ) < 0.000001, 'Cumulative single-report publication uses the unchanged full source denominator.' );
$singleHistory = $repository->getDetail( $single, $singlePage['snapshot'] );
check( $singleHistory['totalRows'] === 1 && count( $singleHistory['rows'] ) === 1 && !$singleHistory['hasMore'] &&
	array_keys( $singleHistory['rows'][0] ) === [ 'observedAt', 'receivedAt', 'quantity', 'characterName', 'sourceKind' ], 'A singleton snapshot serves exactly one allowlisted history row.' );
$priorBoundary = $db->selectRow( 'eql_drop_entries', [ 'den_revision', 'den_reports' ], [ 'den_id' => substr( $entry, 5 ) ], __METHOD__ );
$oldToken = hash( 'sha256', 'synthetic pre-change repeated-entry snapshot' );
$cache->values[$cache->makeKey( 'eqldrops', Store::VERSION, 'detail', $oldToken )] = [ $entry => [ 'revision' => (int)$priorBoundary->den_revision, 'reports' => (int)$priorBoundary->den_reports ] ];
check( count( $repository->getDetail( $entry, $oldToken, 0, 1 )['rows'] ) === 1, 'Previously opened cumulative snapshots keep the same cache namespace and bounded history contract.' );
$again = raw( $db, 200002, [ 'item' => 'Hidden singleton' ] );$db->startAtomic( __METHOD__, $db::ATOMIC_CANCELABLE );Store::accepted( $db, [ $again, $again ] );$db->endAtomic( __METHOD__ );
$singleNow = $repository->getSummary( [ 'item' => 'Hidden singleton' ] )['rows'][0];
check( $repository->getDetail( $single, $singlePage['snapshot'] ) === $singleHistory && $singleNow['reports'] === 2 && $singleNow['totalReports'] === $singlePage['rows'][0]['totalReports'] + 1,
	'A new report and duplicate replay never change an open one-report snapshot or double-count its totals.' );
$cache->fail = true;check( !$repository->getSummary()['detailsAvailable'], 'Cache write failure leaves cumulative counts available with history disabled.' );$cache->fail = false;$cache->values = [];
refuses( fn () => $repository->getDetail( $entry, $token ), 'eqldrops-detail-stale' );
// Real ingestion owns raw event, projection, receipt and counters in one transaction.
$ingestion = new \EQLClientData\ObservationRepository( new Provider( $db ), new \MediaWiki\User\ActorStore(), new Config() );
$batch = \EQLClientData\ObservationPayload::batch( json_encode( [ 'schemaVersion' => 1,'batchId' => 'synthetic_atomic_batch','clientVersion' => 'fixture','events' => [ event( 300000 ) ] ] ) );
$db->failInsert = 'eql_eoz_batches';
refuses( fn () => $ingestion->store( new User(), $batch ), 'synthetic-transaction-failure' );$db->failInsert = null;
check( !$db->selectRow( 'eql_eoz_observations', '*', [ 'eoo_key' => 'synthetic_event_300000' ], __METHOD__ ), 'Receipt failure also rolls back the new raw row.' );
$prior = $repository->getSummary( [ 'item' => 'Legacy blade' ] )['rows'][0]['reports'];
$receipt = $ingestion->store( new User(), $batch );check( count( $receipt['accepted'] ) === 1 && $repository->getSummary( [ 'item' => 'Legacy blade' ] )['rows'][0]['reports'] === $prior + 1, 'Successful ingestion updates all-history totals atomically.' );
$replay = $ingestion->store( new User(), $batch );check( count( $replay['duplicates'] ) === 1 && $repository->getSummary( [ 'item' => 'Legacy blade' ] )['rows'][0]['reports'] === $prior + 1, 'Batch retry preserves exact counters and receipt identity.' );
$wide = "\u{0390}" . str_repeat( "\u{1f642}", 229 );$normalizedWide = mb_strtoupper( mb_substr( $wide, 0, 1 ) ) . mb_substr( $wide, 1 );
check( mb_strlen( $wide ) === 230 && strlen( $normalizedWide ) === 922, 'Regression input is a valid230-codepoint title whose first-letter case expansion exceeds920bytes.' );
foreach ( [ 'zone', 'npc', 'item', 'all' ] as $index => $field ) {
	$changes = $field === 'all' ? [ 'zone' => $wide,'npc' => $wide,'item' => $wide ] : [ $field => $wide,$field . 'Title' => $wide ];
	$records = [ raw( $db, 400000 + $index * 2, $changes ),raw( $db, 400001 + $index * 2, $changes ) ];
	$db->startAtomic( __METHOD__, $db::ATOMIC_CANCELABLE );Store::accepted( $db, $records );$db->endAtomic( __METHOD__ );
	$filter = $field === 'all' ? [ 'zone' => $normalizedWide,'npc' => $normalizedWide,'item' => $normalizedWide ] : [ $field => $normalizedWide ];
	$row = $repository->getSummary( $filter )['rows'][0];
	check( $row['reports'] === 2 && strlen( $row[$field === 'all' ? 'zone' : $field] ) === 922, 'Normalized Unicode identity is preserved without truncation in ' . $field );
}
$searchRecords = [];
foreach ( [ 'Water Flask', 'Äther Flask', 'Flask_100% Essence', 'FlaskX100Y Essence', "Flask's secret", 'Plain tonic' ] as $index => $name ) {
	$searchRecords[] = raw( $db, 700000 + $index, [ 'zone' => $index === 5 ? 'Flask Cavern' : 'Search Vale', 'npc' => 'a search guardian', 'item' => $name ] );
}
$db->startAtomic( __METHOD__, $db::ATOMIC_CANCELABLE );Store::accepted( $db, $searchRecords );$db->endAtomic( __METHOD__ );
foreach ( [ 'Flask', 'flask', 'fLaSk' ] as $needle ) {
	check( $repository->searchSummary( [ 'item' => $needle ] )['totalRows'] === 5, 'Cumulative browser item contains is case-insensitive and scoped to the item.' );
}
check( $repository->getSummary( [ 'item' => 'flask' ] )['rows'] === [] && $repository->getSummary( [ 'item' => 'water flask' ] )['rows'] === [] &&
	$repository->getSummary( [ 'item' => 'Water Flask' ] )['totalRows'] === 1, 'Cumulative public API exact title matching remains unchanged.' );
check( $repository->searchSummary( [ 'q' => 'flask' ] )['totalRows'] === 6, 'General search can find a matching zone without widening Item search.' );
$water = $repository->searchSummary( [ 'zone' => 'SEARCH', 'npc' => 'GUARDIAN', 'item' => 'water', 'instance' => 'normal' ] );
check( $water['totalRows'] === 1 && $water['rows'][0]['totalReports'] === 5 && $water['rows'][0]['reportShare'] === 20.0, 'Cumulative UI filters combine with AND and preserve the full report denominator.' );
foreach ( [ '_100%' => 0, '100%' => 1, "'s" => 1, 'äTHER' => 1, 'ather' => 0, "' OR 1=1 --" => 0, str_repeat( 'é', 256 ) => 0 ] as $needle => $expected ) {
	check( $repository->searchSummary( [ 'item' => $needle ] )['totalRows'] === $expected, 'SQL literal search: ' . json_encode( $needle ) );
}
check( $repository->searchSummary( [ 'item' => 'flask', 'q' => 'secret' ] )['totalRows'] === 1, 'Cumulative general and field-specific searches are conjunctive.' );
$searchPage = $repository->searchSummary( [ 'item' => 'flask', 'offset' => 2, 'limit' => 2 ] );
check( count( $searchPage['rows'] ) === 2 && $searchPage['totalRows'] === 5 && $searchPage['hasMore'], 'Cumulative contains search retains bounded pagination and matching totals.' );
$searchDetail = $repository->getDetail( $water['rows'][0]['entryId'], $water['snapshot'] );
check( $searchDetail['totalRows'] === 1 && count( $searchDetail['rows'] ) === 1, 'A browser-search snapshot supports the ordinary one-report history contract.' );
$poolNpc = [ 'npc' => 'A pooled guardian', 'npcTitle' => 'A pooled guardian' ];
$poolRecords = [
	raw( $db, 800000, [ 'zone' => 'Pooled Vale', 'item' => 'Pool blade', 'quantity' => 2 ] + $poolNpc ),
	raw( $db, 800001, [ 'zone' => 'The Pooled Vale', 'item' => 'Pool blade', 'instance' => 'raid' ] + $poolNpc ),
	raw( $db, 800002, [ 'zone' => 'Pooled Vale 4 (Refined)', 'item' => 'Pool blade alias', 'itemTitle' => 'Pool blade', 'quantity' => 3, 'instance' => 'unknown' ] + $poolNpc ),
	raw( $db, 800003, [ 'zone' => 'Pooled Vale 4 (Refined)', 'item' => 'Ancient token', 'instance' => 'unknown' ] + $poolNpc ),
	raw( $db, 800004, [ 'zone' => 'Pooled Vale 4 (Refined)', 'item' => 'Pool charm', 'instance' => 'raid' ] + $poolNpc ),
	raw( $db, 800005, [ 'zone' => 'Pooled Vale', 'npc' => 'A Pooled guardian', 'item' => 'Pool blade' ] ),
	raw( $db, 800006, [ 'zone' => 'an area where binding is forbidden', 'item' => 'Pool blade' ] + $poolNpc ),
	raw( $db, 800007, [ 'zone' => 'Pooled Vale', 'item' => 'Pool blade', 'sourceKind' => 'recent-kill' ] + $poolNpc )
];
$db->startAtomic( __METHOD__, $db::ATOMIC_CANCELABLE );Store::accepted( $db, $poolRecords );$db->endAtomic( __METHOD__ );
$readsBeforePool = count( $db->selects );
$cacheBeforePool = $cache->values;
$pool = $repository->getNpcPool( [ 'npc' => $poolNpc['npc'], 'offset' => 1, 'limit' => 1 ] );
check( $pool['pool'] === 'npc' && $pool['historyMode'] === 'cumulative' && $pool['totalRows'] === 3 && $pool['hasMore'],
	'Cumulative NPC pool combines three item identities over all eligible source scopes before pagination.' );
check( $pool['rows'] === [ [ 'npc' => $poolNpc['npc'], 'npcTitle' => $poolNpc['npcTitle'], 'item' => 'Pool blade',
	'itemTitle' => 'Pool blade', 'reports' => 3, 'quantity' => 6, 'totalReports' => 5, 'reportShare' => 60.0 ] ],
	'Cumulative shares combine numbered zones, aliases, raid, normal and unknown without double-counting source denominators.' );
$emptyPool = $repository->getNpcPool( [ 'npc' => $poolNpc['npc'], 'offset' => PHP_INT_MAX ] );
check( $emptyPool['rows'] === [] && $emptyPool['totalRows'] === 3 && !$emptyPool['hasMore'],
	'The bounded SQL page retains the item count even beyond the last pooled row.' );
check( $repository->getNpcPool( [ 'npc' => 'A Pooled guardian' ] )['rows'][0]['totalReports'] === 1 &&
	$repository->getNpcPool( [ 'npc' => 'A POOLED guardian' ] )['totalRows'] === 0, 'NPC pooling keeps exact internal case and excludes other mobs.' );
check( $pool['snapshot'] === null && !$pool['detailsAvailable'] && $cache->values === $cacheBeforePool,
	'Inline NPC pools have no submission snapshots or history cache.' );
check( !array_filter( array_slice( $db->selects, $readsBeforePool ),
	static fn ( $query ) => in_array( 'eql_eoz_observations', $query['tables'], true ) ), 'The cumulative NPC pool never rereads historical raw events.' );

// Physical entry IDs predate the base-item view. A repeated actor can appear on several ranks.
$rankNpc = [ 'npc' => 'A ranked guardian' ];
$rankSource = [ 'zone' => 'Rank Vale' ] + $rankNpc;
$rankScope = [ 'instance' => 'normal' ] + $rankSource;
$rankRecords = [
	raw( $db, 900000, [ 'item' => 'Quartz', 'quantity' => 2 ] + $rankSource ),
	raw( $db, 900001, [ 'item' => 'Quartz +1', 'quantity' => 3 ] + $rankSource ),
	raw( $db, 900002, [ 'item' => 'Quartz +1', 'quantity' => 4 ] + $rankSource, 108 ),
	raw( $db, 900003, [ 'item' => 'Quartz+02', 'quantity' => 5 ] + $rankSource, 108 ),
	raw( $db, 900004, [ 'item' => 'Gem alias', 'itemTitle' => 'Quartz +10 (Exaltation)', 'quantity' => 6 ] + $rankSource ),
	raw( $db, 900005, [ 'item' => 'Ruby +4', 'itemTitle' => 'Ruby +4' ] + $rankSource ),
	raw( $db, 900006, [ 'item' => '+1' ] + $rankSource ),
	raw( $db, 900007, [ 'item' => 'Quartz +0' ] + $rankSource ),
	raw( $db, 900008, [ 'item' => 'Quartz +4 token' ] + $rankSource ),
	raw( $db, 900009, [ 'item' => 'Quartz+3', 'instance' => 'raid', 'quantity' => 7 ] + $rankSource )
];
$db->startAtomic( __METHOD__, $db::ATOMIC_CANCELABLE );
Store::accepted( $db, $rankRecords );
Store::accepted( $db, [ $rankRecords[1] ] );
$db->endAtomic( __METHOD__ );
$rankReads = count( $db->selects );
$rankSummary = $repository->getSummary( $rankScope );
check( $rankSummary['totalRows'] === 4 && array_column( $rankSummary['rows'], 'item' ) ===
	[ '+1', 'Quartz', 'Quartz +4 token', 'Ruby' ],
	'Cumulative SQL strips terminal numeric ranks including +0 when there is a nonempty base and keeps rank-only items.' );
$rankRow = $rankSummary['rows'][1];
check( $rankRow['itemTitle'] === 'Quartz' && $rankRow['reports'] === 6 && $rankRow['quantity'] === 21 &&
	$rankRow['contributors'] === 2 && $rankRow['totalReports'] === 9 && abs( $rankRow['reportShare'] - 600 / 9 ) < 0.00001,
	'Cumulative totals include every rank once and count each contributor once across all ranks.' );
foreach ( [ 'Quartz', 'Quartz +0', 'Quartz +4', 'Quartz+02', 'Quartz +10 (Exaltation)' ] as $query ) {
	check( $repository->getSummary( [ 'item' => $query ] + $rankScope )['rows'] === [ $rankRow ],
		'Exact item filters retrieve all ranks and exclude similarly named items for ' . $query );
}
$rankSearch = $repository->searchSummary( [ 'item' => 'UarT', 'offset' => 1, 'limit' => 1 ] + $rankScope );
check( $rankSearch['totalRows'] === 2 && !$rankSearch['hasMore'] && $rankSearch['rows'][0]['item'] === 'Quartz +4 token',
	'Browser search applies LIMIT and OFFSET after rolling up the first matching item.' );
check( array_column( $repository->getSummary( [ 'q' => '+1' ] + $rankScope )['rows'], 'item' ) === [ '+1' ],
	'General search never reveals a partial numerator by matching only some rank suffixes.' );
$rankPage = $repository->getSummary( [ 'offset' => 1, 'limit' => 1 ] + $rankScope );
check( $rankPage['totalRows'] === 4 && $rankPage['hasMore'] && $rankPage['rows'] === [ $rankRow ],
	'An exact source page returns the same complete group and contributor count.' );
$rankPool = $repository->getNpcPool( [ 'offset' => 1, 'limit' => 1 ] + $rankNpc );
$rankItem = $rankPool['rows'][0];
check( $rankPool['totalRows'] === 4 && $rankPool['hasMore'] && $rankItem['item'] === 'Quartz' && $rankItem['itemTitle'] === 'Quartz' &&
	$rankItem['reports'] === 7 && $rankItem['quantity'] === 28 && $rankItem['totalReports'] === 10 && $rankItem['reportShare'] === 70.0,
	'NPC pooling combines ranked reports from multiple instances before paging without multiplying the denominator.' );
$rankOnly = $repository->getSummary( [ 'item' => 'Ruby' ] + $rankScope );
$ruby = $rankOnly['rows'][0];
check( $ruby['itemTitle'] === 'Ruby' && $repository->getDetail( $ruby['entryId'], $rankOnly['snapshot'] )['totalRows'] === 1,
	'A ranked observation alone exposes the base title and its real history.' );
refuses( fn () => $repository->getDetail( $ruby['entryId'], $rankPage['snapshot'] ), 'eqldrops-detail-unavailable' );
$rankFirst = $repository->getDetail( $rankRow['entryId'], $rankPage['snapshot'], 0, 3 );
$rankLast = $repository->getDetail( $rankRow['entryId'], $rankPage['snapshot'], 3, 3 );
check( $rankFirst['totalRows'] === 6 && $rankFirst['hasMore'] && !$rankLast['hasMore'] &&
	array_column( $rankFirst['rows'], 'quantity' ) === [ 1, 6, 5 ] && array_column( $rankLast['rows'], 'quantity' ) === [ 4, 3, 2 ],
	'History preserves newest-first record order across ranks without repeats or holes at page boundaries.' );
check( !array_filter( array_slice( $db->selects, $rankReads ),
	static fn ( $query ) => in_array( 'eql_eoz_observations', $query['tables'], true ) ), 'Ranked summaries and history never reparse raw events.' );
$legacyRank = $db->selectRow( 'eql_drop_entries', [ 'den_id', 'den_revision' ], [ 'den_item' => 'Quartz +1' ], __METHOD__ );
$legacyRankId = 'drop_' . $legacyRank->den_id;
$legacyRankToken = hash( 'sha256', 'synthetic open history before rank aggregation' );
$cache->values[$cache->makeKey( 'eqldrops', Store::VERSION, 'detail', $legacyRankToken )] =
	[ $legacyRankId => [ 'revision' => (int)$legacyRank->den_revision, 'reports' => 2 ] ];
$db->startAtomic( __METHOD__, $db::ATOMIC_CANCELABLE );
Store::accepted( $db, [
	raw( $db, 900010, [ 'item' => 'Quartz +1' ] + $rankSource, 109 ),
	raw( $db, 899999, [ 'item' => 'Quartz +8' ] + $rankSource, 109 )
] );
$db->endAtomic( __METHOD__ );
$rankUpdated = $repository->getSummary( [ 'item' => 'Quartz' ] + $rankScope )['rows'][0];
check( $rankUpdated['entryId'] === $rankRow['entryId'] && $rankUpdated['reports'] === 8 && $rankUpdated['totalReports'] === 11 &&
	$rankUpdated['contributors'] === 3 && $repository->getDetail( $rankRow['entryId'], $rankPage['snapshot'], 0, 3 ) === $rankFirst &&
	$repository->getDetail( $rankRow['entryId'], $rankPage['snapshot'], 3, 3 ) === $rankLast,
	'An existing rank and a late lower-ID new rank change fresh totals while leaving the open history intact.' );
check( (int)$db->selectField( 'eql_drop_entries', 'den_reports', [ 'den_item' => 'Quartz +1' ], __METHOD__ ) === 3,
	'The grouped read leaves the existing projection identities and counts intact.' );
check( array_column( $repository->getDetail( $legacyRankId, $legacyRankToken )['rows'], 'quantity' ) === [ 4, 3 ],
	'A pre-deployment rank-specific history keeps only its original members until expiry.' );

// Isolate known redirect hints from the synthetic rank and legacy scopes above.
$aliases = [ 'Old Test Relic' => 'Test Relic' ];
$aliasRepository = new \EQLClientData\DropDatabaseRepository( new Provider( $db ), new WANObjectCache(), $aliases );
$aliasNpc = [ 'npc' => 'A synthetic relic keeper' ];
$mode = [ 'zoneTitle' => 'Old Sebilis', 'instance' => 'unknown', 'item' => 'Old Test Relic' ] + $aliasNpc;
$db->startAtomic( __METHOD__, $db::ATOMIC_CANCELABLE );
$aliasRecords = [
	raw( $db, 910001, [ 'zone' => 'The Ruins of Sebilis', 'item' => 'Old Test Relic +2', 'quantity' => 2 ] + $aliasNpc, 407 ),
	raw( $db, 910002, [ 'zone' => 'Old Sebilis', 'item' => 'Test Relic', 'quantity' => 3 ] + $aliasNpc, 408 ),
	raw( $db, 910003, [ 'zone' => 'Sebilis', 'item' => 'Relic label', 'itemTitle' => 'Old Test Relic', 'quantity' => 4 ] + $aliasNpc, 407 ),
	raw( $db, 910004, [ 'zone' => 'Ruins of Sebilis', 'item' => 'Mana robe +1', 'itemTitle' => 'Manna Robe' ] + $aliasNpc, 407 ),
	raw( $db, 910005, [ 'zone' => 'Old Sebilis', 'item' => 'Manna Robe', 'itemTitle' => 'Mana Robe' ] + $aliasNpc, 408 ),
	raw( $db, 910006, [ 'zone' => 'The Ruins of Sebilis - Solo', 'quantity' => 5 ] + $mode, 407 ),
	raw( $db, 910007, [ 'zone' => 'The Ruins of Sebilis - Group', 'quantity' => 6 ] + $mode, 408 ),
	raw( $db, 910008, [ 'zone' => 'New Sebilis Expedition', 'item' => 'Another relic' ] + $aliasNpc, 409 )
];
Store::accepted( $db, $aliasRecords, $aliases );
$db->endAtomic( __METHOD__ );
$allModes = $aliasRepository->getSummary( [ 'zone' => 'Old Sebilis' ] + $aliasNpc );
check( $allModes['totalRows'] === 5 && array_unique( array_column( $allModes['rows'], 'zone' ) ) === [ 'Old Sebilis' ] &&
	array_unique( array_column( $allModes['rows'], 'zoneTitle' ) ) === [ 'Old Sebilis' ],
	'The canonical zone filter includes both difficulties and excludes New Sebilis Expedition.' );
$normal = [ 'zone' => 'The Ruins of Sebilis', 'instance' => 'normal' ] + $aliasNpc;
$relicPage = $aliasRepository->getSummary( [ 'item' => 'Old Test Relic +4' ] + $normal );
$relic = $relicPage['rows'][0];
check( $relicPage['totalRows'] === 1 && $relic['item'] === 'Test Relic' && $relic['itemTitle'] === 'Test Relic' &&
	!isset( $relic['difficulty'] ) && $relic['reports'] === 3 && $relic['quantity'] === 9 &&
	$relic['contributors'] === 2 && $relic['totalReports'] === 5 && $relic['reportShare'] === 60.0,
	'Redirect and canonical submissions share one scoped count with distinct actors and the full denominator.' );
check( $aliasRepository->getSummary( [ 'zone' => 'Sebilis', 'item' => 'Test Relic' ] + $normal )['rows'] === [ $relic ] &&
	$aliasRepository->searchSummary( [ 'item' => 'Old Test Relic' ] + $normal )['rows'] === [ $relic ],
	'Canonical, alias and ranked filters return the same complete group.' );
$history = $aliasRepository->getDetail( $relic['entryId'], $relicPage['snapshot'] );
check( $history['totalRows'] === 3 && array_column( $history['rows'], 'quantity' ) === [ 4, 3, 2 ],
	'The grouped history contains all three submitted quantities in order.' );
foreach ( [ 'Mana Robe', 'Manna Robe' ] as $spelling ) {
	$robe = $aliasRepository->getSummary( [ 'item' => $spelling ] + $normal );
	check( $robe['totalRows'] === 1 && $robe['rows'][0]['item'] === $spelling && $robe['rows'][0]['itemTitle'] === $spelling &&
		$robe['rows'][0]['reports'] === 1, 'Original robe spelling survives a conflicting title hint for ' . $spelling );
}
foreach ( [ 'Solo' => 5, 'Group' => 6 ] as $difficulty => $quantity ) {
	$drops = $aliasRepository->getSummary( [ 'zone' => 'The Ruins of Sebilis - ' . $difficulty ] + $aliasNpc );
	$drop = $drops['rows'][0];
	check( $drops['totalRows'] === 1 && $drop['difficulty'] === $difficulty && $drop['instance'] === 'unknown' &&
		$drop['totalReports'] === 1 && $drop['reportShare'] === 100.0 &&
		array_column( $aliasRepository->getDetail( $drop['entryId'], $drops['snapshot'] )['rows'], 'quantity' ) === [ $quantity ],
		'The raw difficulty survives a base zone title hint and keeps its own history for ' . $difficulty );
}
$byItem = array_column( $aliasRepository->getNpcPool( $aliasNpc )['rows'], null, 'item' );
check( count( $byItem ) === 4 && $byItem['Test Relic']['itemAliases'] === [ 'Old Test Relic' ] &&
	$byItem['Test Relic']['reports'] === 5 && $byItem['Test Relic']['quantity'] === 20 && $byItem['Test Relic']['totalReports'] === 8 &&
	$byItem['Mana Robe']['reports'] === 1 && $byItem['Manna Robe']['reports'] === 1,
	'The NPC gets verified aliases and pools all scopes while preserving both observed robe spellings.' );
check( $db->selectField( 'eql_eoz_observations', 'eoo_payload', [ 'eoo_id' => 910004 ], __METHOD__ ) === $aliasRecords[3]['eoo_payload'],
	'Projection never modifies the raw conflicting title or rank.' );

// Exercise writer lookup and classification with different batch and event IDs for each delivery.
$replayNpc = [ 'npc' => 'A synthetic replay keeper' ];
foreach ( [ 920000, 920010, 920020 ] as $start ) {
	$events = [];
	foreach ( [ 'Example A', 'Example B', 'Example C' ] as $index => $item ) {
		$events[] = event( $start + $index, [
			'item' => $item, 'server' => 'Synthetic', 'sourceToken' => 'one-source',
			'observedAt' => '2026-01-01T05:06:0' . $index . 'Z', 'zone' => 'The Ruins of Sebilis',
			'zoneTitle' => $start === 920000 ? 'The Ruins of Sebilis' : 'Old Sebilis'
		] + $replayNpc );
	}
	$delivery = \EQLClientData\ObservationPayload::batch( json_encode( [
		'schemaVersion' => 1, 'batchId' => "delivery-$start", 'clientVersion' => 'fixture', 'events' => $events
	], JSON_THROW_ON_ERROR ) );
	$ack = $ingestion->store( new User(), $delivery );
	check( count( $ack['accepted'] ) === 3, 'Each newly identified delivery keeps its original raw receipt.' );
}
$kept = $repository->getSummary( $replayNpc );
check( $kept['totalRows'] === 3 && array_column( $kept['rows'], 'reports' ) === [ 1, 1, 1 ] &&
	$kept['rows'][0]['totalReports'] === 3 &&
	$repository->getDetail( $kept['rows'][0]['entryId'], $kept['snapshot'] )['totalRows'] === 1,
	'Repeat deliveries change neither the first aggregate nor its history.' );
check( (int)$db->pdo->query( "SELECT COUNT(*) FROM eql_eoz_observations o JOIN eql_drop_records r ON o.eoo_id=r.dpr_observation
	WHERE o.eoo_batch IN ('delivery-920010','delivery-920020') AND r.dpr_entry IS NULL" )->fetchColumn() === 6,
	'Both later batches retain all six raw observations with durable exclusion markers.' );

// Public EOZ data includes rows beyond the API page size, even without catalog titles.
$extraDrops = [];
$db->startAtomic( __METHOD__, $db::ATOMIC_CANCELABLE );
for ( $i = 0; $i <= 500; $i++ ) {
	$extraDrops[] = raw( $db, 940000 + $i, [
		'npc' => 'A synthetic loot keeper', 'zone' => 'An uncatalogued zone',
		'item' => $i ? "Test loot $i" : 'Fragment of Superior Potential', 'instance' => 'unknown'
	], 712 );
}
Store::accepted( $db, $extraDrops );
$db->endAtomic( __METHOD__ );

$reads = count( $db->selects );
$export = Reader::exportObservedDrops( $db );
$queries = array_slice( $db->selects, $reads );
check( count( $queries ) === 1 && !isset( $queries[0]['options']['LIMIT'] ) &&
	!preg_match( '/eql_eoz_|drop_records|contribut|actor|den_id|dpr_|dco_/i',
		implode( ' ', $queries[0]['tables'] ) . ' ' . implode( ' ', $queries[0]['fields'] ) ),
	'One unpaged aggregate read omits raw observations, member identities, details and contributor data.' );
$expected = [];
$offset = 0;
do {
	$page = $repository->getSummary( [ 'offset' => $offset, 'limit' => 500 ] );
	foreach ( $page['rows'] as $row ) {
		$scope = [ 'zone' => $row['zone'], 'instance' => $row['instance'] ];
		if ( isset( $row['difficulty'] ) ) { $scope['difficulty'] = $row['difficulty']; }
		$key = json_encode( $scope, JSON_THROW_ON_ERROR );
		$expected[$row['npc']][$key] ??= $scope + [ 'totalReports' => $row['totalReports'], 'items' => [] ];
		$expected[$row['npc']][$key]['items'][] = [
			'item' => $row['item'], 'reports' => $row['reports'], 'quantity' => $row['quantity']
		];
	}
	$offset += count( $page['rows'] );
} while ( $page['hasMore'] );
ksort( $expected, SORT_STRING );
check( $offset > 500 && $export === [ 'drops' => array_map( 'array_values', $expected ), 'count' => $offset ],
	'Exactly the public NPC, scope and item fields match every browser page in stable binary order.' );
check( count( $export['drops']['A synthetic loot keeper'][0]['items'] ) === 501 &&
	$export['drops']['A synthetic loot keeper'][0]['items'][0]['item'] === 'Fragment of Superior Potential',
	'The full export preserves uncatalogued singletons and items hidden only on NPC pages.' );
check( $export['drops']['A ranked guardian'][0]['items'][1] === [ 'item' => 'Quartz', 'reports' => 8, 'quantity' => 23 ] &&
	$export['drops']['A ranked guardian'][1]['totalReports'] === 1,
	'Ranks merge exactly once within each instance, preserving report and quantity totals.' );
$exportScopes = $export['drops'][$aliasNpc['npc']];
check( array_column( $exportScopes, 'difficulty' ) === [ 'Group', 'Solo' ] &&
	array_column( $exportScopes[1]['items'], 'item' ) === [ 'Mana Robe', 'Manna Robe', 'Test Relic' ] &&
	array_column( $export['drops'][$replayNpc['npc']][0]['items'], 'reports' ) === [ 1, 1, 1 ],
	'Export keeps distinct difficulties and robe spellings, merges aliases, and excludes confirmed replays.' );

// Corrupt only the disposable SQL fixture and roll back every change.
$scopeId = $db->selectField( 'eql_drop_entries', 'den_scope', [ 'den_npc' => 'A synthetic loot keeper' ], __METHOD__ );
foreach ( [
	'DELETE FROM eql_drop_scopes WHERE dsc_id=' . $db->addQuotes( $scopeId ) => 'Incomplete observed drop scope.',
	'DELETE FROM eql_drop_entries WHERE den_scope=' . $db->addQuotes( $scopeId ) => $unavailable,
	'UPDATE eql_drop_scopes SET dsc_reports=502 WHERE dsc_id=' . $db->addQuotes( $scopeId ) => 'Incomplete observed drop scope.',
	'UPDATE eql_drop_entries SET den_quantity=0 WHERE den_scope=' . $db->addQuotes( $scopeId ) => 'Invalid observed drop aggregate.'
] as $sql => $error ) {
	$db->pdo->beginTransaction();
	try {
		$db->pdo->exec( $sql );
		refuses( fn () => Reader::exportObservedDrops( $db ), $error );
	} finally {
		$db->pdo->rollBack();
	}
}
check( Reader::exportObservedDrops( $db ) === $export, 'Identical aggregate data yields the same export after rollback.' );

$beforeDeactivate = $db->pdo->query( 'SELECT SUM(den_reports) FROM eql_drop_entries' )->fetchColumn();
Store::deactivate( $db );check( Store::state( $db )->dps_ready == 0 && $db->pdo->query( 'SELECT SUM(den_reports) FROM eql_drop_entries' )->fetchColumn() == $beforeDeactivate,
	'Deactivation changes only readiness and preserves every count.' );
refuses( fn () => Reader::exportObservedDrops( $db ), $unavailable );
Store::backfill( $db );
require __DIR__ . '/backfill-drop-summaries.php';
$command = new \BackfillDropSummaries();$command->services = new class( $db ) {
	public function __construct( private SQLFixture $db ) {}public function getConnectionProvider() { return new Provider( $this->db ); }
	public function getMainConfig() { return new Config(); }
};
$receiptFile = sys_get_temp_dir() . '/eql-drop-derived-receipt-' . bin2hex( random_bytes( 8 ) ) . '.json';
$IP = dirname( __DIR__ );$command->options = [ 'expected-db' => 'eql_cumulative_fixture', 'expected-sha256' => hash_file( 'sha256', __DIR__ . '/../extensions/EQLClientData/sql/mysql/drop-summaries.sql' ) ];
$command->execute();check( $command->commits === 0, 'Maintenance defaults to a read-only review.' );
$command->options += [ 'apply' => true,'backup' => $receiptFile,'batch-size' => '100','batches' => '1','yield-ms' => '10' ];
try { $command->execute();check( $command->commits === 1 && is_file( $receiptFile ), 'Maintenance commits each complete chunk through the supported transaction-round API.' ); }
finally { if ( is_file( $receiptFile ) ) { unlink( $receiptFile ); } }
$command->options['deactivate'] = true;refuses( fn () => $command->execute(), 'Pause the receiver before deactivating cumulative reads.' );
// Optional instance answers on an existing installation, using the real writer and reader.
$writer = new \EQLClientData\ObservationRepository( new Provider( $db ), new \MediaWiki\User\ActorStore(), new Config() );
$send = static function ( string $batchId, array $events, bool $supplement = false, ?User $user = null ) use ( $writer ) {
	$json = json_encode( [ 'batchId' => $batchId, 'schemaVersion' => 1, 'events' => $events, 'clientVersion' => 'fixture' ] );
	return $writer->store( $user ?? new User(), \EQLClientData\ObservationPayload::batch( $json, null, $supplement ) );
};
$otherUser = new class extends User { public function getId() { return 8; } };
$unknown = [ 'zone' => 'Visit fixture', 'instance' => 'unknown', 'quantity' => 2 ];
$facts = [ event( 930001, $unknown ), event( 930002, $unknown ), event( 930003, [ 'instance' => 'raid' ] + $unknown ),
	event( 930004, [ 'kind' => 'kill', 'sourceKind' => 'kill-line', 'quantity' => 1, 'item' => '' ] + $unknown ),
	event( 930005, [ 'sourceKind' => 'recent-kill' ] + $unknown ) ];
$answer = static fn ( int $id, string $instance = 'raid' ) => [ 'id' => event( $id )['id'], 'instance' => $instance ];
$answers = [ $answer( 930001 ), $answer( 930004 ), $answer( 930005 ) ];
check( !$writer->supportsSupplements() && count( $send( 'facts_001', $facts )['accepted'] ) === 5, 'Legacy submit before optional DDL.' );
refuses( fn () => $send( 'answer_001', $answers, true ), 'eoz-schema-unavailable' );
$ddl = file_get_contents( __DIR__ . '/../extensions/EQLClientData/sql/mysql/observation-details.sql' );
$db->pdo->exec( $mysql ? $ddl : str_replace( [ 'BIGINT UNSIGNED', 'ENGINE=InnoDB DEFAULT CHARSET=binary' ], [ 'INTEGER', '' ], $ddl ) );
$send( 'facts_002', [ event( 930006, $unknown ) ], false, $otherUser );
$eventCount = $db->selectField( 'eql_eoz_state', 'eos_events', [], __METHOD__ );
$rawBefore = $db->pdo->query( "SELECT eoo_hash,eoo_payload FROM eql_eoz_observations WHERE eoo_batch='facts_001' ORDER BY eoo_id" )->fetchAll( \PDO::FETCH_NUM );
$counts = static function () use ( $db ) {
	$result = [];
	foreach ( $db->pdo->query( "SELECT * FROM eql_drop_entries JOIN eql_drop_scopes ON den_scope=dsc_id WHERE den_zone='Visit fixture' ORDER BY den_instance" ) as $row ) {
		$result[$row['den_instance']] = array_map( 'intval', [ $row['den_reports'], $row['den_quantity'], $row['den_contributors'], $row['dsc_reports'] ] );
	}
	return $result;
};
$initialCounts = [ 'raid' => [ 1, 2, 1, 1 ], 'unknown' => [ 3, 6, 2, 3 ] ];
check( $writer->supportsSupplements() && $counts() === $initialCounts, 'Only corpse loot counted before answer.' );
refuses( fn () => $send( 'facts_001', $answers, true ), 'eoz-batch-conflict' );
$db->failInsert = 'eql_eoz_batches';
refuses( fn () => $send( 'answer_001', $answers, true ), 'synthetic-transaction-failure' );
$db->failInsert = null;
check( $counts() === $initialCounts && !$db->selectField( 'eql_eoz_details', 'COUNT(*)', [], __METHOD__ ), 'Receipt failure rolls back moves and answers.' );
check( $send( 'answer_001', $answers, true )['accepted'] === array_column( $answers, 'id' ), 'Accept missing details once for loot and kills.' );
check( $counts() === [ 'raid' => [ 2, 4, 1, 2 ], 'unknown' => [ 2, 4, 2, 2 ] ], 'Merged destination preserves distinct contributor and remaining source memberships.' );
check( $send( 'answer_001', $answers, true )['duplicates'] === array_column( $answers, 'id' )
	&& $send( 'answer_002', $answers, true )['duplicates'] === array_column( $answers, 'id' ), 'Both retry forms are idempotent.' );
check( $send( 'facts_001', $facts )['duplicates'] === array_column( $facts, 'id' )
	&& $send( 'facts_003', $facts )['duplicates'] === array_column( $facts, 'id' ), 'Old clients retry original uploads unchanged after answers.' );
$mixed = $send( 'answer_003', [ $answer( 930001, 'normal' ), $answer( 930002 ), $answer( 930003, 'normal' ),
	$answer( 930006 ), $answer( 930007 ) + [ 'characterName' => 'No' ], $answer( 930008, 'unknown' ) ], true );
check( $mixed['accepted'] === [ $facts[1]['id'] ] && $mixed['conflicts'] === [ $facts[0]['id'], $facts[2]['id'] ]
	&& array_column( $mixed['rejected'], 'code' ) === [ 'unsupported-field', 'invalid-instance', 'unknown-event' ],
	'Actor isolation, immutable original and supplemented answers, allowlisted fields and exact receipt partitions.' );
check( $counts() === [ 'raid' => [ 3, 6, 1, 3 ], 'unknown' => [ 1, 2, 1, 1 ] ], 'Last contribution from one actor left the unknown scope.' );
$send( 'answer_004', [ $answer( 930006 ) ], true, $otherUser );
check( $counts() === [ 'raid' => [ 4, 8, 2, 4 ] ] && $db->selectField( 'eql_eoz_state', 'eos_events', [], __METHOD__ ) === $eventCount,
	'Empty scope removed and distinct contributor, report, quantity and global counts balance.' );
check( $db->pdo->query( "SELECT eoo_hash,eoo_payload FROM eql_eoz_observations WHERE eoo_batch='facts_001' ORDER BY eoo_id" )->fetchAll( \PDO::FETCH_NUM ) === $rawBefore,
	'Raw facts and event hashes never change.' );
Store::deactivate( $db );
$recent = new \EQLClientData\DropDatabaseRepository( new Provider( $db ), new WANObjectCache() );
$page = $recent->getSummary( [ 'zone' => 'Visit fixture' ] );
check( count( $page['rows'] ) === 1 && $page['rows'][0]['instance'] === 'raid' && $page['rows'][0]['reports'] === 4
	&& count( $recent->getDetail( $page['rows'][0]['entryId'], $page['snapshot'] )['rows'] ) === 4, 'Fallback history and summary use the same answers.' );
$missing = event( 930010, [ 'zone' => '', 'instance' => 'unknown', 'quantity' => 4, 'characterName' => 'Opted In' ] );
$unsourced = event( 930011, [ 'npc' => '', 'zone' => '', 'sourceKind' => 'unknown' ] );
$send( 'facts_004', [ $missing, $unsourced ] );
$details = [ [ 'id' => $missing['id'], 'zone' => 'Missing zone fixture', 'tier' => 0 ],
	[ 'id' => $unsourced['id'], 'zone' => 'Missing zone fixture', 'npc' => 'A guessed guardian' ] ];
check( count( $send( 'answer_005', $details, true )['accepted'] ) === 2, 'Fill blank source metadata without changing provenance.' );
$more = [ $answer( 930010, 'normal' ) + [ 'tier' => 0, 'server' => 'Example' ] ];
check( $send( 'answer_006', $more, true )['accepted'] === [ $missing['id'] ], 'Add a second detail in a later batch, with tier zero unchanged.' );
check( $send( 'answer_007', $more, true )['duplicates'] === [ $missing['id'] ], 'Identical multi-field supplement is a duplicate.' );
$invalid = $send( 'answer_008', [ [ 'id' => $missing['id'], 'tier' => 1 ],
	[ 'id' => $unsourced['id'], 'npc' => 'Other', 'tier' => 1 ], [ 'id' => $facts[3]['id'], 'tier' => 0 ],
	[ 'id' => $facts[1]['id'], 'zone' => ' ' ], [ 'id' => $facts[2]['id'], 'quantity' => 2 ],
	[ 'id' => $facts[4]['id'], 'sourceKind' => 'explicit-corpse' ], [ 'id' => $facts[0]['id'] ] ], true );
check( count( $invalid['conflicts'] ) === 2 && count( $invalid['rejected'] ) === 5, 'Cannot change tier, promote a source, edit a quantity, or send an empty detail.' );
check( $send( 'answer_009', [ [ 'id' => $unsourced['id'], 'tier' => 2 ] ], true )['accepted'] === [ $unsourced['id'] ],
	'A conflicting partial answer writes none of its fields.' );
$testView = static function () use ( $db ) {
	$repo = new \EQLClientData\DropDatabaseRepository( new Provider( $db ), new WANObjectCache() );
	$page = $repo->getSummary( [ 'zone' => 'Missing zone fixture' ] );
	$row = $page['rows'][0];
	check( count( $page['rows'] ) === 1 && $row['instance'] === 'normal' && $row['quantity'] === 4 && $row['reports'] === 1,
		'Only the explicit corpse report became eligible after the missing zone arrived.' );
	$details = $repo->getDetail( $row['entryId'], $page['snapshot'] );
	check( count( $details['rows'] ) === 1 && $details['rows'][0]['characterName'] === 'Opted In', 'Preserve original consent in history.' );
};
$testView();
Store::backfill( $db );
$testView();
echo 'Cumulative drops: ' . $checks . ' checks passed using ' . ( $mysql ? 'isolated MariaDB/InnoDB REPEATABLE READ' : 'SQLite SQL fixture' ) . ".\n";
echo 'Measured 1000-row maximum chunk: ' . round( $maximumChunkMs, 1 ) . 'ms; final completeness fence: ' . round( $fenceMs, 1 ) . "ms. Fixture timing is not production capacity evidence.\n";
echo 'DB version: ' . $db->pdo->getAttribute( PDO::ATTR_SERVER_VERSION ) . '; first history25: ' . round( $firstMs, 1 ) . 'ms; deep history@' . $deepOffset . ': ' . round( $deepMs, 1 ) . "ms.\n";
}
