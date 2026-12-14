<?php
declare( strict_types = 1 );
namespace EQLClientData;

use Wikimedia\Rdbms\Subquery;

/** Indexed aggregate pages and bounded submission reads; no raw history or member-list cache. */
final class CumulativeDropReader {
	public const SNAPSHOT_TTL = 300;
	public function __construct( private readonly \WANObjectCache $cache ) {}

	/** Physical entry names are VARBINARY. Match the suffix as text, then group byte-exactly. */
	private static function baseItemSql( string $column ): string {
		$suffix = DropObservationSummary::RANK_SUFFIX;
		$base = "CAST(REGEXP_REPLACE(CONVERT($column USING utf8mb4) COLLATE utf8mb4_general_ci, '$suffix', '') AS BINARY)";
		return "CASE WHEN INSTR($column,'+') = 0 THEN $column ELSE COALESCE(NULLIF($base,''),$column) END";
	}

	/**
	 * Full, public Eye of Zomm export. Read only aggregates, without a submission
	 * manifest or a fallback to a recent window. Check readiness, scope coverage
	 * and the per-scope denominators in the same snapshot as the item counts.
	 *
	 * @return array{drops: array<string,list<array>>, count: int} Count is scoped base items.
	 */
	public static function exportObservedDrops( $db ): array {
		$scopeCount = new Subquery( $db->selectSQLText(
			'eql_drop_scopes', [ 'scope_count' => 'COUNT(*)' ], [], __METHOD__
		) );
		$records = $db->select( [
			'e' => 'eql_drop_entries', 's' => 'eql_drop_scopes', 'd' => 'eql_drop_state', 't' => $scopeCount
		], [
			'npc' => 'MAX(e.den_npc)', 'zone' => 'MAX(e.den_zone)', 'instance' => 'MAX(e.den_instance)',
			'base_item' => self::baseItemSql( 'e.den_item' ), 'reports' => 'SUM(e.den_reports)',
			'quantity' => 'SUM(e.den_quantity)', 'total_reports' => 'MAX(s.dsc_reports)',
			'scope_count' => 'MAX(t.scope_count)'
		], [], __METHOD__, [
			'GROUP BY' => 'e.den_scope,base_item', 'ORDER BY' => 'npc,zone,instance,base_item'
		], [
			's' => [ 'LEFT JOIN', 's.dsc_id=e.den_scope' ],
			'd' => [ 'INNER JOIN', 'd.dps_id=1 AND d.dps_ready=1' ],
			't' => [ 'INNER JOIN', '1=1' ]
		] );

		$drops = [];
		$count = $scopes = $remaining = 0;
		$previous = null;
		foreach ( $records as $record ) {
			$npc = $record->npc;
			$key = [ $npc, $record->zone, $record->instance ];
			if ( $previous !== $key ) {
				$total = (int)$record->total_reports;
				if ( $remaining !== 0 || $total < 1 || $npc === '' || $record->zone === '' ||
					!in_array( $record->instance, [ 'normal', 'raid', 'unknown' ], true ) ) {
					throw new \RuntimeException( 'Incomplete observed drop scope.' );
				}
				// Group by the stored zone before splitting out Sebilis difficulty.
				$display = DropIdentity::display( [ 'zone' => $record->zone ] );
				$scope = [ 'zone' => $display['zone'], 'instance' => $record->instance ];
				if ( isset( $display['difficulty'] ) ) { $scope['difficulty'] = $display['difficulty']; }
				$drops[$npc][] = $scope + [ 'totalReports' => $total, 'items' => [] ];
				$index = array_key_last( $drops[$npc] );
				$previous = $key;
				$remaining = $total;
				$scopes++;
			}
			$reports = (int)$record->reports;
			$quantity = (int)$record->quantity;
			if ( $record->base_item === '' || $reports < 1 || $reports > $remaining || $quantity < $reports ) {
				throw new \RuntimeException( 'Invalid observed drop aggregate.' );
			}
			$remaining -= $reports;
			$drops[$npc][$index]['items'][] = [ 'item' => $record->base_item, 'reports' => $reports, 'quantity' => $quantity ];
			$count++;
		}
		if ( !$count || $remaining !== 0 || $scopes !== (int)$record->scope_count ) {
			throw new \RuntimeException( 'Observed drop table is empty, incomplete or not ready.' );
		}
		return [ 'drops' => $drops, 'count' => $count ];
	}

