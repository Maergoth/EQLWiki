<?php
/** Private, read-only revision lookup for the staging Sky rewards sync. */
declare( strict_types = 1 );

use MediaWiki\Maintenance\Maintenance;
use MediaWiki\Title\Title;
use Wikimedia\Rdbms\IDBAccessObject;

class EQLStagingSkyRevision extends Maintenance {
	public function execute() {
		global $IP;
		$services = $this->getServiceContainer();
		$config = $services->getMainConfig();
		if ( realpath( $IP ) !== '/home/eqlwikdq/test.eqlwiki.com' ||
			$config->get( 'DBname' ) !== 'eqlwikdq_stagewiki' ||
			$config->get( 'Server' ) !== 'https://test.eqlwiki.com' ) {
			$this->fatalError( 'Staging target verification failed.' );
		}
		$revision = $services->getRevisionLookup()->getRevisionByTitle(
			Title::makeTitle( NS_MEDIAWIKI, 'Common.js' ), 0, IDBAccessObject::READ_LATEST
		);
		if ( !$revision || $revision->getId() <= 0 ) {
			$this->fatalError( 'Missing staging Common.js revision.' );
		}
		$this->output( $revision->getId() . "\n" );
	}
}
return EQLStagingSkyRevision::class;
