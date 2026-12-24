<?php

declare( strict_types = 1 );

namespace EQLClientData;

use InvalidArgumentException;
use RuntimeException;
use WANObjectCache;
use Wikimedia\Rdbms\IConnectionProvider;

/** Bounded read-only projection. The existing private ingestion rows are never modified. */
final class DropDatabaseRepository {
	public const WINDOW_LIMIT = 100000;
	public const READ_CHUNK_SIZE = 500;
	public const CACHE_SECONDS = 300;
	public const FILTER_MAX_CHARS = 256;

	public function __construct(
		private readonly IConnectionProvider $dbProvider,
		private readonly WANObjectCache $cache,
		private readonly array $aliases = [],
		private readonly ?DropItemPages $itemPages = null
	) {
	}

	/** Exact source filters plus a literal case-insensitive text search; paginate after grouping. */
	public function getSummary( array $filters = [] ): array {
		return $this->summary( $this->filters( $filters ) );
	}

	/** Inline NPC loot uses one report pool regardless of zone or instance. */
	public function getNpcPool( array $filters ): array {
		if ( array_diff( array_keys( $filters ), [ 'npc', 'offset', 'limit' ] ) ) {
			throw new InvalidArgumentException( 'badvalue' );
		}
		$filters = $this->filters( $filters );
		$npc = $filters['npc'];
		if ( $npc === '' ) { throw new InvalidArgumentException( 'badvalue' ); }
		$offset = $filters['offset'];
		$limit = $filters['limit'];
		$metadata = [ 'pool' => 'npc', 'snapshot' => null, 'detailsAvailable' => false ];

		$db = $this->dbProvider->getPrimaryDatabase();
		$cumulative = CumulativeDropStore::state( $db );
		if ( $cumulative && $cumulative->dps_ready ) {
			$metadata += [ 'historyMode' => 'cumulative', 'cumulativeStatus' => 'ready', 'windowLimit' => null, 'windowed' => false ];
			$page = ( new CumulativeDropReader( $this->cache ) )->npcPool( $db, $npc, $offset, $limit );
		} else {
			$snapshot = $this->snapshot();
			if ( !$snapshot['available'] ) { return $metadata + self::unavailable( $filters ); }
			$metadata += [ 'historyMode' => 'recent-window', 'cumulativeStatus' => $cumulative ? 'backfilling' : 'not-installed',
				'windowLimit' => self::WINDOW_LIMIT, 'windowed' => $snapshot['windowed'] ];
			$page = self::recentNpcPool( $snapshot['rows'], $npc, $offset, $limit );
		}

		if ( $this->itemPages ) { $page['rows'] = $this->itemPages->annotate( $page['rows'] ); }
		$reverse = [];
		foreach ( $this->aliases as $source => $target ) { $reverse[mb_strtolower( $target, 'UTF-8' )][] = (string)$source; }
		foreach ( $page['rows'] as &$row ) {
			$key = mb_strtolower( $row['item'], 'UTF-8' );
			if ( isset( $reverse[$key] ) ) {
				$row['itemAliases'] = $reverse[$key];
			}
		}
		unset( $row );
		return $metadata + $page + [ 'available' => true, 'offset' => $offset, 'limit' => $limit,
			'hasMore' => $offset + count( $page['rows'] ) < $page['totalRows'] ];
	}

