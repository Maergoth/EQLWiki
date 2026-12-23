<?php

declare( strict_types = 1 );

use MediaWiki\Api\ApiBase;
use MediaWiki\MediaWikiServices;

/** Public catalog fields only. An unavailable or incomplete index leaves manual lookup enabled. */
final class ApiAmplificationDonors extends ApiBase {
	public function execute(): void {
		$dir = $this->getConfig()->get( 'CacheDirectory' );
		$file = is_string( $dir ) && $dir !== '' ? @fopen( $dir . '/eye-of-zomm-pack.json', 'rb' ) : false;
		$items = [];
		if ( $file ) {
			try {
				$info = fstat( $file );
				if ( $info && $info['size'] > 0 && $info['size'] <= 536870912 ) {
					$services = MediaWikiServices::getInstance();
					$cache = $services->getMainWANObjectCache();
					$key = $cache->makeKey( 'eql-weapon-donors', 'v1', $info['ino'], $info['size'], $info['mtime'] );
					$items = $cache->getWithSetCallback( $key, 86400, static function () use ( $file, $services ): array {
						$rows = AmplificationCatalog::read( $file );
						$repo = $services->getRepoGroup()->getLocalRepo();
						$root = $repo->getZoneUrl( 'public' );
						foreach ( $rows as &$row ) {
							if ( $root && isset( $row['iconId'] ) ) {
								$name = 'Item_' . $row['iconId'] . '.png';
								$row['iconUrl'] = $root . '/' . $repo->getHashPath( $name ) . $name;
							}
						}
						return $rows;
					} );
				}
			} finally {
				fclose( $file );
			}
		}
		$this->getMain()->setCacheMode( 'public' );
		$this->getMain()->setCacheMaxAge( $items ? 300 : 30 );
		$this->getResult()->addValue( null, $this->getModuleName(), [ 'items' => $items ] );
	}
}