	public function summary( $db, array $filters, array $contains = [] ): array {
		$item = self::baseItemSql( 'e.den_item' );
		$conditions = [];
		foreach ( [ 'zone', 'npc', 'instance' ] as $field ) {
			if ( $filters[$field] !== '' ) {
				$conditions['e.den_' . $field] = $field === 'zone' && $filters[$field] === 'Old Sebilis'
					? DropIdentity::SEBILIS : $filters[$field];
			}
		}
		if ( $filters['item'] !== '' ) {
			// Narrow the indexed raw names first, including ranks with or without a space.
			$conditions[] = 'e.den_item ' . $db->buildLike( $filters['item'], $db->anyString() );
			$conditions[] = $item . ' = ' . $db->addQuotes( $filters['item'] );
		}
		foreach ( [ 'zone', 'npc', 'item' ] as $field ) {
			if ( !isset( $contains[$field] ) ) { continue; }
			// Stored names are VARBINARY; LOWER(binary) alone would not fold UTF-8 text.
			$column = $field === 'item' ? $item : 'e.den_' . $field;
			$conditions[] = "LOWER(CONVERT($column USING utf8mb4)) COLLATE utf8mb4_bin " .
				$db->buildLike( $db->anyString(), mb_strtolower( $contains[$field], 'UTF-8' ), $db->anyString() );
		}
		if ( $filters['q'] !== '' ) {
			// A search matching a suffix alone must never select a partial numerator.
			$conditions[] = "LOWER(CONVERT(CONCAT(e.den_zone,' ',e.den_npc,' ',$item) USING utf8mb4)) COLLATE utf8mb4_bin " .
				$db->buildLike( $db->anyString(), mb_strtolower( $filters['q'], 'UTF-8' ), $db->anyString() );
		}
		// The scope is a fixed 64-byte key. Count and page the same base identities.
		$total = (int)$db->selectField( [ 'e' => 'eql_drop_entries' ],
			"COUNT(DISTINCT CONCAT(e.den_scope,$item))", $conditions, __METHOD__ );
		$records = $filters['offset'] >= $total ? [] : $this->groupedPage( $db, $filters, $conditions, $item );
		$rows = []; $details = [];
		foreach ( $records as $record ) {
			$id = DropObservationSummary::itemEntryId( $record->den_zone, $record->den_npc, $record->base_item, $record->den_instance );
			$rows[] = [ 'entryId' => $id, 'zone' => $record->den_zone, 'npc' => $record->den_npc, 'item' => $record->base_item,
				'zoneTitle' => $record->den_zone_title, 'npcTitle' => $record->den_npc_title,
				'itemTitle' => $record->has_title ? $record->base_item : null,
				'instance' => $record->den_instance, 'reports' => (int)$record->den_reports, 'quantity' => (int)$record->den_quantity,
				'contributors' => (int)$record->den_contributors, 'totalReports' => (int)$record->dsc_reports,
				'reportShare' => 100.0 * (int)$record->den_reports / (int)$record->dsc_reports ];
			// At most one tiny boundary per displayed entry, never one ID per submission.
			$details[$id] = [ 'revision' => (int)$record->den_revision, 'reports' => (int)$record->den_reports ];
			if ( $record->variants > 1 || $id !== 'drop_' . $record->den_id ) {
				$details[$id] += [ 'scope' => $record->den_scope, 'item' => $record->base_item ];
			}
		}
		$identity = [ CumulativeDropStore::VERSION, DropObservationSummary::MIN_REPORTS, $filters, $rows, $details ];
		if ( $contains ) { $identity[] = $contains; }
		$token = hash( 'sha256', json_encode( $identity, JSON_THROW_ON_ERROR ) );
		try { $saved = $this->cache->set( $this->key( $token ), $details, self::SNAPSHOT_TTL ); }
		catch ( \Throwable $error ) { $saved = false; }
		return [ 'available' => true, 'snapshot' => $token, 'historyMode' => 'cumulative', 'cumulativeStatus' => 'ready',
			'detailsAvailable' => (bool)$saved,
			'windowLimit' => null, 'windowed' => false, 'rows' => $rows, 'totalRows' => $total,
			'offset' => $filters['offset'], 'limit' => $filters['limit'], 'hasMore' => $filters['offset'] + count( $rows ) < $total ];
	}

