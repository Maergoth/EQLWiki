<?php
declare( strict_types = 1 );

namespace EQLClientData;

use MediaWiki\Title\TitleFactory;
use Wikimedia\Rdbms\IConnectionProvider;

/** Resolve a page of public item labels without trusting an optional client title as proof of existence. */
final class DropItemPages {
	public function __construct(
		private readonly IConnectionProvider $dbProvider,
		private readonly TitleFactory $titles,
		private readonly \WANObjectCache $cache
	) {
	}

	public function annotate( array $rows ): array {
		$keys = [];
		foreach ( $rows as $index => $row ) {
			$label = $row['itemTitle'] ?? $row['item'];
			$title = $this->titles->newFromText( $label );
			// A colon can be part of an item. Let the wiki distinguish it from a namespace/interwiki.
			if ( !$title || $title->getNamespace() !== NS_MAIN || $title->isExternal() ||
				$title->hasFragment() || $title->getText() !== $label || str_contains( $label, '://' ) ) {
				$rows[$index]['itemPageExists'] = null;
				continue;
			}
			$keys[$index] = $title->getDBkey();
		}
		if ( !$keys ) { return $rows; }

		$db = $this->dbProvider->getReplicaDatabase();
		$requested = array_unique( $keys );
		$pages = $db->select( 'page', [ 'page_title' ],
			[ 'page_namespace' => NS_MAIN, 'page_title' => array_values( $requested ) ], __METHOD__ );
		$exact = [];
		foreach ( $pages as $page ) { $exact[$page->page_title] = true; }
		$missing = [];
		foreach ( $requested as $key ) {
			if ( !isset( $exact[$key] ) ) { $missing[$key] = mb_strtolower( $key, 'UTF-8' ); }
		}
		$variants = $missing ? $this->variants( array_unique( array_values( $missing ) ) ) : [];
		foreach ( $keys as $index => $key ) {
			$target = isset( $exact[$key] ) ? $key : $variants[$missing[$key]];
			$rows[$index]['itemPageExists'] = $target !== '';
			if ( $target !== '' ) { $rows[$index]['itemTitle'] = str_replace( '_', ' ', $target ); }
		}
		return $rows;
	}

	/** Only misses need a folded search. Share positive and negative results across NPCs. */
	private function variants( array $names ): array {
		$keys = $this->cache->makeMultiKeys( $names,
			fn ( $name ) => $this->cache->makeKey( 'eqldrops', 'item-page-v1', hash( 'sha256', $name ) ) );
		$values = $this->cache->getMultiWithUnionSetCallback( $keys, 300, function ( array $missing ) {
			$db = $this->dbProvider->getReplicaDatabase();
			$found = array_fill_keys( $missing, '' );
			$list = implode( ',', array_map( [ $db, 'addQuotes' ], $missing ) );
			$pages = $db->select( 'page', [ 'page_title' ], [
				'page_namespace' => NS_MAIN,
				"LOWER(CONVERT(page_title USING utf8mb4)) COLLATE utf8mb4_bin IN ($list)"
			], __METHOD__, [ 'ORDER BY' => 'page_is_redirect, page_title' ] );
			foreach ( $pages as $page ) {
				$key = mb_strtolower( $page->page_title, 'UTF-8' );
				if ( ( $found[$key] ?? null ) === '' ) { $found[$key] = $page->page_title; }
			}
			return $found;
		} );
		$result = [];
		foreach ( $keys as $key => $name ) { $result[$name] = $values[$key]; }
		return $result;
	}
}
