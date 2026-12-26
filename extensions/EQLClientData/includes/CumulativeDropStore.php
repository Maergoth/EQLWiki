<?php
declare( strict_types = 1 );
namespace EQLClientData;

/** Rebuildable, exact all-history projection. Every write shares ingestion's transaction/lock. */
final class CumulativeDropStore {
	public const TABLES = [ 'eql_drop_state', 'eql_drop_scopes', 'eql_drop_entries', 'eql_drop_records', 'eql_drop_contributors' ];
	public const VERSION = 'cumulative-v1';

	public static function state( $db ): ?object {
		$present = 0;
		foreach ( self::TABLES as $table ) { $present += (int)$db->tableExists( $table, __METHOD__ ); }
		if ( !$present ) { return null; }
		if ( $present !== count( self::TABLES ) ) { throw new \RuntimeException( 'eoz-schema-unavailable' ); }
		$state = $db->selectRow( 'eql_drop_state', '*', [ 'dps_id' => 1 ], __METHOD__ );
		if ( !$state ) { throw new \RuntimeException( 'eoz-schema-unavailable' ); }
		return $state;
	}

	/** Called before the raw event/batch/counter transaction commits; never catches failures. */
	public static function accepted( $db, array $records, array $aliases = [] ): void {
		if ( !$records || self::state( $db ) === null ) { return; }
		$state = self::lockState( $db );
		self::apply( $db, $state, $records, DropReplay::incoming( $db, $records ), $aliases );
		$db->update( 'eql_drop_state', [ 'dps_revision' => $state->dps_revision ], [ 'dps_id' => 1 ], __METHOD__ );
	}

	/** Owner-reviewed rollback gate; leaves every raw/derived record and counter intact. */
	public static function deactivate( $db ): void {
		if ( self::state( $db ) === null ) { throw new \RuntimeException( 'Projection schema is not installed.' ); }
		$db->startAtomic( __METHOD__, $db::ATOMIC_CANCELABLE );
		try {
			$rawState = $db->newSelectQueryBuilder()->select( 'eos_id' )->from( 'eql_eoz_state' )->where( [ 'eos_id' => 1 ] )
				->forUpdate()->caller( __METHOD__ )->fetchRow();
			if ( !$rawState ) { throw new \RuntimeException( 'Observation state missing.' ); }
			self::lockState( $db );
			$db->update( 'eql_drop_state', [ 'dps_ready' => 0 ], [ 'dps_id' => 1 ], __METHOD__ );
			$db->endAtomic( __METHOD__ );
		} catch ( \Throwable $error ) { $db->cancelAtomic( __METHOD__ );throw $error; }
	}

	/** Bounded resumable backfill. The final anti-join catches holes BELOW the scan cursor. */
	public static function backfill( $db, int $limit = 500, ?array $aliases = null ): array {
		if ( $limit < 1 || $limit > 1000 ) { throw new \InvalidArgumentException( 'Use a backfill batch from 1 to 1000.' ); }
		$aliases ??= $db->tableExists( 'redirect', __METHOD__ ) ? DropIdentity::redirects( $db ) : [];
		if ( self::state( $db ) === null ) { throw new \RuntimeException( 'Projection schema is not installed.' ); }
		$db->startAtomic( __METHOD__, $db::ATOMIC_CANCELABLE );
		try {
			// Same order as ingestion: raw state first, projection state second.
			$rawState = $db->newSelectQueryBuilder()->select( 'eos_id' )->from( 'eql_eoz_state' )
				->where( [ 'eos_id' => 1 ] )->forUpdate()->caller( __METHOD__ )->fetchRow();
			if ( !$rawState ) { throw new \RuntimeException( 'Observation state missing.' ); }
			$state = self::lockState( $db );
			$records = self::missing( $db, $limit, (int)$state->dps_cursor );
			if ( !$records ) {
				// A high-water mark is an optimization, never proof of completeness.
				$records = self::missing( $db, $limit, null );
			}
			if ( $records ) {
				$state->dps_ready = 0;
				self::apply( $db, $state, $records, [], $aliases );
				foreach ( $records as $record ) { $state->dps_cursor = max( (int)$state->dps_cursor, (int)$record->eoo_id ); }
			} else { $state->dps_ready = 1; }
			$db->update( 'eql_drop_state', [ 'dps_cursor' => $state->dps_cursor, 'dps_revision' => $state->dps_revision,
				'dps_ready' => $state->dps_ready ], [ 'dps_id' => 1 ], __METHOD__ );
			$db->endAtomic( __METHOD__ );
			return [ 'processed' => count( $records ), 'complete' => (bool)$state->dps_ready ];
		} catch ( \Throwable $error ) { $db->cancelAtomic( __METHOD__ );throw $error; }
	}

