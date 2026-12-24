<?php
declare( strict_types = 1 );

use EQLClientData\CumulativeDropStore;
use EQLClientData\DropIdentity;
use EQLClientData\DropObservationSummary;

require_once __DIR__ . '/DropSummaryMaintenance.php';
require_once __DIR__ . '/DropReplayAudit.php';

/** Private, owner-operated correction of indexed detail and counters. No raw or receipt writes. */
class RepairDropProjection extends DropSummaryMaintenance {
	public function __construct() {
		parent::__construct();
		$this->addDescription( 'Review repeated batches first, then reconcile zone and item identities.' );
		$this->addOption( 'expected-db', 'Reviewed database name.', true, true );
		$this->addOption( 'through', 'Last raw ID in the review.', true, true );
		$this->addOption( 'mode', 'replays or names', true, true );
		$this->addOption( 'digest', 'Exact dry-run SHA256.', false, true );
		$this->addOption( 'backup', 'New file outside the web root.', false, true );
		$this->addOption( 'apply', 'Commit verified changes.', false, false );
		$this->addOption( 'rehearse', 'Run all checks and roll back.', false, false );
	}

	/** @return array [old and new keys by record, destination entry metadata] */
	private function plan( $db, string $mode, int $last ): array {
		$changes = $targets = [];
		if ( $mode === 'replays' ) {
			$dupes = DropReplayAudit::find( $db, $last );
			foreach ( array_chunk( array_keys( $dupes ), 500 ) as $ids ) {
				foreach ( $db->select( 'eql_drop_records', '*', [ 'dpr_observation' => $ids ], __METHOD__ ) as $row ) {
					$id = (int)$row->dpr_observation;
					$changes[$id] = [ $row->dpr_entry, null, $dupes[$id] ];
				}
			}
		} else {
			$aliases = DropIdentity::redirects( $db );
			$keys = [];
			foreach ( $db->select( 'eql_drop_entries', [ 'den_id','den_zone','den_item' ], [], __METHOD__ ) as $entry ) {
				$item = DropObservationSummary::baseItem( $entry->den_item );
				if ( DropIdentity::zone( $entry->den_zone ) || isset( $aliases[$item] ) || preg_match( '/^Mann?a Robe$/iD', $item ) ) {
					$keys[] = $entry->den_id;
				}
			}
			[ $tables, $fields, $joins ] = CumulativeDropStore::withDetails( $db,
				[ 'r' => 'eql_drop_records', 'o' => 'eql_eoz_observations' ],
				[ 'dpr_entry','eoo_id','eoo_actor','eoo_received','eoo_payload' ],
				[ 'o' => [ 'INNER JOIN', 'eoo_id=dpr_observation' ] ] );
			foreach ( array_chunk( $keys, 80 ) as $chunk ) {
				$rows = $db->select( $tables, $fields, [ 'dpr_entry' => $chunk, 'dpr_observation <= ' . $last ],
					__METHOD__, [ 'ORDER BY' => 'dpr_observation' ], $joins );
				foreach ( $rows as $row ) {
					$to = DropObservationSummary::cumulativeRecord( (array)$row, $aliases );
					if ( !$to ) { throw new RuntimeException( 'Category changed unexpectedly.' ); }
					if ( $to['id'] === $row->dpr_entry ) { continue; }
					$changes[(int)$row->eoo_id] = [ $row->dpr_entry, $to['id'], null ];
					$key = $to['id'];
					foreach ( [ 'scope','zone','npc','instance','item','zoneTitle','npcTitle','itemTitle' ] as $field ) {
						$targets[$key][$field] = $to[$field] ?? $targets[$key][$field] ?? null;
					}
				}
			}
		}
		ksort( $changes, SORT_NUMERIC );
		ksort( $targets, SORT_STRING );
		return [ $changes, $targets ];
	}

	private function keyed( $db, string $table, string $key, array $ids ): array {
		$out = [];
		foreach ( array_chunk( array_unique( $ids ), 400 ) as $chunk ) {
			foreach ( $db->select( $table, '*', [ $key => $chunk ], __METHOD__, [ 'FOR UPDATE' ] ) as $row ) {
				$out[$row->$key] = (array)$row;
			}
		}
		return $out;
	}

