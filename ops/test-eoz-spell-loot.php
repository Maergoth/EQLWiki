<?php
/** Source-only exporter checks. Reuse the anonymous revision and raid membership fixtures. */
if ( PHP_SAPI !== 'cli' ) { exit( "CLI only.\n" ); }
require __DIR__ . '/test-eoz-raid-exporter.php';

$checks = 0;
$spellRecords = static function ( string $text, array $flags = [], string $title = 'Fire Giant Warrior' ) use ( $factory, $call ) {
    $GLOBALS['fixtures'][$title] = $flags + [ 'text' => $text ];
    $row = (object)[ 'page_namespace' => 0, 'page_title' => str_replace( ' ', '_', $title ) ];
    $rows = $call( 'applyNpcInstanceVariants', $call( 'buildNpcRecords', $factory, $row, [] ) );
    $result = [];
    foreach ( $rows as $record ) {
        if ( isset( $record['_spellLoot'] ) ) { throw new RuntimeException( 'Internal spell scopes leaked.' ); }
        $result[$record['zone']][$record['instanceType']] = $record['spellLoot'] ?? null;
    }
    return $result;
};
$zone = "Nagafen's Lair (Sol B)";
$text = <<<WIKI
{{Namedmobpage
|zone=[[{$zone}]]
|known_loot=
<ul><li>[[Ash Wave|Spell: Ash Wave]] <span class='drare'>(Ultra Rare)</span>
</li><li> Spell: [[New_Dawn]] <span class='drare'>(Rarity?)</span> <span class='ddb'>[3] 1x 15%</span></li></ul>
* [[Spell: Fog]]
* {{:Spell: Gale}}
* Spell: Seer's Sight (Uncommon)
* [[Conjure: Fire|Spell: Conjure: Fire]]
* Spell: Special:Forbidden
* Spell: Ash Wave
* Level 50+ Kunark Spells
* Spell: Random Spells
* [[Another Page|Spell: Wrong]]
* [[File:Spell: Secret]]
* [[Spell: Bogus]] is a quest reward
* [[Not a Scroll]] (see [[Spell: Extra]])
<!-- * Spell: Hidden -->
<nowiki>
* Spell: Example
</nowiki>
{{Unknown|
* Spell: Inside
}}
|commonloot=
* Spell: Comet
|description=
* Spell: Prose
}}
WIKI;
$scrolls = [ 'Spell: Ash Wave', 'Spell: New Dawn', 'Spell: Fog', 'Spell: Gale', "Spell: Seer's Sight", 'Spell: Conjure: Fire', 'Spell: Comet' ];
$expect( $spellRecords( $text ), [ $zone => [ 'normal' => $scrolls, 'raid' => $scrolls ] ], 'Literal shared scrolls only, deduplicated' );
foreach ( [ 'private' => true, 'hidden' => true, 'publicText' => $npc( $zone ) ] as $key => $value ) {
    $expect( $spellRecords( $text, [ $key => $value ] ), [ $zone => [ 'normal' => null, 'raid' => null ] ], 'No spell evidence from ' . $key );
}
$split = $withLoot( $npc( $zone ), "* Spell: Public\n== Raid Instance ==\n* Spell: Raid" );
$separate = $withLoot( $npc( $zone ), '* Spell: Public' ) . "\n== Raid Instance ==\n" .
    $withLoot( $npc( $zone ), '* Spell: Raid' );
foreach ( [ $split, $separate ] as $authored ) {
    $expect( $spellRecords( $authored ), [ $zone => [ 'normal' => [ 'Spell: Public' ], 'raid' => [ 'Spell: Raid' ] ] ],
        'Separate instance loot sections or separate NPC templates' );
}
$zones = $withLoot( $npc( 'West Karana]] or [[The Warrens' ), "== West Karana ==\n* Spell: West\n[[The Warrens]]\n* Spell: East" );
$expect( $spellRecords( $zones ), [ 'West Karana' => [ 'normal' => [ 'Spell: West' ] ], 'The Warrens' => [ 'normal' => [ 'Spell: East' ] ] ],
    'A zone heading restricts the following spells to that spawn zone' );
echo "Spell loot producer checks passed ($checks).\n";
