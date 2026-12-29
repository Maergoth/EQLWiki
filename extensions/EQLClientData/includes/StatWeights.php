<?php
declare( strict_types = 1 );

namespace EQLClientData;

use InvalidArgumentException;

/** Literal table only. No parser expansion, user-supplied formulas or partial defaults. */
final class StatWeights {
	public const TITLE = 'Stat_weights';
	private const COLUMNS = [
		'WAR', 'PAL', 'SHD', 'RNG', 'BRD', 'ROG', 'MNK', 'BER',
		'BST', 'CLR', 'DRU', 'SHM', 'NEC', 'WIZ', 'MAG', 'ENC'
	];
	private const STATS = [
		'HP' => 'Hit points', 'AC' => 'Armor class',
		'MP' => 'Mana', 'END' => 'Endurance',
		'STR' => 'Strength', 'STA' => 'Stamina',
		'AGI' => 'Agility', 'DEX' => 'Dexterity',
		'WIS' => 'Wisdom', 'INT' => 'Intelligence',
		'CHA' => 'Charisma', 'HASTE' => 'Haste',
		'RATIO' => 'Damage / delay', 'HP_REGEN' => 'HP regeneration',
		'MANA_REGEN' => 'Mana regeneration', 'ATK' => 'Attack',
		'ACCURACY' => 'Accuracy', 'AVOIDANCE' => 'Avoidance',
		'SV_MAGIC' => 'Magic resist', 'SV_FIRE' => 'Fire resist',
		'SV_COLD' => 'Cold resist', 'SV_DISEASE' => 'Disease resist',
		'SV_POISON' => 'Poison resist', 'SV_CORRUPTION' => 'Void resist',
		'BACKSTAB_DMG' => 'Backstab damage', 'END_REGEN' => 'Endurance regeneration',
	];
	private const OPEN = '{| class="wikitable" id="eql-stat-weights"';
	private const ROW = '! scope="row" | ';

	/** @return array<string,array<string,float>> All classes from a single revision. */
	public static function parse( string $source ): array {
		if ( strlen( $source ) > 65536 || !preg_match( '//u', $source ) ) {
			throw new InvalidArgumentException( 'Use valid UTF-8 wikitext up to 64 KiB.' );
		}
		// A pasted example or a commented-out table is not live configuration.
		$source = preg_replace( '~<!--.*?(?:-->|\z)|<(nowiki|pre|source|syntaxhighlight|includeonly)\b[^>]*>.*?(?:</\1\s*>|\z)~is', ' ', $source );
		if ( $source === null ) {
			throw new InvalidArgumentException( 'Check the markup surrounding the table.' );
		}
		$lines = array_map( 'trim', preg_split( '/\r\n?|\n/', $source ) );
		$start = array_search( self::OPEN, $lines, true );
		$end = array_search( '|}', $lines, true );
		if ( $start === false || $end === false || $end <= $start ||
			substr_count( $source, 'eql-stat-weights' ) !== 1 || preg_match( '/^\s*#redirect\b/im', $source )
		) {
			throw new InvalidArgumentException( 'Keep one complete stat weights table and its original identifier.' );
		}
		$rows = array_slice( $lines, $start + 1, $end - $start - 1 );
		$headers = array_map( 'trim', explode( '!!', array_shift( $rows ) ?? '' ) );
		if ( $headers !== [ '! Stat', 'Multiplier', ...self::COLUMNS ] ) {
			throw new InvalidArgumentException( 'Keep Stat, Multiplier and all 16 class headings in their original order.' );
		}
		$weights = array_fill_keys( self::COLUMNS, [] );
		$seen = [];
		for ( $i = 0; $i < count( $rows ); $i += 3 ) {
			$header = $rows[$i + 1] ?? '';
			$line = $rows[$i + 2] ?? '';
			$num = 1 + intdiv( $i, 3 );
			if ( $rows[$i] !== '|-' || !str_starts_with( $header, self::ROW ) || !str_starts_with( $line, '|' ) ) {
				throw new InvalidArgumentException( "Restore the row separator, label and values on row $num." );
			}
			$key = array_search( trim( substr( $header, strlen( self::ROW ) ) ), self::STATS, true );
			if ( !$key || isset( $seen[$key] ) ) {
				throw new InvalidArgumentException( "Row $num needs a unique, original stat label." );
			}
			$seen[$key] = true;
			$label = self::STATS[$key];
			$cells = array_map( 'trim', explode( '||', substr( $line, 1 ) ) );
			if ( count( $cells ) !== count( self::COLUMNS ) + 1 ) {
				throw new InvalidArgumentException( "$label needs one multiplier and 16 class values." );
			}
			$multiplier = self::number( $cells[0], "$label multiplier" );
			foreach ( self::COLUMNS as $index => $class ) {
				$value = self::number( $cells[$index + 1], "$class $label" );
				// Two literal six-place decimals have at most twelve decimal places.
				$weight = round( $multiplier * $value, 12 );
				if ( $weight > 10000 ) {
					throw new InvalidArgumentException( "$class $label exceeds 10,000 points after multiplication." );
				}
				$weights[$class][$key] = $weight;
			}
		}
		$missing = array_diff_key( self::STATS, $seen );
		if ( $missing ) {
			throw new InvalidArgumentException( 'Restore the missing row for ' . reset( $missing ) . '.' );
		}
		foreach ( self::COLUMNS as $class ) {
			if ( max( $weights[$class] ) <= 0 ) {
				throw new InvalidArgumentException( "Give $class at least one positive weight." );
			}
			$weights[$class]['ATTACK_SPEED'] = $weights[$class]['HASTE'];
		}
		return $weights;
	}

	private static function number( string $cell, string $label ): float {
		if ( !preg_match( '/^(?:\d{1,9}(?:\.\d{1,6})?|\.\d{1,6})$/D', $cell ) ) {
			throw new InvalidArgumentException( "$label needs a nonnegative number with up to six decimal places." );
		}
		return (float)$cell;
	}
}
