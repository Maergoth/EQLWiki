<?php

declare( strict_types = 1 );

/** A bounded projection of the public, atomically replaced BuildEyeOfZommPack output. */
final class AmplificationCatalog {
	private const CLASSES = [
		'WAR', 'CLR', 'PAL', 'RNG', 'SHD', 'DRU', 'MNK', 'BRD',
		'ROG', 'SHM', 'NEC', 'WIZ', 'MAG', 'ENC', 'BST', 'BER',
	];
	private const ERAS = [ 'Classic', 'Kunark', 'Velious' ];
	private const WEAPON_SLOTS = [ 'PRIMARY', 'SECONDARY', 'RANGE' ];
	private const OTHER_SLOTS = [
		'AMMO', 'EAR', 'HEAD', 'FACE', 'NECK', 'SHOULDERS', 'ARMS', 'BACK', 'WRIST',
		'HANDS', 'FINGER', 'CHEST', 'LEGS', 'WAIST', 'FEET', 'CHARM', 'POWER SOURCE',
	];
	private const FIELDS = [
		'DMG', 'DELAY', 'HP', 'STR', 'STA', 'AGI', 'DEX', 'WIS', 'INT', 'CHA',
		'SV_MAGIC', 'SV_FIRE', 'SV_COLD', 'SV_POISON', 'SV_DISEASE',
	];
	private const RECORD_LIMIT = 1048576;

	/** The full pack is too large to decode inside a wiki request. Only keep
	 * the header and one item at a time. Reject changes to the writer's layout
	 * instead of returning partial rankings or inspecting unrelated records.
	 * @param resource $file
	 */
	public static function read( $file ): array {
		try {
			if ( trim( (string)fgets( $file, 32 ) ) !== '{' ||
				rtrim( (string)fgets( $file, 64 ) ) !== '    "meta": {' ) {
				return [];
			}
			$header = stream_get_line( $file, 65536, "\n    }," );
			$meta = json_decode( '{' . $header . '}', true, 16, JSON_THROW_ON_ERROR );
			$era = array_search( $meta['currentEra'] ?? null, self::ERAS, true );
			$count = $meta['counts']['items'] ?? null;
			if ( ( $meta['schemaVersion'] ?? null ) !== 3 || ( $meta['sample'] ?? null ) !== false ||
				( $meta['wikiEntitiesComplete'] ?? null ) !== true || $era === false ||
				!is_int( $count ) || $count < 1 || $count > 100000 ) {
				return [];
			}
			// Search for the exact top-level section, not a nested loot item.
			$marker = "\n    \"items\": [\n";
			$tail = '';
			do {
				$chunk = fread( $file, 131072 );
				if ( $chunk === false || $chunk === '' ) { return []; }
				$block = $tail . $chunk;
				$position = strpos( $block, $marker );
				$tail = substr( $block, 1 - strlen( $marker ) );
			} while ( $position === false );
			if ( fseek( $file, $position + strlen( $marker ) - strlen( $block ), SEEK_CUR ) !== 0 ) {
				return [];
			}

			$items = [];
			for ( $i = 0; $i < $count; $i++ ) {
				if ( rtrim( (string)fgets( $file, 32 ) ) !== '        {' ) { return []; }
				$json = stream_get_line( $file, self::RECORD_LIMIT, "\n        }" );
				if ( !$json || strlen( $json ) >= self::RECORD_LIMIT ||
					trim( (string)fgets( $file, 16 ) ) !== ( $i + 1 === $count ? '' : ',' ) ) {
					return [];
				}
				$record = json_decode( '{' . $json . '}', true, 48, JSON_THROW_ON_ERROR );
				$item = self::weapon( $record, $era );
				if ( $item ) { $items[] = $item; }
				if ( count( $items ) > 6000 ) { return []; }
			}
			return rtrim( (string)fgets( $file, 32 ) ) === '    ],' ? $items : [];
		} catch ( JsonException $e ) {
			return [];
		}
	}

	private static function weapon( array $record, int $era ): ?array {
		$rank = array_search( $record['era'] ?? null, self::ERAS, true );
		$title = $record['wikiTitle'] ?? '';
		$stats = $record['stats'] ?? [];
		if ( $rank === false || $rank > $era || !is_string( $title ) || trim( $title ) === '' ||
			strlen( $title ) > 255 || !is_array( $stats ) || !is_array( $record['classes'] ?? null ) ||
			!is_array( $record['slots'] ?? null ) || !is_array( $record['displayLines'] ?? null ) ||
			!is_int( $stats['DMG'] ?? null ) || $stats['DMG'] < 1 ||
			!is_int( $stats['DELAY'] ?? null ) || $stats['DELAY'] < 1 ) {
			return null;
		}
		$listedSlots = array_filter( $record['slots'], 'is_string' );
		$slots = array_intersect( self::WEAPON_SLOTS, $listedSlots );
		$listed = array_filter( $record['classes'], 'is_string' );
		if ( !$slots || in_array( 'NONE', $listed, true ) ) { return null; }
		// Other slots can survive an eligible swap but cannot qualify one.
		$slots = array_merge( $slots, array_intersect( self::OTHER_SLOTS, $listedSlots ) );
		$all = in_array( 'ALL', $listed, true );
		$classes = $all ? self::CLASSES : array_intersect( self::CLASSES, $listed );
		$event = is_string( $record['notes'] ?? null ) && preg_match( '/\bGM event\b/i', $record['notes'] );
		foreach ( $record['displayLines'] as $line ) {
			if ( !is_string( $line ) ) { continue; }
			if ( preg_match( '/\bARTIFACT\b/i', $line ) ) { $event = true; }
			if ( $all && preg_match( '/^\s*Class:\s*ALL\s+EXCEPT\b(.*)$/i', $line, $m ) ) {
				preg_match_all( '/\b[A-Z]{3}\b/', strtoupper( $m[1] ), $codes );
				if ( !array_intersect( self::CLASSES, $codes[0] ) ) { return null; }
				$classes = array_diff( $classes, $codes[0] );
			}
		}
		if ( !$classes ) { return null; }
		$result = [
			'title' => $title, 'classes' => array_values( $classes ), 'slots' => $slots,
			'stats' => array_filter( array_intersect_key( $stats, array_flip( self::FIELDS ) ), 'is_int' ),
		];
		if ( $event ) { $result['event'] = true; }
		if ( is_int( $record['iconId'] ?? null ) && $record['iconId'] > 0 ) {
			$result['iconId'] = $record['iconId'];
		}
		return $result;
	}
}
