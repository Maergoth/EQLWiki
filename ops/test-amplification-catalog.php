<?php

declare( strict_types = 1 );

require_once __DIR__ . '/../extensions/ItemLevelSlider/AmplificationCatalog.php';

function catalogFromText( string $text ): array {
	$input = fopen( 'php://temp', 'w+b' );
	fwrite( $input, $text );
	rewind( $input );
	try {
		return AmplificationCatalog::read( $input );
	} finally {
		fclose( $input );
	}
}

function expectDonors( bool $ok, string $check ): void {
	if ( !$ok ) { throw new RuntimeException( $check ); }
}

$weapon = [
	'wikiTitle' => 'Synthetic weapon', 'era' => 'Classic',
	'classes' => [ 'SHD', 'WAR' ], 'slots' => [ 'PRIMARY' ], 'iconId' => 123,
	'stats' => [ 'DMG' => 15, 'DELAY' => 40, 'SV_DISEASE' => 25, 'HASTE' => 100, 'BANE_DMG' => 5 ],
	'displayLines' => [ 'Class: SHD WAR' ], 'notes' => 'Never return free text',
	'irrelevant' => [ 'items' => [ 'private fixture' ] ],
];
$rows = [
	$weapon,
	array_replace( $weapon, [
		'wikiTitle' => 'Excluded classes', 'classes' => [ 'ALL', 'CLR' ], 'era' => 'Kunark',
		'slots' => [ 'AMMO', 'RANGE', 'UNKNOWN', 'RANGE', 'BACK' ],
		'displayLines' => [ 'Class: ALL EXCEPT CLR NEC' ], 'notes' => 'GM Event reward',
	] ),
	array_replace( $weapon, [ 'classes' => [] ] ),
	array_replace( $weapon, [ 'classes' => [ 'NONE' ] ] ),
	array_replace( $weapon, [ 'era' => 'Velious' ] ),
	array_replace( $weapon, [ 'era' => 'Unknown' ] ),
	array_replace( $weapon, [ 'slots' => [ 'AMMO' ] ] ),
	array_replace( $weapon, [ 'stats' => [ 'DMG' => 5, 'DELAY' => 0 ] ] ),
	array_replace( $weapon, [ 'stats' => [ 'DMG' => 5.2, 'DELAY' => 2 ] ] ),
	array_replace( $weapon, [ 'stats' => [ 'DMG' => 5 ] ] ),
];
$pack = [
	'meta' => [
		'schemaVersion' => 3, 'sample' => false, 'wikiEntitiesComplete' => true,
		'currentEra' => 'Kunark', 'counts' => [ 'items' => count( $rows ) ],
	],
	'npcs' => [ [ 'items' => [ $weapon ], 'ignored' => str_repeat( 'x', 300000 ) ] ],
	'items' => $rows, 'icons' => [ 'not public through this endpoint' ],
];
$encode = static fn ( array $data ) => json_encode( $data, JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR );
$text = $encode( $pack );
$items = catalogFromText( $text );
expectDonors( count( $items ) === 2, 'Availability and weapon eligibility' );
expectDonors( $items[1]['slots'] === [ 'RANGE', 'AMMO', 'BACK' ], 'Retain only known additional slots' );
expectDonors( $items[0] === [
	'title' => 'Synthetic weapon', 'classes' => [ 'WAR', 'SHD' ], 'slots' => [ 'PRIMARY' ],
	'stats' => [ 'DMG' => 15, 'DELAY' => 40, 'SV_DISEASE' => 25 ], 'iconId' => 123,
], 'Only intended public fields' );
expectDonors( count( $items[1]['classes'] ) === 14 &&
	!array_intersect( [ 'CLR', 'NEC' ], $items[1]['classes'] ) && $items[1]['event'], 'Exclusions and GM event' );
foreach ( [
	'sample' => true, 'wikiEntitiesComplete' => false, 'schemaVersion' => 4,
	'counts' => [ 'items' => 2 ], 'currentEra' => 'Unknown',
] as $key => $value ) {
	$invalid = $pack;
	$invalid['meta'][$key] = $value;
	expectDonors( catalogFromText( $encode( $invalid ) ) === [], $key );
}
expectDonors( catalogFromText( substr( $text, 0, -250 ) ) === [], 'Truncated items' );
expectDonors( catalogFromText( str_replace( '"DMG": 15', '"DMG": ???', $text ) ) === [], 'Broken record' );
expectDonors( catalogFromText( json_encode( $pack ) ) === [], 'Unknown layout' );
echo "Weapon index passed projection, class, event, era, count, malformed and incomplete pack checks.\n";
