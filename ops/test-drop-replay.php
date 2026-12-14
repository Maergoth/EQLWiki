<?php
/** Synthetic replay evidence only. No wiki bootstrap, external requests or persistent writes. */
declare( strict_types = 1 );

use EQLClientData\DropObservationSummary;
use EQLClientData\DropReplay;
use EQLClientData\ObservationPayload;

require __DIR__ . '/../extensions/EQLClientData/includes/ObservationPayload.php';
require __DIR__ . '/../extensions/EQLClientData/includes/DropIdentity.php';
require __DIR__ . '/../extensions/EQLClientData/includes/DropObservationSummary.php';
require __DIR__ . '/../extensions/EQLClientData/includes/DropReplay.php';

$checks = 0;
function check( bool $ok, string $description ): void {
	global $checks;
	if ( !$ok ) { throw new RuntimeException( $description ); }
	$checks++;
}

/** Re-ordering the same loot or refreshing catalog hints must not change the original evidence. */
function batch( int $start, array $slots = [ 0, 1, 2 ], array $common = [], array $edits = [] ): array {
	$items = [ 'Mana Robe', 'Test Cloak', 'Test Band', 'Test Stone' ];
	$rows = [];
	foreach ( $slots as $offset => $slot ) {
		$id = $start + $offset;
		$event = ObservationPayload::event( ( $edits[$offset] ?? [] ) + $common + [
			'id' => "synthetic-$id", 'kind' => 'loot', 'sourceKind' => 'explicit-corpse',
			'observedAt' => '2026-01-01T05:09:' . [ '21', '21', '22', '23' ][$slot] . '.000Z',
			'server' => 'Fixture', 'zone' => 'The Ruins of Sebilis', 'npc' => 'Test Dragon',
			'instance' => 'normal', 'item' => $items[$slot], 'quantity' => 1, 'tier' => 2,
			'sourceToken' => 'source-A', 'sessionToken' => "session-$start", 'sequence' => $id,
			'catalogVersion' => "fixture-$start", 'zoneTitle' => $start === 10 ? 'The Ruins of Sebilis' : 'Old Sebilis',
			'itemTitle' => $slot === 0 && $start === 10 ? 'Manna Robe' : $items[$slot]
		], strtotime( '2026-01-02T00:00:00Z' ) );
		$rows[] = [
			'eoo_id' => $id, 'eoo_actor' => 17, 'eoo_batch' => "fixture-$start", 'eoo_kind' => $event['kind'],
			'eoo_observed' => ( new DateTimeImmutable( $event['observedAt'] ) )->format( 'YmdHis' ),
			'eoo_received' => '20260101070000', 'eoo_payload' => json_encode( $event, JSON_THROW_ON_ERROR )
		];
	}
	return $rows;
}

function compareBatches( array $first, array $later, ?DropReplay $detector = null ): array {
	$detector ??= new DropReplay();
	foreach ( $first as $a ) {
		foreach ( $later as $b ) { $detector->compare( (object)$a, (object)$b ); }
	}
	return $detector->duplicates();
}

$first = batch( 10 );
$later = batch( 20, [ 2, 0, 1 ], [ 'npcTitle' => 'Fixture Dragon' ] );
$third = batch( 30 );
$expected = [ 20 => 12, 21 => 10, 22 => 11 ];
$original = DropObservationSummary::cumulativeRecord( $first[0], [] );
$changed = DropObservationSummary::cumulativeRecord( $later[1], [] );
check( $original && $changed && $original['id'] !== $changed['id'], 'The same raw event has two distinct physical aggregate identities.' );
check( compareBatches( $first, $later ) === $expected, 'Match original evidence across new IDs, order, catalog, title and session changes.' );
check( compareBatches( $later, $first ) === [], 'Never suppress the earlier observation.' );
$chain = new DropReplay();
compareBatches( $later, $third, $chain );
$all = $expected + [ 30 => 10, 31 => 11, 32 => 12 ];
check( compareBatches( $first, $later, $chain ) === $all, 'A third replay resolves through the second to the earliest retained events.' );
check( compareBatches( $first, $third, $chain ) === $all, 'Direct and transitive matches agree.' );
check( compareBatches( $first, batch( 20, [ 0 ] ) ) === [], 'One matching report is insufficient.' );
check( compareBatches( $first, batch( 20, [ 0, 1 ] ) ) === [], 'Two matching reports are insufficient.' );
check( compareBatches( $first, batch( 20, [ 0, 2 ] ) ) === [], 'Even two separate timestamps are insufficient.' );
$fractions = array_map( static fn ( $ms ) => [ 'observedAt' => "2026-01-01T05:09:21.$ms" . 'Z' ], [ '001', '002', '003' ] );
check( compareBatches( batch( 10, [ 0, 1, 2 ], [], $fractions ), batch( 20, [ 0, 1, 2 ], [], $fractions ) ) === [],
	'Several distinct timestamps in one second cannot qualify as a historical replay.' );
