<?php
/** Synthetic requests over the same cache. No MediaWiki setup, account, database or file writes. */
declare( strict_types = 1 );

require_once __DIR__ . '/../extensions/ClassSlotEquip/EquipmentComparison.php';

$checks = 0;
function check( bool $condition, string $message ): void {
	global $checks;
	if ( !$condition ) { throw new RuntimeException( $message ); }
	$checks++;
}

final class FixtureEquipmentCache {
	public array $items = [];
	public array $ttls = [];
	public int $hits = 0;
	public int $misses = 0;
	public string $failure = '';

	public function makeKey( string ...$parts ): string {
		return implode( ':', $parts );
	}

	public function get( string $key ): array|false {
		if ( $this->failure === 'read' ) { throw new RuntimeException( 'Synthetic read failure' ); }
		if ( $this->failure !== 'offline' && isset( $this->items[$key] ) ) {
			$this->hits++;
			return $this->items[$key];
		}
		$this->misses++;
		return false;
	}

	public function set( string $key, array $value, int $ttl ): bool {
		if ( $this->failure === 'write' ) { throw new RuntimeException( 'Synthetic write failure' ); }
		if ( $this->failure === 'offline' ) { return false; }
		$this->ttls[] = $ttl;
		$this->items[$key] = $value;
		return true;
	}
}

function records( EquipmentComparison $comparison ): array {
	$document = new DOMDocument();
	$document->loadHTML( '<?xml encoding="UTF-8">' . $comparison->render(), LIBXML_NONET );
	$nodes = ( new DOMXPath( $document ) )->query( '//body/div[@hidden and @class="eql-equipment-bases"]' );
	check( $nodes->length === 1 && $document->getElementsByTagName( 'body' )->item( 0 )->getElementsByTagName( '*' )->length === 1,
		'Only a hidden text container is rendered, even for markup-like titles.' );
	return json_decode( $nodes->item( 0 )->textContent, true, 16, JSON_THROW_ON_ERROR );
}

function article( string $block, string $notes = '', string $era = 'Classic' ): string {
	return '{{Era|' . $era . "}}\n{{Itempage\n|statsblock=" . $block . "\n|notes=" . $notes . "\n}}";
}

// Every invocation starts a new builder. The article title stays the same through every edit.
function request( FixtureEquipmentCache $cache, string $block, string $source ): array {
	$comparison = new EquipmentComparison( $cache );
	check( $comparison->add( 'Fixture Helm', $block, $source ) === 0, 'Row IDs start at zero for each request.' );
	$rows = records( $comparison );
	check( count( $rows ) === 1 && $rows[0][0] === 'Fixture Helm', 'Results belong to the current request only.' );
	return $rows[0][1];
}

$cache = new FixtureEquipmentCache();
$original = 'Slot: HEAD<br>Class: WAR CLR<br>Race: ALL<br>HP: 20';
$edited = str_replace( 'HP: 20', 'HP: 80', $original );
$first = request( $cache, $original, article( $original ) );
check( $first['stats']['HP'] === 20 && $cache->misses === 1 && !$cache->hits, 'Cold article parsed once.' );
check( request( $cache, $original, article( $original ) ) === $first && $cache->hits === 1, 'Unchanged article reused.' );
$second = request( $cache, $edited, article( $edited ) );
check( $second['stats']['HP'] === 80 && $cache->misses === 2, 'An edited stat takes effect on the next request.' );
$event = request( $cache, $edited, article( $edited, 'GM event' ) );
check( !empty( $event['unavailable'] ) && $cache->misses === 3, 'A notes-only edit immediately removes availability.' );
$era = request( $cache, $edited, article( $edited, 'GM event', 'Chardok Revamp' ) );
check( $era['era'] === 'Kunark' && $era['eraKeys'] === [ 'chardokrevamp' ] && $cache->misses === 4,
	'An era-only edit replaces the old expansion and sub-era.' );
$available = request( $cache, $edited, article( $edited, 'Fixture note', 'Chardok Revamp' ) );
check( empty( $available['unavailable'] ) && $available['stats']['HP'] === 80 && $cache->misses === 5,
	'Removing the restriction restores availability without waiting for expiry.' );

$invalid = 'Slot: HEAD<br>Class: WAR CLR';
check( request( $cache, $invalid, article( $invalid ) ) === [] && $cache->misses === 6, 'Invalid cards never reuse old scores.' );
check( request( $cache, $invalid, article( $invalid ) ) === [] && $cache->hits === 2, 'A negative result is reusable.' );
check( request( $cache, $edited, article( $edited ) ) === $second && $cache->hits === 3, 'Repairing a card bypasses its cached negative result.' );

$title = 'Élan & "Stone" </div><span>escaped</span>';
$list = new EquipmentComparison( $cache );
check( $list->render() === '', 'No placeholder data on an empty result.' );
$list->add( $title, $edited, article( $edited ) );
$list->add( 'Other Helm', $edited, article( $edited ) );
check( records( $list ) === [ [ $title, $second ], [ 'Other Helm', $second ] ] && $cache->hits === 5,
	'Identical public facts never substitute another row title or introduce HTML.' );
check( count( $cache->ttls ) === 6 && min( $cache->ttls ) > 0 && max( $cache->ttls ) <= 86400,
	'Only cache misses write data. Unreachable prior versions expire within one day.' );
foreach ( $cache->items as $key => $base ) {
	check( !array_diff( array_keys( $base ), [ 'slots', 'classes', 'stats', 'displayLines', 'eraKeys', 'era', 'unavailable' ] ) &&
		!preg_match( '/Fixture|Other Helm|escaped|GM event|Itempage/', $key . json_encode( $base, JSON_THROW_ON_ERROR ) ),
		'Shared entries contain only the public item model, without titles, raw source, player choices or scores.' );
}

$isolated = new FixtureEquipmentCache();
check( request( $isolated, $original, '' )['stats']['HP'] === 20 && request( $isolated, $edited, '' )['stats']['HP'] === 80,
	'Isolated blocks do not share stale results when no article source is available.' );
foreach ( [ 'offline', 'read', 'write' ] as $failure ) {
	$failed = new FixtureEquipmentCache();
	$failed->failure = $failure;
	check( request( $failed, $edited, article( $edited ) ) === $second, "Current item facts survive a cache failure ($failure)." );
}
echo "Equipment comparison cache passed $checks synthetic checks.\n";