	private function correct( $db, array $changes, array $targets, string $digest ): void {
		foreach ( [ 'eql_eoz_state' => 'eos_id', 'eql_drop_state' => 'dps_id' ] as $table => $field ) {
			$state = $db->selectRow( $table, '*', [ $field => 1 ], __METHOD__, [ 'FOR UPDATE' ] );
			if ( !$state ) { throw new RuntimeException( 'Missing state.' ); }
		}
		if ( !$state->dps_ready ) { throw new RuntimeException( 'Projection unavailable.' ); }
		$records = $this->keyed( $db, 'eql_drop_records', 'dpr_observation', array_keys( $changes ) );
		$kept = $this->keyed( $db, 'eql_drop_records', 'dpr_observation', array_filter( array_column( $changes, 2 ) ) );
		$groups = [];
		$removed = 0;
		foreach ( $changes as $id => [ $old, $new, $witness ] ) {
			if ( !$old || ( $records[$id]['dpr_entry'] ?? null ) !== $old ||
				( !$new && ( empty( $kept[$witness]['dpr_entry'] ) || isset( $changes[$witness] ) ) ) ) {
				throw new RuntimeException( 'Stale correction plan.' );
			}
			if ( !$new ) { $removed++; }
			$groups[$new ?? ''][] = $id;
		}
		$ids = array_values( array_unique( array_merge( array_column( $changes, 0 ), array_keys( $targets ) ) ) );
		$before = $this->keyed( $db, 'eql_drop_entries', 'den_id', $ids );
		$scopes = array_unique( array_merge( array_column( $before, 'den_scope' ), array_column( $targets, 'scope' ) ) );
		$prior = $this->keyed( $db, 'eql_drop_scopes', 'dsc_id', $scopes );
		$contributors = [];
		foreach ( array_chunk( $ids, 400 ) as $chunk ) {
			foreach ( $db->select( 'eql_drop_contributors', '*', [ 'dco_entry' => $chunk ], __METHOD__, [ 'FOR UPDATE' ] ) as $c ) {
				$contributors[] = (array)$c;
			}
		}
		$this->recoveryReceipt( [ 'database' => $db->getDBname(), 'digest' => $digest, 'state' => $state,
			'changes' => $changes, 'records' => $records, 'entryKeys' => $ids, 'entries' => $before,
			'contributors' => $contributors, 'scopeKeys' => $scopes, 'scopes' => $prior ] );

		$revision = (int)$state->dps_revision + 1;
		foreach ( $groups as $dest => $members ) {
			$fields = [ 'dpr_sequence' => $revision, 'dpr_entry' => $dest ?: null ];
			if ( !$dest ) {
				$fields += [ 'dpr_quantity' => 0, 'dpr_character' => null, 'dpr_observed' => null, 'dpr_received' => null ];
			}
			foreach ( array_chunk( $members, 400 ) as $chunk ) {
				$db->update( 'eql_drop_records', $fields, [ 'dpr_observation' => $chunk ], __METHOD__ );
				if ( $db->affectedRows() !== count( $chunk ) ) { throw new RuntimeException( 'Changed record count mismatch.' ); }
			}
		}

		// Recount from the remaining indexed records. Never subtract a contributor by guessing.
		$count = $quantity = 0;
		foreach ( array_chunk( $ids, 300 ) as $chunk ) {
			$sum = $actors = [];
			$rows = $db->select( [ 'r' => 'eql_drop_records', 'o' => 'eql_eoz_observations' ],
				[ 'dpr_entry', 'eoo_actor', 'n' => 'COUNT(*)', 'q' => 'SUM(dpr_quantity)' ],
				[ 'dpr_entry' => $chunk ], __METHOD__, [ 'GROUP BY' => 'dpr_entry,eoo_actor' ],
				[ 'o' => [ 'INNER JOIN', 'eoo_id=dpr_observation' ] ] );
			foreach ( $rows as $r ) {
				$key = $r->dpr_entry;
				$sum[$key] ??= [ 'den_reports' => 0, 'den_quantity' => 0, 'den_contributors' => 0 ];
				$sum[$key]['den_reports'] += (int)$r->n;
				$sum[$key]['den_quantity'] += (int)$r->q;
				$sum[$key]['den_contributors']++;
				$actors[] = [ 'dco_entry' => $key, 'dco_actor' => $r->eoo_actor ];
			}
			$db->delete( 'eql_drop_contributors', [ 'dco_entry' => $chunk ], __METHOD__ );
			foreach ( array_chunk( $actors, 400 ) as $batch ) {
				$db->insert( 'eql_drop_contributors', $batch, __METHOD__ );
			}
			foreach ( $chunk as $key ) {
				if ( !isset( $sum[$key] ) ) {
					$db->delete( 'eql_drop_entries', [ 'den_id' => $key ], __METHOD__ );
					continue;
				}
				$values = $sum[$key] + [ 'den_revision' => $revision ];
				$count += $values['den_reports'];
				$quantity += $values['den_quantity'];
				if ( isset( $targets[$key] ) ) {
					$to = $targets[$key];
					foreach ( [ 'zone','item','npc','instance','scope' ] as $field ) {
						$values['den_' . $field] = $to[$field];
					}
					foreach ( [ 'zone','item','npc' ] as $field ) {
						$column = 'den_' . $field . '_title';
						$values[$column] = $to[$field . 'Title'] ?? $before[$key][$column] ?? null;
					}
					$values['den_search'] = mb_strtolower( $to['zone'] . ' ' . $to['npc'] . ' ' . $to['item'], 'UTF-8' );
				}
				if ( isset( $before[$key] ) ) {
					$db->update( 'eql_drop_entries', $values, [ 'den_id' => $key ], __METHOD__ );
				} else {
					$db->insert( 'eql_drop_entries', $values + [ 'den_id' => $key ], __METHOD__ );
				}
			}
		}
		$removedQty = $removed ? array_sum( array_column( $records, 'dpr_quantity' ) ) : 0;
		if ( $count + $removed !== array_sum( array_column( $before, 'den_reports' ) ) ||
			$quantity + $removedQty !== array_sum( array_column( $before, 'den_quantity' ) ) ) {
			throw new RuntimeException( 'Unbalanced entry or quantity totals.' );
		}
		$totals = [];
		foreach ( array_chunk( $scopes, 400 ) as $chunk ) {
			foreach ( $db->select( 'eql_drop_entries', [ 'den_scope', 'n' => 'SUM(den_reports)' ],
				[ 'den_scope' => $chunk ], __METHOD__, [ 'GROUP BY' => 'den_scope' ] ) as $row ) {
				$totals[] = [ 'dsc_id' => $row->den_scope, 'dsc_reports' => (int)$row->n ];
			}
			$db->delete( 'eql_drop_scopes', [ 'dsc_id' => $chunk ], __METHOD__ );
		}
		if ( array_sum( array_column( $totals, 'dsc_reports' ) ) + $removed !== array_sum( array_column( $prior, 'dsc_reports' ) ) ) {
			throw new RuntimeException( 'Scope totals out of balance.' );
		}
		foreach ( array_chunk( $totals, 400 ) as $chunk ) { $db->insert( 'eql_drop_scopes', $chunk, __METHOD__ ); }
		$db->update( 'eql_drop_state', [ 'dps_revision' => $revision ], [ 'dps_id' => 1 ], __METHOD__ );
	}

