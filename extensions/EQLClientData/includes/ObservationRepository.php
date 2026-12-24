<?php
declare( strict_types = 1 );
namespace EQLClientData;

use MediaWiki\Config\Config;
use MediaWiki\User\ActorStore;
use MediaWiki\User\UserIdentity;
use RuntimeException;
use Wikimedia\Rdbms\IConnectionProvider;

/** Private append-only observations. Not wiki revisions or inferred loot rates. */
final class ObservationRepository {
    public const TABLES = [ 'eql_eoz_state', 'eql_eoz_batches', 'eql_eoz_observations' ];
    public function __construct(
        private readonly IConnectionProvider $dbProvider,
        private readonly ActorStore $actors,
        private readonly Config $config,
        private readonly array $aliases = []
    ) {}
    public function enabled(): bool { return (bool)$this->config->get( 'EQLClientDataEnableObservations' ); }
    public function available(): bool {
        if ( !$this->enabled() ) { return false; }
        $db = $this->dbProvider->getPrimaryDatabase();
        foreach ( self::TABLES as $table ) { if ( !$db->tableExists( $table, __METHOD__ ) ) { return false; } }
        return (bool)$db->selectField( 'eql_eoz_state', 'eos_id', [ 'eos_id' => 1 ], __METHOD__ );
    }
    public function limits(): array {
        return [ 'events' => ObservationPayload::MAX_EVENTS, 'bytes' => ObservationPayload::MAX_BYTES,
            'eventBytes' => ObservationPayload::MAX_EVENT_BYTES,
            'optionalEventFields' => [ 'characterName' ],
            'hourlyBatches' => max( 1, (int)$this->config->get( 'EQLClientDataObservationHourlyBatches' ) ) ];
    }
    public function supportsSupplements(): bool {
        return $this->enabled() && $this->dbProvider->getPrimaryDatabase()->tableExists( 'eql_eoz_details', __METHOD__ );
    }
    private function quota( string $key ): int { return max( 0, (int)$this->config->get( $key ) ); }
    private function atCapacity( string $key, int $count ): bool {
        $maximum = $this->quota( $key );
        return $maximum > 0 && $count >= $maximum;
    }
    public function store( UserIdentity $user, array $batch ): array {
        if ( !$this->enabled() ) { throw new RuntimeException( 'eoz-disabled' ); }
        if ( !$this->available() ) { throw new RuntimeException( 'eoz-schema-unavailable' ); }
        $db = $this->dbProvider->getPrimaryDatabase();
        $supplement = !empty( $batch['supplement'] );
        if ( $supplement && !$this->supportsSupplements() ) { throw new RuntimeException( 'eoz-schema-unavailable' ); }
        $db->startAtomic( __METHOD__, $db::ATOMIC_CANCELABLE );
        try {
            // One tiny global state row serializes quota checks and dedup races.
            $state = $db->newSelectQueryBuilder()->select( [ 'eos_events', 'eos_batches' ] )
                ->from( 'eql_eoz_state' )->where( [ 'eos_id' => 1 ] )->forUpdate()->caller( __METHOD__ )->fetchRow();
            if ( !$state ) { throw new RuntimeException( 'eoz-schema-unavailable' ); }
            $actor = $this->actors->acquireActorId( $user, $db );
            $prior = $db->selectRow( 'eql_eoz_batches', [ 'eob_hash', 'eob_receipt' ],
                [ 'eob_actor' => $actor, 'eob_key' => $batch['batchId'] ], __METHOD__, [ 'FOR UPDATE' ] );
            if ( $prior ) {
                if ( !hash_equals( $prior->eob_hash, $batch['payloadHash'] ) ) { throw new RuntimeException( 'eoz-batch-conflict' ); }
                $receipt = json_decode( $prior->eob_receipt, true, 16, JSON_THROW_ON_ERROR );
                $receipt['duplicates'] = array_values( array_unique( array_merge( $receipt['accepted'], $receipt['duplicates'] ) ) );
                $receipt['accepted'] = [];
                // A wiki rename does not create a new actor/event identity.
                $receipt['account'] = [ 'id'=>$user->getId(), 'name'=>$user->getName() ];
                $db->endAtomic( __METHOD__ );return $receipt;
            }
            $since = gmdate( 'YmdHis', time() - 3600 );
            $hourly = (int)$db->selectField( 'eql_eoz_batches', 'COUNT(*)',
                [ 'eob_actor' => $actor, 'eob_received >= ' . $db->addQuotes( $since ) ], __METHOD__, [ 'FOR UPDATE' ] );
            if ( $hourly >= $this->limits()['hourlyBatches'] ) { throw new RuntimeException( 'eoz-rate-limit' ); }
            $actorBatches = $this->quota( 'EQLClientDataObservationActorMaxBatches' ) > 0
                ? (int)$db->selectField( 'eql_eoz_batches', 'COUNT(*)', [ 'eob_actor' => $actor ], __METHOD__, [ 'FOR UPDATE' ] ) : 0;
            if ( $this->atCapacity( 'EQLClientDataObservationMaxBatches', (int)$state->eos_batches ) ||
                $this->atCapacity( 'EQLClientDataObservationActorMaxBatches', $actorBatches ) ) { throw new RuntimeException( 'eoz-capacity' ); }
            $now = gmdate( 'YmdHis' ); $receipt = [ 'schemaVersion' => 1, 'batchId' => $batch['batchId'],
                'account' => [ 'id' => $user->getId(), 'name' => $user->getName() ],
                'accepted' => [], 'duplicates' => [], 'conflicts' => [], 'rejected' => $batch['rejected'],
                'receivedAt' => gmdate( 'Y-m-d\TH:i:s\Z' ), 'limits' => $this->limits() ];
            if ( $supplement ) {
                $this->supplement( $db, $actor, $batch, $receipt );
                $accepted = 0; // Answers use the shared batch budget, never another event slot.
            } else {
                $accepted = $this->submit( $db, $actor, $batch, $receipt, $state, $now );
            }
            $db->insert( 'eql_eoz_batches', [ 'eob_actor' => $actor, 'eob_key' => $batch['batchId'],
                'eob_hash' => $batch['payloadHash'], 'eob_received' => $now,
                'eob_client' => $batch['clientVersion'], 'eob_receipt' => json_encode( $receipt, JSON_THROW_ON_ERROR ) ], __METHOD__ );
            $db->update( 'eql_eoz_state', [ 'eos_events' => (int)$state->eos_events + $accepted,
                'eos_batches' => (int)$state->eos_batches + 1 ], [ 'eos_id' => 1 ], __METHOD__ );
            $db->endAtomic( __METHOD__ );return $receipt;
        } catch ( \Throwable $error ) {
            $db->cancelAtomic( __METHOD__ );throw $error;
        }
    }

