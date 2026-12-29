<?php
declare( strict_types = 1 );

namespace EQLClientData;

use InvalidArgumentException;
use MediaWiki\Api\ApiBase;
use MediaWiki\Content\WikitextContent;
use MediaWiki\MediaWikiServices;
use MediaWiki\Permissions\PermissionManager;
use MediaWiki\Revision\RevisionRecord;
use MediaWiki\Revision\SlotRecord;
use Wikimedia\Rdbms\IDBAccessObject;

/** One public article, with no chosen character, request-supplied title, or fallback settings. */
final class ApiStatWeights extends ApiBase {
	public function execute(): void {
		$this->getMain()->setCacheMode( 'private' );
		$this->getMain()->setCacheMaxAge( 0 );
		$result = $this->readWeights();
		if ( !$result ) {
			$this->dieWithError( 'apierror-eqlstatweights-unavailable', 'eqlstatweights-unavailable' );
		}
		$this->getResult()->addValue( null, $this->getModuleName(), $result );
	}

	private function readWeights(): ?array {
		$services = MediaWikiServices::getInstance();
		$title = $services->getTitleFactory()->newFromText( StatWeights::TITLE, NS_MAIN );
		$anonymous = $services->getUserFactory()->newAnonymous();
		if ( !$title || !$services->getPermissionManager()->userCan( 'read', $anonymous, $title, PermissionManager::RIGOR_SECURE ) ) {
			return null;
		}
		$lookup = $services->getRevisionLookup();
		$revision = $lookup->getRevisionByTitle( $title, 0, IDBAccessObject::READ_LATEST );
		if ( !$revision || !$revision->getId() ||
			!$revision->audienceCan( RevisionRecord::DELETED_TEXT, RevisionRecord::FOR_PUBLIC ) ) {
			return null;
		}
		$content = $revision->getContent( SlotRecord::MAIN, RevisionRecord::FOR_PUBLIC );
		if ( !$content instanceof WikitextContent || $content->isRedirect() ) {
			return null;
		}
		try {
			$weights = StatWeights::parse( $content->getText() );
		} catch ( InvalidArgumentException $error ) {
			return null;
		}
		// A deletion, replacement or suppression during extraction invalidates the complete result.
		$current = $lookup->getRevisionByTitle( $title, 0, IDBAccessObject::READ_LATEST );
		if ( !$current || $current->getId() !== $revision->getId() ||
			!$current->audienceCan( RevisionRecord::DELETED_TEXT, RevisionRecord::FOR_PUBLIC ) ) {
			return null;
		}
		return [ 'schemaVersion' => 1, 'revisionId' => (int)$revision->getId(), 'weights' => $weights ];
	}

	public function mustBePosted(): bool { return false; }
	public function isWriteMode(): bool { return false; }
	public function isInternal(): bool { return false; }

	protected function getExamplesMessages(): array {
		return [ 'action=eqlstatweights' => 'apihelp-eqlstatweights-example' ];
	}
}