	private static function recentNpcPool( array $sourceRows, string $npc, int $offset, int $limit ): array {
		$items = [];
		$totalReports = 0;
		foreach ( $sourceRows as $row ) {
			if ( $row['npc'] !== $npc ) { continue; }
			$item = mb_strtolower( $row['item'], 'UTF-8' );
			$items[$item] ??= [
				'npc' => $npc, 'npcTitle' => null, 'item' => $row['item'], 'itemTitle' => null, 'reports' => 0, 'quantity' => 0
			];
			$items[$item]['npcTitle'] ??= $row['npcTitle'];
			if ( $row['itemTitle'] !== null && ( $items[$item]['itemTitle'] === null ||
				strcmp( $row['itemTitle'], $items[$item]['itemTitle'] ) < 0 ) ) {
				$items[$item]['itemTitle'] = $row['itemTitle'];
			}
			if ( $items[$item]['itemTitle'] !== null || strcmp( $row['item'], $items[$item]['item'] ) < 0 ) {
				$items[$item]['item'] = $items[$item]['itemTitle'] ?? $row['item'];
			}
			$items[$item]['reports'] += $row['reports'];
			$items[$item]['quantity'] += $row['quantity'];
			// Each eligible report is in exactly one source/item row, including singletons.
			$totalReports += $row['reports'];
		}
		usort( $items, static fn ( $a, $b ) => strcmp( $a['item'], $b['item'] ) );
		$rows = [];
		foreach ( array_slice( $items, $offset, $limit ) as $item ) {
			$rows[] = $item + [ 'totalReports' => $totalReports, 'reportShare' => 100.0 * $item['reports'] / $totalReports ];
		}
		return [ 'rows' => $rows, 'totalRows' => count( $items ) ];
	}

	/** Browser fields search within each subject; API identity filters stay exact. */
	public function searchSummary( array $filters = [] ): array {
		$filters = $this->filters( $filters );$contains = [];
		foreach ( [ 'zone', 'npc', 'item' ] as $field ) {
			if ( $filters[$field] !== '' ) { $contains[$field] = $filters[$field];$filters[$field] = ''; }
		}
		return $this->summary( $filters, $contains );
	}

	private function summary( array $filters, array $contains = [] ): array {
		$summary = $this->readSummary( $filters, $contains );
		if ( $this->itemPages ) { $summary['rows'] = $this->itemPages->annotate( $summary['rows'] ); }
		$summary['rows'] = array_map( [ DropIdentity::class, 'display' ], $summary['rows'] );
		return $summary;
	}

	private function readSummary( array $filters, array $contains ): array {
		$db = $this->dbProvider->getPrimaryDatabase();
		$cumulative = CumulativeDropStore::state( $db );
		if ( $cumulative && $cumulative->dps_ready ) { return ( new CumulativeDropReader( $this->cache ) )->summary( $db, $filters, $contains ); }
		$snapshot = $this->snapshot();
		if ( !$snapshot['available'] ) { return self::unavailable( $filters ); }
		$rows = array_values( array_filter( $snapshot['rows'], static fn ( array $row ): bool => self::matches( $row, $filters, $contains ) ) );
		$total = count( $rows );
		return [
			'available' => true, 'snapshot' => $snapshot['snapshot'], 'historyMode' => 'recent-window',
			'cumulativeStatus' => $cumulative ? 'backfilling' : 'not-installed', 'windowLimit' => self::WINDOW_LIMIT, 'windowed' => $snapshot['windowed'],
			'rows' => array_slice( $rows, $filters['offset'], $filters['limit'] ), 'totalRows' => $total,
			'offset' => $filters['offset'], 'limit' => $filters['limit'],
			'hasMore' => $filters['offset'] + $filters['limit'] < $total
		];
	}

