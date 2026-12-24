<?php

declare( strict_types = 1 );

use EQLClientData\ConfigRepository;
use EQLClientData\DropDatabaseRepository;
use EQLClientData\DropIdentity;
use EQLClientData\DropItemPages;
use EQLClientData\NpcLootSets;
use EQLClientData\ObservationRepository;
use EQLClientData\PlayerListRepository;
use MediaWiki\MediaWikiServices;

return [
	'EQLClientData.DropDatabaseRepository' => static function ( MediaWikiServices $services ): DropDatabaseRepository {
		$db = $services->getConnectionProvider();
		$cache = $services->getMainWANObjectCache();
		return new DropDatabaseRepository( $db, $cache, DropIdentity::cached( $services ),
			new DropItemPages( $db, $services->getTitleFactory(), $cache ) );
	},
	'EQLClientData.NpcLootSets' => static function ( MediaWikiServices $services ): NpcLootSets {
		return new NpcLootSets(
			$services->getConnectionProvider(), $services->getTitleFactory(), $services->getRevisionLookup(),
			$services->getPermissionManager(), $services->getUserFactory()
		);
	},
	'EQLClientData.PlayerListRepository' => static function ( MediaWikiServices $services ): PlayerListRepository {
		return new PlayerListRepository(
			$services->getConnectionProvider(), $services->getPageStore(), $services->getRevisionLookup(),
			$services->getTitleFactory(), $services->getPermissionManager(), $services->getUserFactory(),
			$services->getParserOutputAccess(), $services->getMainWANObjectCache(), $services->getMainConfig()
		);
	},
	'EQLClientData.ObservationRepository' => static function ( MediaWikiServices $services ): ObservationRepository {
		return new ObservationRepository( $services->getConnectionProvider(), $services->getActorStore(), $services->getMainConfig(), DropIdentity::cached( $services ) );
	},
	'EQLClientData.ConfigRepository' => static function (
		MediaWikiServices $services
	): ConfigRepository {
		return new ConfigRepository(
			$services->getRevisionLookup(),
			$services->getTitleFactory(),
			$services->getMainWANObjectCache(),
			$services->getConnectionProvider(),
			$services->getMainConfig()
		);
	}
];