    private function submit( $db, int $actor, array $batch, array &$receipt, object $state, string $now ): int {
        $actorEvents = $this->quota( 'EQLClientDataObservationActorMaxEvents' ) > 0
            ? (int)$db->selectField( 'eql_eoz_observations', 'COUNT(*)', [ 'eoo_actor' => $actor ], __METHOD__, [ 'FOR UPDATE' ] ) : 0;
        $ids = array_column( $batch['events'], 'id' ); $existing = [];
        if ( $ids ) {
            $rows = $db->select( 'eql_eoz_observations', [ 'eoo_key', 'eoo_hash' ],
                [ 'eoo_actor' => $actor, 'eoo_key' => $ids ], __METHOD__, [ 'FOR UPDATE' ] );
            foreach ( $rows as $row ) { $existing[$row->eoo_key] = $row->eoo_hash; }
        }
        $accepted = 0; $projectionRecords = [];
        $projecting = CumulativeDropStore::state( $db ) !== null;
        foreach ( $batch['events'] as $event ) {
            $id = $event['id']; $hash = ObservationPayload::hash( $event );
            if ( isset( $existing[$id] ) ) {
                $receipt[hash_equals( $existing[$id], $hash ) ? 'duplicates' : 'conflicts'][] = $id;continue;
            }
            if ( $this->atCapacity( 'EQLClientDataObservationMaxEvents', (int)$state->eos_events + $accepted ) ||
                $this->atCapacity( 'EQLClientDataObservationActorMaxEvents', $actorEvents + $accepted ) ) {
                $receipt['rejected'][] = [ 'id' => $id, 'code' => 'capacity' ];continue;
            }
            $db->insert( 'eql_eoz_observations', [ 'eoo_actor' => $actor, 'eoo_key' => $id,
                'eoo_hash' => $hash, 'eoo_batch' => $batch['batchId'], 'eoo_kind' => $event['kind'],
                'eoo_observed' => ( new \DateTimeImmutable( $event['observedAt'] ) )->format( 'YmdHis' ),
                'eoo_received' => $now,
                'eoo_payload' => json_encode( $event, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR ) ], __METHOD__ );
            if ( $projecting ) { $projectionRecords[] = [ 'eoo_id' => $db->insertId(), 'eoo_actor' => $actor,
                'eoo_batch' => $batch['batchId'], 'eoo_observed' => ( new \DateTimeImmutable( $event['observedAt'] ) )->format( 'YmdHis' ),
                'eoo_kind' => $event['kind'], 'eoo_received' => $now,
                'eoo_payload' => json_encode( $event, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR ) ]; }
            $receipt['accepted'][] = $id; $accepted++;
        }
        CumulativeDropStore::accepted( $db, $projectionRecords, $this->aliases );
        return $accepted;
    }

