<?php
/** Synthetic, standalone checks for the observed-loot display only. */
require_once __DIR__ . '/../extensions/DynamicZoneList/NpcLootWikitext.php';

$checks = 0;
$check = static function ( string $title, string $source, array $expected ) use ( &$checks ): void {
	$actual = EqlNpcLootWikitext::displaySetItems( $source, $title );
	if ( $actual !== $expected ) {
		throw new RuntimeException( "$title returned " . json_encode( $actual ) . ', expected ' . json_encode( $expected ) );
	}
	$checks++;
};

$pair = [ 'Test Boots', 'Other Cloak' ];
$gear = '[[A zone]] {{:An ingredient}} {{Gear Set|Test_Boots|[[Other  Cloak|Label]]|Test Boots}}';
$check( 'Example Armor', $gear, $pair );
$check( 'Example Armor', '{{Gear Set|Test Boots}}{{Gear Set|Other Cloak}}', $pair );
$check( 'Example Armor', '{{Gear Set|Test Boots|{{Wrapper|Other Cloak}}}}', [] );
$check( 'Example Armor', '{{Gear Set|Test Boots|Other Cloak', [] );
$check( 'Example Armor', '{{Gear Set|Test Boots|Other Cloak}} }}', [] );
$check( 'Example Armor', "<nowiki>$gear</nowiki><!--$gear-->{{Wrapper|$gear}}", [] );
$check( 'Cultural Tradeskills: Example', $gear, [] );
$check( 'Dragon Talismans', $gear, [] );

$list = 'From [[Example Zone]]. <ul><li>{{:Test Boots}}</li><li> {{:Other_Cloak}} </li></ul>';
foreach ( [ 'Classic Mid-Tier Treasures', 'Classic High Tier Treasures', 'Classic Raid Tier Treasures' ] as $title ) {
	$check( $title, $list, $pair );
	$check( $title, "{{Wrapper|$list}}", [] );
	$check( $title, 'Only if special. ' . $list, [] );
	$check( $title, '{{gear set|Test Boots|Other Cloak}}', [] );
}
$check( 'Ratmen Velium Weapons', $list, [] );
$check( 'Imbrued Platemail Armor', $list, $pair );
$check( 'Blue Bamboo Armor', "<ul><li>[[Test Boots]]</li><li>[[Other Cloak]]</li></ul>\n== Sources ==\n* [[Example mob]]", $pair );

$bullets = "{{Classic Era}}\nFrom [[Zone]].\n*[[Test Boots]]\n* [[Other_Cloak|Label]]\n" .
	"<!--\n* [[Comment]]\n-->\n<pre>\n* [[Example]]\n</pre>\n{{Wrapper|\n* [[Hidden]]\n}}\n" .
	"* [[See elsewhere]] notes\n[[Category:Armor Sets]]\n== See also ==\n* [[Unrelated skill]]";
foreach ( [ 'Rusty Weapons', 'Tarnished Weapons', 'Shadowed Weapons', 'Decayed Armor' ] as $title ) {
	$check( $title, $bullets, $pair );
}
$steel = "*[[Test Boots]]\n\nThe following only drop in [[Another zone]]:\n*[[Other Cloak]]";
$check( 'Fine Steel Weapons', $steel, $pair );
$check( 'Other Page', $steel, [] );
if ( EqlNpcLootWikitext::finiteCollectionItems( $steel, $complete ) || $complete ) {
	throw new RuntimeException( 'A conditional display list must not establish reciprocal drops.' );
}

$table = "{| class=\"wikitable\"\n! Item\n|-\n|{{:Test Boots}}\n| {{:Note}}\n|-\n| {{:Other_Cloak}}\n|}";
foreach ( [ 'Bronze Weapons', 'Armor of Distraction', 'Cured Silk Armor Set', 'Crystalline Silk Armor' ] as $title ) {
	$check( $title, "{{:Unrelated}}\n$table", $pair );
}
$check( 'Bronze Weapons', substr( $table, 0, -2 ), [] );
$check( 'Bronze Weapons', "{{Wrapper|\n$table\n}}", [] );
$html = '<table class="example"><tr><td>{{:Test Boots}}</td><td>{{:Note}}</td></tr>' .
	'<tr><td>{{:Other Cloak}}</td></tr></table>';
foreach ( [ 'Armor of Conjuration', 'Maleficent Armor', "Warlord's Armor" ] as $title ) {
	$check( $title, $html, $pair );
}
$check( 'Dragon Armor', $html, [] );
$check( 'Bronze Weapons', str_repeat( ' ', 524289 ) . $table, [] );

echo "$checks observed-loot set membership checks passed.\n";
