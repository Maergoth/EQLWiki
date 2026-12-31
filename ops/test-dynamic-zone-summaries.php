<?php
/** Offline NPC list checks. No wiki configuration, page reads or writes. */
declare( strict_types = 1 );

class SpecialPage {
	public function __construct( string $name ) {}
}
$wgEnableMagicLinks = $wgUrlProtocols = [];
require __DIR__ . '/../includes/GlobalFunctions.php';
require __DIR__ . '/../extensions/DynamicZoneList/DynamicZoneList_body.php';
$list = new DynamicZoneList();
$summary = static function ( string $text ) use ( $list ): string {
	$row = $list->parseNPCPage( "{{Namedmobpage\n|race=Human\n|class=[[Cleric]]\n|level=43\n" .
		"|location=Tunnel\n|description=$text\n|known_loot=<ul><li>[[Test ring]]</li></ul>\n|factions=None\n}}" );
	if ( array_slice( $row, 0, 5 ) !== [ 'Human', '[[Cleric]]', '43', 'Tunnel', '[[Test ring]]' ] ) {
		throw new RuntimeException( 'Description changed an adjacent NPC field.' );
	}
	return $row[5];
};
$table = '<table class="eoTable2"><tr><th scope="col">Ability</th><th>' . str_repeat( 'Impact ', 25 ) .
	'</th></tr><tr><td>Gate</td><td>Escape</td></tr></table>';
$prose = 'Casts [[Necromancer]] spells.';
$checks = [
	[ "=== Abilities and Mechanics ===\n$table\n\n$prose", $prose ],
	[ "Before <TABLE><tr><td>$table</td></tr></TABLE> after.", 'Before after.' ],
	[ "Before\n$table\n$table", 'Before' ],
	[ 'Intact.<table><tr><th>Unfinished', 'Intact.' ],
	[ "Before\n{| class=wikitable\n|-\n! Heading\n| Cell\n|}\nAfter", 'Before After' ],
	[ "<!-- <table> -->$prose", $prose ],
	[ 'Plain [[Target|link]] and <b>text</b>.<br>Next.', 'Plain [[Target|link]] and text. Next.' ],
	[ str_repeat( 'é', 120 ), str_repeat( 'é', 120 ) ],
	[ '[[Target|Label]] ' . str_repeat( '龍', 125 ), 'Label ' . str_repeat( '龍', 113 ) . '…' ],
	[ $table, '' ]
];
foreach ( $checks as [ $input, $expected ] ) {
	$actual = $summary( $input );
	if ( $actual !== $expected ) {
		throw new RuntimeException( "Expected '$expected', got '$actual'." );
	}
}
echo "Zone NPC summaries passed for tables, adjacent fields, links and Unicode.\n";
