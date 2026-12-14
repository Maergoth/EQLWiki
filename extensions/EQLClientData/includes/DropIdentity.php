<?php
declare( strict_types = 1 );

namespace EQLClientData;

use MediaWiki\MediaWikiServices;

/** Canonical projection keys. Never edit the signed/submitted event or its receipt. */
final class DropIdentity {
	public const SEBILIS = [ 'Old Sebilis', 'Old Sebilis - Solo', 'Old Sebilis - Group' ];

	public static function zone( string $name ): ?string {
		if ( !preg_match( '/^(?:(?:the )?ruins of sebilis|(?:old )?sebilis)(?: *- *(solo|group))?$/iD',
			str_replace( '_', ' ', trim( $name ) ), $match ) ) {
			return null;
		}
		return 'Old Sebilis' . ( isset( $match[1] ) ? ' - ' . ucfirst( strtolower( $match[1] ) ) : '' );
	}

	/** Store the mode in the existing distinct scope key, expose it separately from the page title. */
	public static function display( array $row ): array {
		if ( in_array( $row['zone'], self::SEBILIS, true ) ) {
			if ( $row['zone'] !== 'Old Sebilis' ) {
				$row['difficulty'] = substr( $row['zone'], strlen( 'Old Sebilis - ' ) );
			}
			$row['zone'] = $row['zoneTitle'] = 'Old Sebilis';
		}
		return $row;
	}

	public static function normalize( array $event, array $aliases ): array {
		$rawZone = self::zone( $event['zone'] );
		$claimed = self::zone( $event['zoneTitle'] ?? '' );
		if ( $rawZone || $claimed ) {
			$zone = $rawZone && $rawZone !== 'Old Sebilis' ? $rawZone : ( $claimed ?? $rawZone );
			$event['zone'] = $event['zoneTitle'] = $zone;
		}
		$raw = DropObservationSummary::baseItem( str_replace( '_', ' ', $event['item'] ) );
		$hint = DropObservationSummary::baseItem( str_replace( '_', ' ', $event['itemTitle'] ?? '' ) );
		// Both directions have been used by catalogs. Only the observed spelling is evidence.
		if ( preg_match( '/^Mann?a Robe$/iD', $raw ) ) {
			$event['itemTitle'] = strcasecmp( $raw, 'Mana Robe' ) === 0 ? 'Mana Robe' : 'Manna Robe';
		} elseif ( isset( $aliases[$raw] ) || isset( $aliases[$hint] ) ) {
			$event['itemTitle'] = $aliases[$raw] ?? $aliases[$hint];
		}
		return $event;
	}

	public static function cached( MediaWikiServices $services ): array {
		$cache = $services->getMainWANObjectCache();
		return $cache->getWithSetCallback( $cache->makeKey( 'eqldrops', 'item-redirects-v1' ), 300,
			static fn () => self::redirects( $services->getConnectionProvider()->getReplicaDatabase() ) );
	}

	/** One local main-space hop to an actual item page, excluding sections and version variants. */
	public static function redirects( $db ): array {
		$rows = $db->select( [ 's' => 'page', 'r' => 'redirect', 't' => 'page', 'c' => 'categorylinks', 'l' => 'linktarget' ],
			[ 'src' => 's.page_title', 'dst' => 't.page_title' ],
			[ 's.page_namespace' => 0, 's.page_is_redirect' => 1, 'r.rd_namespace' => 0,
				't.page_is_redirect' => 0, 'l.lt_namespace' => 14, 'l.lt_title' => 'Items',
				"COALESCE(r.rd_interwiki,'')=''", "COALESCE(r.rd_fragment,'')=''" ],
			__METHOD__, [], [
				'r' => [ 'INNER JOIN', 'r.rd_from=s.page_id' ],
				't' => [ 'INNER JOIN', 't.page_namespace=0 AND t.page_title=r.rd_title' ],
				'c' => [ 'INNER JOIN', 'c.cl_from=t.page_id' ],
				'l' => [ 'INNER JOIN', 'l.lt_id=c.cl_target_id' ]
			] );
		$aliases = [];
		foreach ( $rows as $row ) {
			$source = str_replace( '_', ' ', $row->src );
			$target = str_replace( '_', ' ', $row->dst );
			if ( preg_match( '/^Mann?a Robe$/iD', $source ) || preg_match( '/^Mann?a Robe$/iD', $target ) ||
				preg_match( '/[()]/', $source . $target ) || mb_strlen( $target ) > 230 ||
				DropObservationSummary::baseItem( $source ) !== $source ||
				DropObservationSummary::baseItem( $target ) !== $target ) {
				continue;
			}
			$aliases[$source] = $target;
		}
		ksort( $aliases, SORT_STRING );
		return $aliases;
	}
}