    /** Called under the same global writer lock and receipt transaction as submit. */
    private function supplement( $db, int $actor, array $batch, array &$receipt ): void {
        if ( !$batch['events'] ) { return; }
        $rows = $db->select( [ 'o' => 'eql_eoz_observations', 'i' => 'eql_eoz_details' ],
            [ 'eoo_id', 'eoo_key', 'eoo_actor', 'eoo_payload', 'eoo_kind', 'eoo_received', 'eod_fields', 'eod_batches' ],
            [ 'eoo_actor' => $actor, 'eoo_key' => array_column( $batch['events'], 'id' ) ],
            __METHOD__, [ 'FOR UPDATE' ], [ 'i' => [ 'LEFT JOIN', 'eod_observation=eoo_id' ] ] );
        $existing = [];
        foreach ( $rows as $row ) { $existing[$row->eoo_key] = $row; }
        $moves = [];
        foreach ( $batch['events'] as $event ) {
            $id = $event['id'];
            $row = $existing[$id] ?? null;
            if ( !$row ) {
                // Another actor's ID is indistinguishable from a nonexistent one.
                $receipt['rejected'][] = [ 'id' => $id, 'code' => 'unknown-event' ];
                continue;
            }
            $original = json_decode( $row->eoo_payload, true, 16, JSON_THROW_ON_ERROR );
            $saved = json_decode( $row->eod_fields ?? '{}', true, 8, JSON_THROW_ON_ERROR );
            try {
                $added = ObservationPayload::additions( $original, $saved, $event );
            } catch ( \InvalidArgumentException $error ) {
                $receipt['rejected'][] = [ 'id' => $id, 'code' => $error->getMessage() ];
                continue;
            }
            if ( !$added ) {
                $receipt[$added === null ? 'conflicts' : 'duplicates'][] = $id;
                continue;
            }
            $batches = json_decode( $row->eod_batches ?? '{}', true, 8, JSON_THROW_ON_ERROR );
            $key = [ 'eod_observation' => $row->eoo_id ];
            $values = [
                'eod_fields' => json_encode( $saved + $added, JSON_THROW_ON_ERROR ),
                'eod_batches' => json_encode( $batches + array_fill_keys( array_keys( $added ), $batch['batchId'] ), JSON_THROW_ON_ERROR )
            ];
            if ( $saved ) { $db->update( 'eql_eoz_details', $values, $key, __METHOD__ ); }
            else { $db->insert( 'eql_eoz_details', $key + $values, __METHOD__ ); }
            if ( $row->eoo_kind === 'loot' && $original['sourceKind'] === 'explicit-corpse' ) {
                if ( isset( $added['zone'] ) ) {
                    // The raw zone and zone title were empty, so this could never have been a public report.
                    $moves[(int)$row->eoo_id] = [ 'newZone' => $values + (array)$row ];
                } elseif ( isset( $added['instance'] ) ) {
                    $moves[(int)$row->eoo_id] = [ 'instance' => $added['instance'] ];
                }
            }
            $receipt['accepted'][] = $id;
        }
        CumulativeDropStore::applyDetails( $db, $actor, $moves, $this->aliases );
    }
}
