<?php
declare( strict_types = 1 );

require_once __DIR__ . '/EquipmentBase.php';

/** Public item facts only. Character choices and scores stay in the browser. */
final class EquipmentComparison {
	private array $items = [];

	public function addBase( string $title, array $base, array $categoryKeys ): int {
		// Categories can change through templates without editing the item.
		// Merge them after the source cache read and never cache the merged result.
		if ( $base && $categoryKeys ) {
			$base['eraKeys'] = array_values( array_unique( array_merge( $base['eraKeys'], $categoryKeys ) ) );
		}
		$id = count( $this->items );
		$this->items[] = [ $title, $base ];
		return $id;
	}

	public function eraKeys( int $id, array $fallback ): array {
		return $this->items[$id][1]['eraKeys'] ?? $fallback;
	}

	/** Outside the wikitext parser. No transclusions or user-supplied markup. */
	public function render(): string {
		if ( !$this->items ) {
			return '';
		}
		$json = json_encode( $this->items, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE );
		return '<div hidden class="eql-equipment-bases">' .
			htmlspecialchars( $json, ENT_NOQUOTES | ENT_SUBSTITUTE, 'UTF-8' ) . '</div>';
	}
}