	public function execute() {
		$db = $this->database();
		$mode = $this->getOption( 'mode' );
		$last = (int)$this->getOption( 'through' );
		if ( !in_array( $mode, [ 'names', 'replays' ], true ) || $last < 1 ||
			$last > (int)$db->selectField( 'eql_eoz_observations', 'MAX(eoo_id)', [], __METHOD__ ) ) {
			$this->fatalError( 'Invalid mode or review boundary.' );
		}
		[ $changes, $targets ] = $this->plan( $db, $mode, $last );
		$digest = hash( 'sha256', json_encode( [ $db->getDBname(), $mode, $last, $changes, $targets ], JSON_THROW_ON_ERROR ) );
		$this->output( $mode . ' records=' . count( $changes ) . ' destinations=' . count( $targets ) . ' digest=' . $digest . "\n" );
		if ( !$this->hasOption( 'apply' ) && !$this->hasOption( 'rehearse' ) ) { return; }
		if ( !$changes || !hash_equals( $digest, (string)$this->getOption( 'digest' ) ) || !$this->hasOption( 'backup' ) ||
			$this->hasOption( 'apply' ) === $this->hasOption( 'rehearse' ) ) {
			$this->fatalError( 'Require a reviewed nonempty digest, fresh private backup and one action.' );
		}
		$this->commitTransactionRound( __METHOD__ );
		$db->startAtomic( __METHOD__, $db::ATOMIC_CANCELABLE );
		try {
			$this->correct( $db, $changes, $targets, $digest );
		} catch ( Throwable $error ) {
			$db->cancelAtomic( __METHOD__ );
			throw $error;
		}
		if ( $this->hasOption( 'rehearse' ) ) {
			$db->cancelAtomic( __METHOD__ );
			$this->output( "Checks passed, rolled back.\n" );
		} else {
			$db->endAtomic( __METHOD__ );
			$this->commitTransactionRound( __METHOD__ );
			$this->output( "Checks passed, committed.\n" );
		}
	}
}
return RepairDropProjection::class;