	private function groupedPage( $db, array $filters, array $conditions, string $item ): iterable {
		$page = new Subquery( $db->selectSQLText( [ 'e' => 'eql_drop_entries' ], [
			'e.den_scope', 'base_item' => $item, 'variants' => 'COUNT(*)', 'den_id' => 'MIN(e.den_id)',
			'den_zone' => 'MAX(e.den_zone)', 'den_npc' => 'MAX(e.den_npc)', 'den_instance' => 'MAX(e.den_instance)',
			'den_zone_title' => 'MAX(e.den_zone_title)', 'den_npc_title' => 'MAX(e.den_npc_title)',
			'has_title' => 'COUNT(e.den_item_title)', 'den_revision' => 'MAX(e.den_revision)',
			'den_reports' => 'SUM(e.den_reports)', 'den_quantity' => 'SUM(e.den_quantity)',
			'single_contributors' => 'MAX(e.den_contributors)'
		], $conditions, __METHOD__, [
			'GROUP BY' => 'e.den_scope,base_item', 'ORDER BY' => 'den_zone,den_npc,den_instance,base_item',
			'LIMIT' => $filters['limit'], 'OFFSET' => $filters['offset']
		] ) );
		// Never multiply reports by actor membership. Only re-count actors for
		// multi-entry groups on this page, in the same statement snapshot.
		$actors = new Subquery( $db->selectSQLText(
			[ 'x' => 'eql_drop_entries', 'c' => 'eql_drop_contributors' ], 'COUNT(DISTINCT c.dco_actor)',
			[ 'x.den_scope=e.den_scope', self::baseItemSql( 'x.den_item' ) . '=e.base_item' ],
			__METHOD__, [], [ 'c' => [ 'INNER JOIN', 'c.dco_entry=x.den_id' ] ]
		) );
		return $db->select( [ 'e' => $page, 's' => 'eql_drop_scopes' ], [
			'e.*', 's.dsc_reports', 'den_contributors' => "CASE WHEN e.variants=1 THEN e.single_contributors ELSE $actors END"
		], [], __METHOD__, [ 'ORDER BY' => 'e.den_zone,e.den_npc,e.den_instance,e.base_item' ],
			[ 's' => [ 'INNER JOIN', 's.dsc_id=e.den_scope' ] ] );
	}

	public function npcPool( $db, string $npc, int $offset, int $limit ): array {
		$conditions = [ 'den_npc' => $npc ];
		$item = self::baseItemSql( 'den_item' );
		// Read both aggregates in a single snapshot. Each eligible report belongs to
		// one item row, so summing those counts includes every scope exactly once.
		$totals = new Subquery( $db->selectSQLText( 'eql_drop_entries', [
			'total_reports' => 'SUM(den_reports)', 'item_count' => "COUNT(DISTINCT $item)"
		], $conditions, __METHOD__ ) );
		$items = new Subquery( $db->selectSQLText( 'eql_drop_entries', [
			'base_item' => $item, 'npc_title' => 'MAX(den_npc_title)', 'has_title' => 'COUNT(den_item_title)',
			'reports' => 'SUM(den_reports)', 'quantity' => 'SUM(den_quantity)'
		], $conditions, __METHOD__, [
			'GROUP BY' => 'base_item', 'ORDER BY' => 'base_item', 'LIMIT' => $limit, 'OFFSET' => $offset
		] ) );
		$records = $db->select( [ 'totals' => $totals, 'items' => $items ], [ 'totals.*', 'items.*' ],
			[], __METHOD__, [ 'ORDER BY' => 'items.base_item' ], [ 'items' => [ 'LEFT JOIN', '1=1' ] ] );
		$rows = [];
		$total = 0;
		foreach ( $records as $record ) {
			$total = (int)$record->item_count;
			if ( $record->base_item === null ) { continue; } // Retain the item count when the page is empty.
			$reports = (int)$record->reports;
			$totalReports = (int)$record->total_reports;
			$rows[] = [ 'npc' => $npc, 'npcTitle' => $record->npc_title, 'item' => $record->base_item,
				'itemTitle' => $record->has_title ? $record->base_item : null, 'reports' => $reports, 'quantity' => (int)$record->quantity,
				'totalReports' => $totalReports, 'reportShare' => 100.0 * $reports / $totalReports ];
		}
		return [ 'rows' => $rows, 'totalRows' => $total ];
	}

