<?php
/** Synthetic requests over the same cache. Only a disposable private SQLite test directory. */
declare( strict_types = 1 );

require_once __DIR__ . '/../extensions/ClassSlotEquip/EquipmentComparison.php';

$checks = 0;
function check( bool $condition, string $message ): void {
	global $checks;
	if ( !$condition ) { throw new RuntimeException( $message ); }
	$checks++;
}

require_once __DIR__ . '/../extensions/ClassSlotEquip/EquipmentIndex.php';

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

$dir = sys_get_temp_dir() . '/eql-equipment-' . bin2hex( random_bytes( 8 ) );
mkdir( $dir, 0700 );
mkdir( "$dir/web", 0700 );
try {
	$block = 'Slot: HEAD<br>Class: WAR CLR<br>Race: ALL<br>HP: ';
	$articles = [
		10 => article( $block . '20' ), 11 => article( $block . '80' ),
		12 => article( $block . '80', 'GM event' ), 13 => article( $block . '80', '', 'Chardok Revamp' ),
		14 => article( 'Slot: HEAD<br>Class: WAR CLR' ), 15 => article( $block . '80<br>Effect: Spark' ),
		16 => article( $block . '80' . "\n|focus_effect = [[Shield]]" ),
	];
	$reads = [];
	$load = static function ( $batch ) use ( $articles, &$reads ) {
		$reads[] = $batch;
		return array_map( static fn ( $rev ) => EquipmentBase::fromPage( $articles[$rev] ) ?? [], $batch );
	};
	$search = static fn ( $ids ) => ( new EquipmentIndex( $dir, "$dir/web", 'fixture' ) )->get( $ids, $load );
	$both = [ 101 => 10, 102 => 11 ];
	$first = $search( $both );
	check( $first[101]['stats']['HP'] === 20 && $reads === [ $both ], 'Cold search batches all missing revisions.' );
	check( $search( $both ) === $first && count( $reads ) === 1, 'Fresh request opens no unchanged item pages.' );
	check( $search( [ 102 => 11 ] ) === [ 102 => $first[102] ] && count( $reads ) === 1, 'Other builds share page facts.' );
	$second = $search( [ 101 => 11, 102 => 11 ] );
	check( $second[101]['stats']['HP'] === 80 && $reads[1] === [ 101 => 11 ], 'Only the edited page is opened.' );
	check( !empty( $search( [ 101 => 12 ] )[101]['unavailable'] ), 'Notes-only changes invalidate.' );
	$era = $search( [ 101 => 13 ] )[101];
	check( $era['eraKeys'] === [ 'chardokrevamp' ] && empty( $era['unavailable'] ), 'Changes to availability and era apply.' );
	check( $search( [ 101 => 14 ] )[101] === [] && $search( [ 101 => 14 ] )[101] === [] &&
		count( $reads ) === 5, 'Invalid revisions never reuse old values or repeat the lookup.' );
	check( $search( [ 101 => 11 ] )[101] === $first[102], 'Repairing a card bypasses a negative result.' );
	foreach ( [ 15, 16 ] as $revision ) {
		check( !empty( $search( [ 101 => $revision ] )[101]['hasEffect'] ), 'Effects include separate focus fields.' );
	}
	$list = new EquipmentComparison();
	$title = 'Élan & "Stone" </div><span>escaped</span>';
	check( $list->render() === '', 'No comparison data on an empty result.' );
	check( $list->addBase( $title, $first[102], [] ) === 0, 'IDs are request-local.' );
	$list->addBase( 'Other Helm', $first[102], [ 'velious' ] );
	check( records( $list )[0] === [ $title, $first[102] ] && $list->eraKeys( 1, [] ) === [ 'classic', 'velious' ],
		'Markup-like titles are inert and category changes apply independently.' );
	check( $search( [ 102 => 11 ] )[102] === $first[102], 'Merged categories were never stored.' );
	$disabled = new EquipmentIndex( "$dir/web", "$dir/web", 'fixture' );
	check( $disabled->get( $both, $load ) === $first && !glob( "$dir/web/*" ), 'Web-visible paths cannot hold the index.' );
	$path = glob( "$dir/*.sqlite" )[0];
	$db = new PDO( 'sqlite:' . $path );
	check( $db->query( 'SELECT count(*) FROM items' )->fetchColumn() === 2, 'Only one version per page is retained.' );
	$db->exec( "UPDATE items SET data = 'broken' WHERE page = 102" );
	$db = null;
	check( $search( [ 102 => 11 ] )[102] === $first[102], 'Bad JSON falls back to an article read.' );
	file_put_contents( $path, 'invalid database' );
	check( $search( $both ) === $first, 'Broken index still serves current results.' );
} finally {
	foreach ( glob( "$dir/*.sqlite*" ) as $path ) { unlink( $path ); }
	rmdir( "$dir/web" );
	rmdir( $dir );
}
echo "Equipment index passed $checks synthetic checks.\n";