	private static function lockState( $db ): object {
		$state = $db->newSelectQueryBuilder()->select( '*' )->from( 'eql_drop_state' )->where( [ 'dps_id' => 1 ] )
			->forUpdate()->caller( __METHOD__ )->fetchRow();
		if ( !$state ) { throw new \RuntimeException( 'Projection state missing.' ); }
		return $state;
	}

	private static function missing( $db, int $limit, ?int $after ): array {
		$conditions = [ 'o.eoo_kind' => 'loot', 'r.dpr_observation IS NULL' ];
		if ( $after !== null ) { $conditions[] = 'o.eoo_id > ' . $after; }
		[ $tables, $fields, $joins ] = self::withDetails( $db, [ 'o' => 'eql_eoz_observations', 'r' => 'eql_drop_records' ],
			[ 'o.eoo_id', 'o.eoo_actor', 'o.eoo_kind', 'o.eoo_payload', 'o.eoo_received' ],
			[ 'r' => [ 'LEFT JOIN', 'r.dpr_observation=o.eoo_id' ] ] );
		$rows = $db->select( $tables, $fields, $conditions,
			__METHOD__, [ 'ORDER BY' => 'o.eoo_id ASC', 'LIMIT' => $limit, 'FOR UPDATE' ], $joins );
		$result = [];foreach ( $rows as $row ) { $result[] = $row; }return $result;
	}

	/** Keep the recent reader, backfill and identity maintenance on the same effective instance. */
	public static function withDetails( $db, string|array $tables, array $fields, array $joins = [] ): array {
		if ( $db->tableExists( 'eql_eoz_details', __METHOD__ ) ) {
			if ( is_string( $tables ) ) { $tables = [ 'o' => $tables ]; }
			$tables['i'] = 'eql_eoz_details';
			$fields[] = 'eod_fields';
			$joins['i'] = [ 'LEFT JOIN', 'eod_observation=o.eoo_id' ];
		}
		return [ $tables, $fields, $joins ];
	}

	private static function apply( $db, object $state, iterable $records, array $replays = [], array $aliases = [] ): void {
		foreach ( $records as $record ) {
			$record = (array)$record;
			if ( ( $record['eoo_kind'] ?? '' ) !== 'loot' ) { continue; }
			$id = (int)$record['eoo_id'];
			if ( $id < 1 ) { throw new \RuntimeException( 'Invalid observation cursor.' ); }
			if ( $db->selectField( 'eql_drop_records', 'dpr_observation', [ 'dpr_observation' => $id ], __METHOD__, [ 'FOR UPDATE' ] ) !== false ) { continue; }
			$entry = isset( $replays[$id] ) ? null : DropObservationSummary::cumulativeRecord( $record, $aliases );
			$sequence = ++$state->dps_revision;
			// Ineligible rows get a durable classification marker, without public detail.
			$db->insert( 'eql_drop_records', [ 'dpr_observation' => $id, 'dpr_entry' => $entry['id'] ?? null,
				'dpr_sequence' => $sequence, 'dpr_observed' => $entry['detail']['observedAt'] ?? null,
				'dpr_received' => $entry['detail']['receivedAt'] ?? null, 'dpr_quantity' => $entry['detail']['quantity'] ?? 0,
				'dpr_character' => $entry['detail']['characterName'] ?? null ], __METHOD__ );
			if ( $entry === null ) { continue; }
			self::addReport( $db, $entry, $sequence );
		}
	}