check( compareBatches( $first, array_merge( batch( 20, [ 0, 1 ] ), batch( 30, [ 2 ] ) ) ) === [],
		'Do not combine matches from separate delivery pairs.' );
check( compareBatches( batch( 10, [ 0, 1, 2, 2 ] ), $later ) === [], 'Ambiguous earlier multiplicity cannot count toward the minimum.' );
check( compareBatches( $first, batch( 20, [ 0, 1, 2, 2 ] ) ) === [], 'Ambiguous later multiplicity cannot count toward the minimum.' );
check( compareBatches( batch( 10, [ 0, 1, 2, 3 ] ), batch( 20, [ 2, 0, 1, 3, 3 ] ) ) === $expected,
	'Keep both ambiguous copies even when three other matches qualify.' );
foreach ( [
	'item' => 'Manna Robe', 'npc' => 'Other Dragon', 'zone' => 'Old Sebilis', 'instance' => 'raid',
	'observedAt' => '2026-01-01T05:09:21.001Z', 'server' => 'Fixture B', 'tier' => 1, 'quantity' => 2,
	'sourceToken' => 'source-B', 'sourceKind' => 'recent-kill', 'characterName' => 'Test Character'
] as $key => $value ) {
	$oneChanged = batch( 20, [ 0, 1, 2 ], [], [ [ $key => $value ] ] );
	check( compareBatches( $first, $oneChanged ) === [], "One changed $key leaves only two matches." );
}
foreach ( [ [ 'eoo_actor' => 18 ], [ 'eoo_batch' => 'fixture-10' ] ] as $override ) {
	check( compareBatches( $first, array_map( static fn ( $row ) => $override + $row, $later ) ) === [],
		'Two witnesses and a single batch both remain independent.' );
}
$invalidActor = static fn ( $row ) => [ 'eoo_actor' => -1 ] + $row;
check( compareBatches( array_map( $invalidActor, $first ), array_map( $invalidActor, $later ) ) === [],
	'An invalid actor cannot qualify even on both sides.' );
foreach ( [
	'one timestamp' => [ 'observedAt' => '2026-01-01T05:09:21.000Z' ],
	'one item' => [ 'item' => 'Test Scroll' ],
	'inferred loot' => [ 'sourceKind' => 'recent-kill' ],
	'provider loot' => [ 'sourceKind' => 'explicit-source' ],
	'missing server' => [ 'server' => '' ], 'missing zone' => [ 'zone' => '' ]
] as $case => $common ) {
	check( compareBatches( batch( 10, [ 0, 2, 3 ], $common ), batch( 20, [ 0, 2, 3 ], $common ) ) === [],
		"Insufficient or ineligible evidence for $case." );
}
foreach ( [ 'sourceToken' => 'source-B', 'characterName' => 'Second Character', 'server' => 'Fixture B' ] as $field => $other ) {
	$edits = [ [ $field => $other ] ];
	check( compareBatches( batch( 10, [ 0, 1, 2 ], [], $edits ), batch( 20, [ 0, 1, 2 ], [], $edits ) ) === [],
		"Matching pairs across different $field values cannot combine." );
}

// Verify the live writer's bounded candidate lookup without loading real account or log data.
$db = new class {
	public array $prior = [];
	public int $reads = 0;
	public function select( $tables, $fields, $conditions, $caller, $options, $joins ): iterable {
		$this->reads++;
		check( $conditions['eoo_actor'] === 17 && $conditions['eoo_kind'] === 'loot' &&
			count( array_filter( $conditions['eoo_observed'], 'is_string' ) ) === 2 &&
			in_array( 'r.dpr_entry IS NOT NULL', $conditions, true ) && in_array( 'FOR UPDATE', $options, true ) &&
			$options['LIMIT'] === 1001, 'Read only bounded prior projected loot for this actor and the candidate times.' );
		foreach ( $this->prior as $row ) { yield (object)$row; }
	}
};
$db->prior = $first;
check( DropReplay::incoming( $db, $later ) === $expected, 'The live writer matches the historical classification.' );
check( DropReplay::incoming( $db, $third ) === [ 30 => 10, 31 => 11, 32 => 12 ], 'A third delivery still matches the surviving original.' );
check( DropReplay::incoming( $db, array_slice( $later, 0, 2 ) ) === [] && $db->reads === 2,
	'Small batches cause no database read.' );
check( DropReplay::incoming( $db, batch( 20, [ 0, 1, 2 ], [], $fractions ) ) === [] && $db->reads === 2,
	'Sub-second variation alone cannot start a live replay lookup.' );
$db->prior = array_merge( $first, array_fill( 0, 998, [ 'eoo_actor' => 17, 'eoo_id' => 1, 'eoo_batch' => 'overflow',
	'eoo_observed' => $first[0]['eoo_observed'], 'eoo_payload' => '{}' ] ) );
check( DropReplay::incoming( $db, $later ) === [], 'Skip the complete decision when the candidate limit is exceeded.' );
echo "Drop replay: $checks synthetic checks passed.\n";