	/** Publish only a bounded allowlist from a currently public, snapshot-bound entry. */
	public function getDetail( string $entryId, string $token, int $offset = 0, int $limit = 25 ): array {
		if ( !preg_match( '/^drop_[a-f0-9]{64}$/D', $entryId ) || !preg_match( '/^[a-f0-9]{64}$/D', $token ) ||
			$offset < 0 || $limit < 1 || $limit > 50 ) { throw new InvalidArgumentException( 'badvalue' ); }
		$db = $this->dbProvider->getPrimaryDatabase();
		$cumulative = CumulativeDropStore::state( $db );
		if ( $cumulative && $cumulative->dps_ready ) { return ( new CumulativeDropReader( $this->cache ) )->detail( $db, $entryId, $token, $offset, $limit ); }
		$snapshot = $this->snapshot();
		if ( !$snapshot['available'] ) { throw new RuntimeException( 'eqldrops-detail-unavailable' ); }
		if ( !hash_equals( $snapshot['snapshot'], $token ) ) { throw new RuntimeException( 'eqldrops-detail-stale' ); }
		$members = $snapshot['members'][$entryId] ?? null;
		if ( !$members ) { throw new RuntimeException( 'eqldrops-detail-unavailable' ); }
		$ids = array_slice( $members, $offset, $limit );
		$rows = [];
		if ( $ids ) {
			$groupItem = null;
			foreach ( $snapshot['rows'] as $group ) {
				if ( $group['entryId'] === $entryId ) { $groupItem = $group['item']; break; }
			}
			if ( $groupItem === null ) { throw new RuntimeException( 'eqldrops-detail-stale' ); }
			$db = $this->dbProvider->getPrimaryDatabase();
			$records = $db->select( 'eql_eoz_observations', [ 'eoo_id', 'eoo_actor', 'eoo_payload', 'eoo_received' ],
				[ 'eoo_kind' => 'loot', 'eoo_id' => $ids ], __METHOD__, [ 'ORDER BY' => 'eoo_id DESC', 'LIMIT' => $limit ] );
			foreach ( $records as $record ) {
				$detail = DropObservationSummary::detail( (array)$record, $entryId, $this->aliases, $groupItem );
				if ( $detail === null ) { throw new RuntimeException( 'eqldrops-detail-stale' ); }
				$rows[] = $detail;
			}
			if ( count( $rows ) !== count( $ids ) ) { throw new RuntimeException( 'eqldrops-detail-stale' ); }
		}
		return [ 'rows' => $rows, 'totalRows' => count( $members ), 'offset' => $offset, 'limit' => $limit,
			'hasMore' => $offset + $limit < count( $members ) ];
	}

	private function snapshot(): array {
		$db = $this->dbProvider->getPrimaryDatabase();
		if ( !$db->tableExists( 'eql_eoz_observations', __METHOD__ ) ) {
			return [ 'available' => false ];
		}
		// Admission policy belongs in the read cache, not the stored cumulative format.
		$key = $this->cache->makeKey( 'eqldrops', 'summary4-item-case', hash( 'sha256', json_encode( $this->aliases ) ), self::WINDOW_LIMIT, DropObservationSummary::MIN_REPORTS );
		return $this->cache->getWithSetCallback( $key, self::CACHE_SECONDS,
			function ( $oldValue, &$ttl, array &$setOpts ) use ( $db ): array {
				// Keyset chunks bound raw payload memory and share one descending snapshot.
				// Newly received rows cannot enter once the first chunk establishes the cursor.
				$windowed = false;
				$bounded = static function () use ( $db, &$windowed ): \Generator {
					$count = 0;
					$cursor = null;
					$tables = 'eql_eoz_observations';
					$fields = [ 'eoo_id', 'eoo_actor', 'eoo_payload' ];
					$joins = [];
					if ( $db->tableExists( 'eql_drop_records', __METHOD__ ) ) {
						$tables = [ 'o' => $tables, 'r' => 'eql_drop_records' ];
						$fields = array_merge( $fields, [ 'dpr_observation', 'dpr_entry' ] );
						$joins = [ 'r' => [ 'LEFT JOIN', 'dpr_observation=eoo_id' ] ];
					}
					while ( $count <= self::WINDOW_LIMIT ) {
						$conditions = [ 'eoo_kind' => 'loot' ];
						if ( $cursor !== null ) { $conditions[] = 'eoo_id < ' . $cursor; }
						$limit = min( self::READ_CHUNK_SIZE, self::WINDOW_LIMIT + 1 - $count );
						$records = $db->select( $tables, $fields, $conditions, __METHOD__,
							[ 'ORDER BY' => 'eoo_id DESC', 'LIMIT' => $limit ], $joins );
						$inChunk = 0;
						foreach ( $records as $record ) {
							if ( ++$count > self::WINDOW_LIMIT ) { $windowed = true; return; }
							$id = (int)( (array)$record )['eoo_id'];
							if ( $id < 1 || $cursor !== null && $id >= $cursor ) {
								throw new \RuntimeException( 'drop-database-cursor' );
							}
							$cursor = $id;
							$inChunk++;
							// Retain quarantine decisions even while a partial projection falls back.
							$row = (array)$record;
							if ( isset( $row['dpr_observation'] ) && $row['dpr_entry'] === null ) { continue; }
							yield $record;
						}
						if ( $inChunk < $limit ) { return; }
					}
				};
				$projection = DropObservationSummary::project( $bounded(), $this->aliases );
				$token = hash( 'sha256', json_encode( [ 'schema4-item-case', DropObservationSummary::MIN_REPORTS, $projection ], JSON_THROW_ON_ERROR ) );
				return [ 'available' => true, 'snapshot' => $token, 'windowed' => $windowed ] + $projection;
			} );
	}

