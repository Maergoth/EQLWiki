<?php
declare( strict_types = 1 );

namespace EQLClientData;

use InvalidArgumentException;
use MediaWiki\Content\WikitextContent;
use MediaWiki\Hook\EditFilterMergedContentHook;
use MediaWiki\Hook\EditPageGetPreviewContentHook;
use MediaWiki\Hook\MovePageCheckPermissionsHook;
use MediaWiki\Html\Html;
use MediaWiki\MediaWikiServices;
use MediaWiki\Permissions\Hook\GetUserPermissionsErrorsHook;
use MediaWiki\Revision\SlotRecord;
use MediaWiki\Storage\Hook\MultiContentSaveHook;

/** Add restrictions only. Ordinary MediaWiki checks, blocks and protections still apply. */
final class StatWeightsHooks implements GetUserPermissionsErrorsHook, MovePageCheckPermissionsHook,
	EditPageGetPreviewContentHook, EditFilterMergedContentHook, MultiContentSaveHook {

	private static function target( $page ): bool {
		return $page && $page->getNamespace() === NS_MAIN && $page->getDBkey() === StatWeights::TITLE;
	}

	public function onGetUserPermissionsErrors( $title, $user, $action, &$result ) {
		if ( !self::target( $title ) ) { return; }
		if ( $action === 'move' || $action === 'move-target' ) {
			$result = [ 'eqlstatweights-fixed-title' ];
			return false;
		}
		if ( in_array( $action, [ 'create', 'edit' ], true ) && !$user->isNamed() ) {
			$result = [ 'eqlstatweights-sign-in' ];
			return false;
		}
	}

	// A move could silently replace the table without the normal edit validation.
	public function onMovePageCheckPermissions( $oldTitle, $newTitle, $user, $reason, $status ) {
		if ( self::target( $oldTitle ) || self::target( $newTitle ) ) {
			$status->fatal( 'eqlstatweights-fixed-title' );
			return false;
		}
	}

	private static function problem( $content ): ?string {
		if ( !$content instanceof WikitextContent || $content->isRedirect() ) {
			return 'Keep the weights on this page as wikitext.';
		}
		try {
			StatWeights::parse( $content->getText() );
			return null;
		} catch ( InvalidArgumentException $error ) {
			return $error->getMessage();
		}
	}

	public function onEditPageGetPreviewContent( $editPage, &$content ) {
		if ( !self::target( $editPage->getTitle() ) ) { return; }
		// Section previews may contain only the surrounding prose. Validate the
		// entire merged article on save even when preview did not include it.
		if ( $editPage->section !== '' && $content instanceof WikitextContent &&
			!str_contains( $content->getText(), 'eql-stat-weights' ) ) {
			return;
		}
		$error = self::problem( $content );
		$context = $editPage->getContext();
		$context->getOutput()->addHTML( $error
			? Html::errorBox( $context->msg( 'eqlstatweights-invalid', $error )->escaped() )
			: Html::successBox( $context->msg( 'eqlstatweights-preview' )->escaped() ) );
	}

	private static function checkSave( $user, $content, $status ): bool {
		if ( !$user->isNamed() ) {
			$status->fatal( 'eqlstatweights-sign-in' );
			return false;
		}
		$error = self::problem( $content );
		if ( $error ) {
			$status->fatal( 'eqlstatweights-invalid', $error );
			return false;
		}
		return true;
	}

	public function onEditFilterMergedContent( $context, $content, $status, $summary, $user, $minoredit ) {
		if ( self::target( $context->getTitle() ) ) {
			return self::checkSave( $user, $content, $status );
		}
	}

	// Also validate the final content after pre-save transformations and on
	// paths that skip the standard editor, including rollback and undo.
	public function onMultiContentSave( $renderedRevision, $user, $summary, $flags, $status ) {
		$revision = $renderedRevision->getRevision();
		if ( !self::target( $revision->getPage() ) ) { return; }
		$actor = MediaWikiServices::getInstance()->getUserFactory()->newFromUserIdentity( $user );
		return self::checkSave( $actor, $revision->getContent( SlotRecord::MAIN ), $status );
	}
}
