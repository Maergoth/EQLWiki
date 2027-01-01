<?php

declare( strict_types = 1 );

require_once dirname( __DIR__ ) . '/DynamicZoneList/NpcLootWikitext.php';

/** The same small, unaugmented +0 record for a table row and a worn item. */
final class EquipmentBase {
	private const CLASSES = [
		'WAR', 'CLR', 'PAL', 'RNG', 'SHD', 'DRU', 'MNK', 'BRD',
		'ROG', 'SHM', 'NEC', 'WIZ', 'MAG', 'ENC', 'BST', 'BER',
	];
	private const SLOTS = [
		'EAR', 'HEAD', 'FACE', 'NECK', 'SHOULDERS', 'ARMS', 'BACK', 'WRIST', 'RANGE',
		'HANDS', 'PRIMARY', 'SECONDARY', 'FINGER', 'CHEST', 'LEGS', 'WAIST', 'FEET',
		'AMMO', 'CHARM', 'POWER SOURCE',
	];
	private const STATS = [
		'AC', 'HP', 'MP', 'END', 'STR', 'STA', 'AGI', 'DEX', 'WIS', 'INT', 'CHA',
		'HP_REGEN', 'MANA_REGEN', 'END_REGEN', 'HASTE', 'ATK', 'ACCURACY', 'AVOIDANCE',
		'SV_MAGIC', 'SV_FIRE', 'SV_COLD', 'SV_DISEASE', 'SV_POISON', 'SV_CORRUPTION',
		'DMG', 'DELAY', 'BACKSTAB_DMG',
	];
	private const ALIASES = [
		'MANA' => 'MP', 'ENDUR' => 'END', 'ENDURANCE' => 'END', 'ATTACK' => 'ATK',
		'MP_REGEN' => 'MANA_REGEN', 'ENDUR_REGEN' => 'END_REGEN', 'ENDURANCE_REGEN' => 'END_REGEN',
		'VOID' => 'SV_CORRUPTION', 'CORRUPTION' => 'SV_CORRUPTION', 'SV_VOID' => 'SV_CORRUPTION',
		'RESISTVOID' => 'SV_CORRUPTION', 'RESISTCORRUPTION' => 'SV_CORRUPTION',
		'DAMAGE' => 'DMG', 'ATK_DELAY' => 'DELAY', 'ATTACK_DELAY' => 'DELAY',
		'BACKSTAB' => 'BACKSTAB_DMG', 'BACKSTAB_DAMAGE' => 'BACKSTAB_DMG',
	];

	public static function fromPage( string $source, ?string &$iconId = null ): ?array {
		$card = EqlNpcLootWikitext::equipmentCard( $source );
		$iconId = $card['iconId'] ?? '';
		if ( !$card ) { return null; }
		$base = self::parse( $card['statsBlock'], $card['eras'], $card['unavailable'] );
		// A focus effect may be separate from the main stat block.
		if ( $base && empty( $base['hasEffect'] ) && str_contains( $source, 'focus_effect' ) &&
			EqlNpcLootWikitext::itemEffects( $source ) ) { $base['hasEffect'] = true; }
		return $base;
	}

	public static function fromBlock( string $statsBlock, string $templateText = '' ): ?array {
		// With article text available, require a single active top-level card
		// even if the legacy table found a plausible-looking block elsewhere.
		if ( preg_match( '/\{\{\s*(?:Template\s*:\s*)?Item(?:page|box)\b/i', $templateText ) ) {
			return self::fromPage( $templateText );
		}
		// Isolated blocks may have a separate literal era marker.
		$eras = [];
		if ( preg_match( '/^\s*(?:\{\{\s*Era\s*\|\s*([^|{}]+)\}\}|\[\[Category:([^\[\]|]+)\]\])\s*$/i', $templateText, $m ) ) {
			$eras[] = $m[2] ?? $m[1];
		}
		return self::parse( $statsBlock, $eras );
	}

	/** Keep the finer PageEra keys, even when a pack groups several under one expansion. */
	private const ERAS = [
		'Luclin' => [ 'luclin' ],
		'Velious' => [ 'velious', 'warrens', 'warrensfearhatererevamp' ],
		'Kunark' => [ 'kunark', 'chardok', 'chardokrevamp', 'holevp', 'epics', 'epicquests' ],
		'Unknown' => [ 'unknown' ], 'Classic' => [ 'classic' ],
	];

