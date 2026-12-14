<?php
declare( strict_types = 1 );

namespace EQLClientData;

/** Evidence of a repeated delivery, never just two witnesses or two identical drops. */
final class DropReplay {
	private array $pairs = [];

	public function compare( object $first, object $later ): void {
		if ( (int)$first->eoo_actor < 1 || (int)$first->eoo_actor !== (int)$later->eoo_actor ||
			$first->eoo_batch === $later->eoo_batch || (int)$first->eoo_id >= (int)$later->eoo_id ) {
			return;
		}
		$a = json_decode( $first->eoo_payload, true );
		$b = json_decode( $later->eoo_payload, true );
		if ( empty( $a['server'] ) || empty( $a['zone'] ) || empty( $a['npc'] ) || empty( $a['item'] ) ||
			( $a['sourceKind'] ?? '' ) !== 'explicit-corpse' || ( $a['kind'] ?? '' ) !== 'loot' ) {
			return;
		}
		// Use original evidence. A new client catalog may have changed all three title hints.
		foreach ( [ 'kind', 'server', 'sourceKind', 'zone', 'instance', 'npc', 'observedAt', 'item',
			'tier', 'quantity', 'sourceToken', 'characterName' ] as $key ) {
			if ( ( $a[$key] ?? null ) !== ( $b[$key] ?? null ) ) {
				return;
			}
		}
		$pair = json_encode( [ $first->eoo_actor, $first->eoo_batch, $later->eoo_batch,
			$a['server'], $a['zone'], $a['instance'], $a['sourceToken'] ?? null, $a['characterName'] ?? null ], JSON_THROW_ON_ERROR );
		$signature = json_encode( [ $a['observedAt'], $a['npc'], $a['item'], $a['quantity'], $a['tier'] ?? null ], JSON_THROW_ON_ERROR );
		$this->pairs[$pair][$signature][] = [ (int)$first->eoo_id, (int)$later->eoo_id, substr( $a['observedAt'], 0, 19 ), $a['item'] ];
	}

	/** Later -> retained ID. Ignore ambiguous multiplicities within a batch. */
	public function duplicates(): array {
		$links = [];
		foreach ( $this->pairs as $pair ) {
			$unique = [];
			foreach ( $pair as $matches ) {
				if ( count( $matches ) === 1 ) {
					$unique[] = $matches[0];
				}
			}
			if ( count( $unique ) < 3 || count( array_unique( array_column( $unique, 2 ) ) ) < 2 ||
				count( array_unique( array_column( $unique, 3 ) ) ) < 2 ) {
				continue;
			}
			foreach ( $unique as [ $first, $later ] ) {
				$links[$later] = min( $links[$later] ?? $first, $first );
			}
		}
		ksort( $links, SORT_NUMERIC );
		foreach ( $links as $later => $first ) {
			$links[$later] = $links[$first] ?? $first;
		}
		return $links;
	}

	/** Called once for a newly accepted batch under the observation writer lock. */
	public static function incoming( $db, array $records ): array {
		$byTime = [];
		foreach ( $records as $record ) {
			$record = (array)$record;
			if ( $record['eoo_kind'] === 'loot' && isset( $record['eoo_batch'], $record['eoo_observed'] ) ) {
				$byTime[$record['eoo_observed']][] = (object)$record;
			}
		}
		if ( count( $byTime ) < 2 || count( $records ) < 3 ) {
			return [];
		}
		$first = (array)reset( $records );
		$matches = new self();
		$prior = $db->select( [ 'o' => 'eql_eoz_observations', 'r' => 'eql_drop_records' ],
			[ 'eoo_id', 'eoo_actor', 'eoo_batch', 'eoo_payload', 'eoo_observed' ],
			[ 'eoo_kind' => 'loot', 'eoo_actor' => $first['eoo_actor'], 'eoo_observed' => array_map( 'strval', array_keys( $byTime ) ),
				'eoo_id < ' . (int)$first['eoo_id'], 'r.dpr_entry IS NOT NULL' ],
			__METHOD__, [ 'LIMIT' => 1001, 'FOR UPDATE' ], [ 'r' => [ 'INNER JOIN', 'r.dpr_observation=o.eoo_id' ] ] );
		$n = 0;
		foreach ( $prior as $old ) {
			if ( ++$n > 1000 ) { return []; }
			foreach ( $byTime[$old->eoo_observed] as $new ) {
				$matches->compare( $old, $new );
			}
		}
		return $matches->duplicates();
	}
}