	private static function addReport( $db, array $entry, int $sequence ): void {
		$scope = $db->selectRow( 'eql_drop_scopes', '*', [ 'dsc_id' => $entry['scope'] ], __METHOD__, [ 'FOR UPDATE' ] );
		if ( $scope ) { $db->update( 'eql_drop_scopes', [ 'dsc_reports' => (int)$scope->dsc_reports + 1 ], [ 'dsc_id' => $entry['scope'] ], __METHOD__ ); }
		else { $db->insert( 'eql_drop_scopes', [ 'dsc_id' => $entry['scope'], 'dsc_reports' => 1 ], __METHOD__ ); }
		$actorKey = [ 'dco_entry' => $entry['id'], 'dco_actor' => $entry['actor'] ];
		$newActor = $db->selectField( 'eql_drop_contributors', 'dco_actor', $actorKey, __METHOD__, [ 'FOR UPDATE' ] ) === false;
		if ( $newActor ) { $db->insert( 'eql_drop_contributors', $actorKey, __METHOD__ ); }
		$prior = $db->selectRow( 'eql_drop_entries', '*', [ 'den_id' => $entry['id'] ], __METHOD__, [ 'FOR UPDATE' ] );
		$values = [ 'den_scope' => $entry['scope'], 'den_zone' => $entry['zone'], 'den_npc' => $entry['npc'],
			'den_item' => $entry['item'], 'den_instance' => $entry['instance'],
			'den_search' => mb_strtolower( $entry['zone'] . ' ' . $entry['npc'] . ' ' . $entry['item'], 'UTF-8' ),
			'den_reports' => (int)( $prior->den_reports ?? 0 ) + 1,
			'den_quantity' => (int)( $prior->den_quantity ?? 0 ) + $entry['detail']['quantity'],
			'den_contributors' => (int)( $prior->den_contributors ?? 0 ) + (int)$newActor, 'den_revision' => $sequence ];
		foreach ( [ 'zone', 'npc', 'item' ] as $field ) {
			$column = 'den_' . $field . '_title';$values[$column] = $entry[$field . 'Title'] ?? ( $prior->$column ?? null );
		}
		if ( $prior ) { $db->update( 'eql_drop_entries', $values, [ 'den_id' => $entry['id'] ], __METHOD__ ); }
		else { $db->insert( 'eql_drop_entries', [ 'den_id' => $entry['id'] ] + $values, __METHOD__ ); }
	}

