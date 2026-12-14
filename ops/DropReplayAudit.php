<?php
declare( strict_types = 1 );

use EQLClientData\DropReplay;

/** Private CLI only. Read bounded ranges from the primary. Return no identities to stdout. */
final class DropReplayAudit {
	public static function find( $db, int $last ): array {
		$matches = new DropReplay();
		$joins = [
			'a' => [ 'INNER JOIN', 'a.eoo_kind=o.eoo_kind AND a.eoo_observed=o.eoo_observed ' .
				'AND a.eoo_actor=o.eoo_actor AND a.eoo_batch<>o.eoo_batch AND a.eoo_id<o.eoo_id' ],
			'r' => [ 'INNER JOIN', 'r.dpr_observation=o.eoo_id AND r.dpr_entry IS NOT NULL' ],
			'p' => [ 'INNER JOIN', 'p.dpr_observation=a.eoo_id AND p.dpr_entry IS NOT NULL' ],
		];
		$cols = [ 'o.eoo_id', 'o.eoo_actor', 'o.eoo_batch', 'o.eoo_payload',
			'old_id' => 'a.eoo_id', 'old_batch' => 'a.eoo_batch', 'old_payload' => 'a.eoo_payload' ];
		for ( $start = 1; $start <= $last; $start += 20000 ) {
			$rows = $db->select( [ 'o' => 'eql_eoz_observations', 'a' => 'eql_eoz_observations',
				'r' => 'eql_drop_records', 'p' => 'eql_drop_records' ], $cols,
				[ 'o.eoo_kind' => 'loot', 'o.eoo_id BETWEEN ' . $start . ' AND ' . min( $last, $start + 19999 ) ],
				__METHOD__, [], $joins );
			foreach ( $rows as $row ) {
				$first = (object)[ 'eoo_id' => $row->old_id, 'eoo_actor' => $row->eoo_actor,
					'eoo_batch' => $row->old_batch, 'eoo_payload' => $row->old_payload ];
				$matches->compare( $first, $row );
			}
		}
		return $matches->duplicates();
	}
}