	private function filters( array $filters ): array {
		if ( array_diff( array_keys( $filters ), [ 'zone', 'npc', 'item', 'instance', 'q', 'offset', 'limit' ] ) ) {
			throw new InvalidArgumentException( 'badvalue' );
		}
		foreach ( [ 'zone', 'npc', 'item', 'instance', 'q' ] as $name ) {
			$value = $filters[$name] ?? '';
			if ( !is_string( $value ) || !preg_match( '//u', $value ) ||
				mb_strlen( $value, 'UTF-8' ) > self::FILTER_MAX_CHARS || preg_match( '/[\x00-\x1f\x7f]/u', $value ) ) {
				throw new InvalidArgumentException( 'badvalue' );
			}
			$filters[$name] = trim( $value );
		}
		$item = DropObservationSummary::baseItem( $filters['item'] );
		$filters['item'] = $this->aliases[$item] ?? $item;
		$filters['zone'] = DropIdentity::zone( $filters['zone'] ) ?? $filters['zone'];
		$filters['q'] = DropIdentity::zone( $filters['q'] ) ?? $this->aliases[$filters['q']] ?? $filters['q'];
		if ( $filters['instance'] !== '' && !in_array( $filters['instance'], [ 'normal', 'raid', 'unknown' ], true ) ) {
			throw new InvalidArgumentException( 'badvalue' );
		}
		foreach ( [ 'offset' => [ 0, PHP_INT_MAX, 0 ], 'limit' => [ 1, 500, 50 ] ] as $name => [ $min, $max, $default ] ) {
			$value = $filters[$name] ?? $default;
			if ( !is_int( $value ) || $value < $min || $value > $max ) { throw new InvalidArgumentException( 'badvalue' ); }
			$filters[$name] = $value;
		}
		return $filters;
	}

	private static function matches( array $row, array $filters, array $contains = [] ): bool {
		foreach ( [ 'zone', 'npc', 'item', 'instance' ] as $name ) {
			if ( $name === 'item' && mb_strtolower( $row[$name], 'UTF-8' ) === mb_strtolower( $filters[$name], 'UTF-8' ) ) { continue; }
			if ( $name === 'zone' && $filters[$name] === 'Old Sebilis' && in_array( $row['zone'], DropIdentity::SEBILIS, true ) ) { continue; }
			if ( $filters[$name] !== '' && $row[$name] !== $filters[$name] &&
				( $row[$name . 'Title'] ?? null ) !== $filters[$name] ) { return false; }
		}
		foreach ( $contains as $field => $needle ) {
			if ( mb_stripos( $row[$field], $needle, 0, 'UTF-8' ) === false &&
				mb_stripos( $row[$field . 'Title'] ?? '', $needle, 0, 'UTF-8' ) === false ) { return false; }
		}
		return $filters['q'] === '' || mb_stripos( implode( ' ', [ $row['zone'], $row['npc'], $row['item'] ] ), $filters['q'], 0, 'UTF-8' ) !== false;
	}

	private static function unavailable( array $filters ): array {
		return [ 'available' => false, 'snapshot' => null, 'windowLimit' => self::WINDOW_LIMIT, 'windowed' => false,
			'rows' => [], 'totalRows' => 0, 'offset' => $filters['offset'], 'limit' => $filters['limit'], 'hasMore' => false ];
	}
}