	public function detail( $db, string $entryId, string $token, int $offset, int $limit ): array {
		try { $manifest = $this->cache->get( $this->key( $token ) ); }
		catch ( \Throwable $error ) { $manifest = false; }
		if ( !is_array( $manifest ) ) { throw new \RuntimeException( 'eqldrops-detail-stale' ); }
		$boundary = $manifest[$entryId] ?? null;
		if ( !$boundary ) { throw new \RuntimeException( 'eqldrops-detail-unavailable' ); }
		if ( isset( $boundary['scope'], $boundary['item'] ) ) {
			// The sequence is globally increasing. A later rank (even for a
			// reconciled older observation) cannot enter an open snapshot.
			$conditions = [ 'den_scope' => $boundary['scope'],
				self::baseItemSql( 'den_item' ) . ' = ' . $db->addQuotes( $boundary['item'] ) ];
			$fields = [ 'den_reports' => 'SUM(den_reports)', 'den_revision' => 'MAX(den_revision)' ];
		} else {
			// Ordinary single entries and pre-rollup snapshots keep the direct lookup.
			$conditions = [ 'den_id' => substr( $entryId, 5 ) ];
			$fields = [ 'den_reports', 'den_revision' ];
		}
		$entry = $db->selectRow( 'eql_drop_entries', $fields, $conditions, __METHOD__ );
		if ( !$entry || (int)$entry->den_reports < DropObservationSummary::MIN_REPORTS ||
			(int)$entry->den_reports < $boundary['reports'] || (int)$entry->den_revision < $boundary['revision'] ) {
			throw new \RuntimeException( 'eqldrops-detail-stale' );
		}
		if ( $offset >= $boundary['reports'] ) {
			return [ 'rows' => [], 'totalRows' => $boundary['reports'], 'offset' => $offset, 'limit' => $limit, 'hasMore' => false ];
		}
		$conditions[] = 'dpr_sequence <= ' . (int)$boundary['revision'];
		$records = $db->select( [ 'e' => 'eql_drop_entries', 'r' => 'eql_drop_records' ],
			[ 'dpr_observed', 'dpr_received', 'dpr_quantity', 'dpr_character' ], $conditions, __METHOD__,
			[ 'ORDER BY' => 'dpr_observation DESC', 'LIMIT' => $limit, 'OFFSET' => $offset ],
			[ 'r' => [ 'INNER JOIN', 'dpr_entry=den_id' ] ] );
		$rows = [];
		foreach ( $records as $record ) {
			$rows[] = [ 'observedAt' => $record->dpr_observed, 'receivedAt' => $record->dpr_received,
				'quantity' => (int)$record->dpr_quantity, 'characterName' => $record->dpr_character, 'sourceKind' => 'explicit-corpse' ];
		}
		if ( count( $rows ) !== max( 0, min( $limit, $boundary['reports'] - $offset ) ) ) { throw new \RuntimeException( 'eqldrops-detail-stale' ); }
		return [ 'rows' => $rows, 'totalRows' => $boundary['reports'], 'offset' => $offset, 'limit' => $limit,
			'hasMore' => $offset + count( $rows ) < $boundary['reports'] ];
	}

	private function key( string $token ): string { return $this->cache->makeKey( 'eqldrops', CumulativeDropStore::VERSION, 'detail', $token ); }
}