	/** Move an admitted report once or complete an explicit corpse report that lacked a zone. */
	public static function applyDetails( $db, int $actor, array $moves, array $aliases ): void {
		if ( !$moves || self::state( $db ) === null ) { return; }
		$state = self::lockState( $db );
		foreach ( $moves as $id => $move ) {
			$record = $db->selectRow( 'eql_drop_records', [ 'dpr_entry', 'dpr_quantity' ],
				[ 'dpr_observation' => $id ], __METHOD__, [ 'FOR UPDATE' ] );
			// A later backfill joins the answer if this ID has not yet been classified.
			if ( !$record ) { continue; }
			if ( isset( $move['newZone'] ) ) {
				if ( $record->dpr_entry !== null ) { throw new \RuntimeException( 'Unexpected existing zone.' ); }
				$entry = DropObservationSummary::cumulativeRecord( $move['newZone'], $aliases );
				if ( !$entry ) { continue; }
				$sequence = ++$state->dps_revision;
				$detail = $entry['detail'];
				$db->update( 'eql_drop_records', [ 'dpr_entry' => $entry['id'], 'dpr_sequence' => $sequence,
					'dpr_observed' => $detail['observedAt'], 'dpr_received' => $detail['receivedAt'],
					'dpr_quantity' => $detail['quantity'], 'dpr_character' => $detail['characterName'] ],
					[ 'dpr_observation' => $id ], __METHOD__ );
				self::addReport( $db, $entry, $sequence );
				continue;
			}
			// An instance answer cannot promote an inferred or quarantined report.
			if ( $record->dpr_entry === null ) { continue; }
			$instance = $move['instance'];
			$old = $db->selectRow( 'eql_drop_entries', '*', [ 'den_id' => $record->dpr_entry ], __METHOD__, [ 'FOR UPDATE' ] );
			if ( !$old || $old->den_instance !== 'unknown' ) { throw new \RuntimeException( 'Unexpected drop scope.' ); }
			$zone = $old->den_zone;
			$npc = $old->den_npc;
			$entry = [
				'id' => substr( DropObservationSummary::itemEntryId( $zone, $npc, $old->den_item, $instance ), 5 ),
				'scope' => hash( 'sha256', json_encode( [ $zone, $npc, $instance ], JSON_THROW_ON_ERROR ) ),
				'zone' => $zone, 'npc' => $npc, 'item' => $old->den_item, 'instance' => $instance,
				'zoneTitle' => $old->den_zone_title, 'npcTitle' => $old->den_npc_title, 'itemTitle' => $old->den_item_title,
				'actor' => $actor, 'detail' => [ 'quantity' => (int)$record->dpr_quantity ]
			];
			$sequence = ++$state->dps_revision;
			$db->update( 'eql_drop_records', [ 'dpr_entry' => $entry['id'], 'dpr_sequence' => $sequence ],
				[ 'dpr_observation' => $id ], __METHOD__ );
			self::removeReport( $db, $old, $actor, (int)$record->dpr_quantity, $sequence );
			self::addReport( $db, $entry, $sequence );
		}
		$db->update( 'eql_drop_state', [ 'dps_revision' => $state->dps_revision ], [ 'dps_id' => 1 ], __METHOD__ );
	}

	private static function removeReport( $db, object $old, int $actor, int $quantity, int $sequence ): void {
		$scope = [ 'dsc_id' => $old->den_scope ];
		$total = (int)$db->selectField( 'eql_drop_scopes', 'dsc_reports', $scope, __METHOD__, [ 'FOR UPDATE' ] );
		if ( $total < $old->den_reports || $old->den_reports < 1 || $old->den_quantity < $quantity ) {
			throw new \RuntimeException( 'Invalid drop counters.' );
		}
		if ( $total === 1 ) { $db->delete( 'eql_drop_scopes', $scope, __METHOD__ ); }
		else { $db->update( 'eql_drop_scopes', [ 'dsc_reports' => $total - 1 ], $scope, __METHOD__ ); }

		// Only remove membership after this actor's last report leaves the source entry.
		$remaining = $db->selectField( [ 'r' => 'eql_drop_records', 'o' => 'eql_eoz_observations' ], 'dpr_observation',
			[ 'dpr_entry' => $old->den_id, 'eoo_actor' => $actor ], __METHOD__, [ 'LIMIT' => 1, 'FOR UPDATE' ],
			[ 'o' => [ 'INNER JOIN', 'eoo_id=dpr_observation' ] ] );
		if ( $remaining === false ) {
			$db->delete( 'eql_drop_contributors', [ 'dco_entry' => $old->den_id, 'dco_actor' => $actor ], __METHOD__ );
		}
		$key = [ 'den_id' => $old->den_id ];
		if ( (int)$old->den_reports === 1 ) { $db->delete( 'eql_drop_entries', $key, __METHOD__ ); }
		else {
			$db->update( 'eql_drop_entries', [ 'den_reports' => $old->den_reports - 1,
				'den_quantity' => $old->den_quantity - $quantity,
				'den_contributors' => $old->den_contributors - (int)( $remaining === false ),
				'den_revision' => $sequence ], $key, __METHOD__ );
		}
	}
}