	public static function eraKeys( array $markers ): array {
		$known = array_merge( [ 'temple', 'fearhaterevamp' ], ...array_values( self::ERAS ) );
		$keys = [];
		foreach ( $markers as $value ) {
			$key = strtolower( preg_replace( '~[\s_/-]+~', '', $value ) );
			$key = preg_replace( '/era$/', '', $key );
			// ConfigRepository::OUT_ERA_CATEGORY_ALIASES includes these two
			// spellings which differ even after removing punctuation.
			$key = [ 'epic' => 'epics', 'warrensfearhaterevamp' => 'warrensfearhatererevamp' ][$key] ?? $key;
			if ( in_array( $key, $known, true ) ) { $keys[$key] = true; }
		}
		return array_keys( $keys );
	}

	private static function parse( string $block, array $eras, bool $unavailable = false ): ?array {
		if ( $block === '' || strlen( $block ) > 16384 || preg_match( '//u', $block ) !== 1 ) { return null; }
		$block = preg_replace( '/<!--[\s\S]*?(?:-->|$)/', '', $block );
		$block = preg_replace( '~</?(?:b|i|em|strong)>~i', '', $block );
		$block = preg_replace( '/\[\[([^\[\]|]+)\|([^\[\]]+)\]\]/', '$2', $block );
		$block = preg_replace( '/\[\[([^\[\]]+)\]\]/', '$1', $block );
		$block = str_replace( "''", '', $block );
		$stats = $fields = $lines = [];
		$hasEffect = false;
		foreach ( preg_split( '/<br\s*\/?\s*>|\R/i', $block ) as $raw ) {
			$line = trim( preg_replace( '/[\s\p{Z}]+/u', ' ', html_entity_decode( $raw, ENT_QUOTES | ENT_HTML5, 'UTF-8' ) ) );
			if ( $line === '' ) { continue; }
			if ( preg_match( '/^(?:[\w -]+ )?Effect\s*:\s*(.*)$/i', $line, $effect ) ) {
				if ( $effect[1] !== '' && !preg_match( '/^none\b/i', $effect[1] ) ) { $hasEffect = true; }
				continue;
			}
			if ( strlen( $line ) > 512 || strpbrk( $line, '<>{}' ) !== false ) { return null; }
			if ( preg_match( '/^(Slot|Class|Race|Skill)\s*:\s*(.*)$/i', $line, $field ) ) {
				$key = strtolower( $field[1] );
				if ( isset( $fields[$key] ) || $field[2] === '' ) { return null; }
				if ( $key === 'skill' ) {
					$parts = preg_split( '~\s+/?\s*(?=(?:(?:Atk|Attack) )?Delay\s*:)~i', $field[2], 2 );
					$fields['skill'] = $parts[0];
					$line = $parts[1] ?? '';
				} else {
					$fields[$key] = strtoupper( $field[2] );
					continue;
				}
			}
			if ( preg_match( '/^Required level\b/i', $line ) ) {
				if ( !preg_match( '/^Required level(?: of)?\s*:?\s*(\d{1,3})\.?$/i', $line, $m ) ||
					isset( $lines['level'] ) ) { return null; }
				$lines['level'] = 'Required Level: ' . $m[1];
				continue;
			}
			if ( !str_contains( $line, ':' ) ) {
				if ( preg_match( '/\b(?:AUGMENTATION|CONSUMABLE|FOOD|DRINK)\b/i', $line ) ) { return null; }
				if ( preg_match( '/\bLORE\b/i', $line ) ) { $lines['lore'] = 'LORE'; }
				if ( preg_match( '/\bARTIFACT\b/i', $line ) ) { $unavailable = true; }
				continue;
			}
			// Numeric atoms must start a line or follow another literal atom.
			// Never search for a stat inside effect descriptions, notes or bane text.
			$line = preg_replace( '/^Size:\s*(?:TINY|SMALL|MEDIUM|LARGE|GIANT)\s+/i', '', $line );
			$line = preg_replace( '/\s+@\s*lvl\s+\d+\b/i', '', $line );
			// Ignore malformed legacy attributes missing a colon, while keeping
			// the next unambiguous label on the same line.
			$line = preg_replace( '/\b(?:STR|STA|DEX|INT|WIS|AGI|CHA|HP|MANA|END)\s+[+-]\d+\s+/i', '', $line );
			$offset = 0;
			while ( preg_match( '/\G([a-z._ -]{1,32}):\s*([+-]?\d+(?:\.\d+)?)%?(?:\s+|$)/i', $line, $m, 0, $offset ) ) {
				$offset += strlen( $m[0] );
				$key = preg_replace( '/[ ._-]+/', '_', strtoupper( trim( $m[1] ) ) );
				$key = preg_replace( '/^SV_?(MAGIC|FIRE|COLD|POISON|DISEASE|VOID|CORRUPTION)$/', 'SV_$1', $key );
				$key = str_replace( '_REGENERATION', '_REGEN', $key );
				$key = self::ALIASES[$key] ?? $key;
				if ( !in_array( $key, self::STATS, true ) ) {
					if ( !in_array( $key, [ 'DMG_BON', 'DMG_BONUS', 'DAMAGE_BONUS', 'RANGE', 'WT', 'WEIGHT' ], true ) ) { break; }
					continue;
				}
				$value = $m[2] + 0;
				if ( !is_finite( $value ) || isset( $stats[$key] ) && $stats[$key] != $value ) { return null; }
				$stats[$key] = $value;
			}
		}
		if ( !$stats || !isset( $fields['slot'], $fields['class'] ) ||
			( ( $stats['DMG'] ?? 0 ) > 0 ) !== ( ( $stats['DELAY'] ?? 0 ) > 0 ) ) { return null; }
		$slotText = preg_replace( '/\s+TYPE:.*$/', '', $fields['slot'] );
		$slotText = strtr( $slotText, [ 'FINGERS' => 'FINGER', 'SECONDAY' => 'SECONDARY', 'POWER SOURCE' => 'POWER_SOURCE' ] );
		$slots = array_unique( preg_split( '/[\s,\/]+/', $slotText ) );
		$slots = array_map( static fn ( $s ) => [ 'SHOULDER' => 'SHOULDERS', 'POWER_SOURCE' => 'POWER SOURCE' ][$s] ?? $s, $slots );
		$slots = array_values( array_intersect( $slots, self::SLOTS ) );
		if ( !$slots ) { return null; }
		$class = $fields['class'];
		$except = str_starts_with( $class, 'ALL EXCEPT ' );
		$classes = array_values( array_unique( preg_split( '/[\s,\/]+/', $except ? substr( $class, 11 ) : $class ) ) );
		if ( !in_array( $class, [ 'ALL', 'NONE' ], true ) ) {
			if ( $except && array_diff( $classes, self::CLASSES ) ) { return null; }
			$classes = array_values( array_intersect( $classes, self::CLASSES ) );
			if ( !$classes ) { return null; }
		}
		if ( $except ) {
			$lines['class'] = 'Class: ' . $class;
			$classes = array_values( array_diff( self::CLASSES, $classes ) ) ?: [ 'NONE' ];
		}
		$race = $fields['race'] ?? '';
		if ( $race !== '' ) {
			if ( !preg_match( '/^[A-Z ,\/-]{1,150}$/D', $race ) || $race === 'ALL EXCEPT' ) { return null; }
			$lines['race'] = 'Race: ' . $race;
		}
		if ( isset( $fields['skill'] ) ) {
			$skill = $fields['skill'];
			if ( !preg_match( '~^[A-Za-z0-9 /&-]{1,64}$~D', $skill ) ) { return null; }
			$lines['skill'] = 'Skill: ' . $skill;
			// Itembox and Eye of Zomm both supply this baseline at +0.
			if ( preg_match( '/^(?:1H )?Piercing$/i', $skill ) && array_intersect( $classes, [ 'ALL', 'ROG' ] ) &&
				( $stats['DMG'] ?? 0 ) > 0 ) { $stats['BACKSTAB_DMG'] ??= $stats['DMG']; }
		}
		$record = [ 'slots' => $slots, 'classes' => $classes, 'stats' => $stats, 'displayLines' => array_values( $lines ) ];
		if ( $hasEffect ) { $record['hasEffect'] = true; }
		$record['eraKeys'] = self::eraKeys( $eras );
		foreach ( self::ERAS as $era => $keys ) {
			if ( array_intersect( $record['eraKeys'], $keys ) ) { $record['era'] = $era; break; }
		}
		if ( $unavailable ) { $record['unavailable'] = true; }
		return $record;
	}
}
