<?php

declare( strict_types = 1 );

namespace EQLClientData;

use InvalidArgumentException;
use MediaWiki\Api\ApiBase;
use MediaWiki\Api\ApiMain;
use RuntimeException;
use Wikimedia\ParamValidator\ParamValidator;
use Wikimedia\ParamValidator\TypeDef\IntegerDef;
use Wikimedia\ParamValidator\TypeDef\StringDef;

/** Public aggregate claims only. No endpoint returns private observation records. */
final class ApiDrops extends ApiBase {
	public function __construct(
		ApiMain $main, string $action,
		private readonly DropDatabaseRepository $repository,
		private readonly NpcLootSets $lootSets
	) {
		parent::__construct( $main, $action );
	}

	public function execute(): void {
		$params = $this->extractRequestParams();
		try {
			if ( isset( $params['detail'] ) ) {
				if ( !isset( $params['snapshot'] ) || array_filter( array_intersect_key( $params, array_flip( [ 'q', 'zone', 'npc', 'item', 'instance', 'pool' ] ) ), static fn ( $value ): bool => $value !== null ) ) {
					throw new InvalidArgumentException( 'badvalue' );
				}
				$result = [ 'detail' => $this->repository->getDetail( $params['detail'], $params['snapshot'], (int)( $params['offset'] ?? 0 ), (int)( $params['limit'] ?? 25 ) ) ];
			} else {
				if ( isset( $params['snapshot'] ) ) { throw new InvalidArgumentException( 'badvalue' ); }
				$filters = array_filter( $params, static fn ( $value ): bool => $value !== null );
				if ( ( $filters['pool'] ?? null ) === 'npc' ) {
					unset( $filters['pool'] );
					$result = $this->repository->getNpcPool( $filters );
					$result['rows'] = $this->lootSets->annotate( $result['rows'] );
				} else {
					$result = $this->repository->getSummary( $filters );
				}
			}
		} catch ( InvalidArgumentException $error ) {
			$this->dieWithError( 'apierror-eqldrops-invalid', 'badvalue' );
		} catch ( RuntimeException $error ) {
			$code = in_array( $error->getMessage(), [ 'eqldrops-detail-stale', 'eqldrops-detail-unavailable' ], true ) ? $error->getMessage() : 'eqldrops-unavailable';
			$this->dieWithError( 'apierror-' . $code, $code );
		}
		$this->getMain()->setCacheMode( 'public' );
		$this->getMain()->setCacheMaxAge( 60 );
		$this->getResult()->addValue( null, $this->getModuleName(), [
			'schemaVersion' => 2,
			'metric' => 'loot-report-share',
			'denominator' => isset( $result['pool'] )
				? 'Every eligible explicit-corpse loot report for the exact NPC in the declared historyMode, across all zones, instances, servers and tiers. Capability-message pseudo-zones are excluded.'
				: 'Every eligible explicit-corpse loot report for the same zone, difficulty, NPC and instance in the declared historyMode; combines every server and tier. Capability-message pseudo-zones are excluded.',
			'coverage' => 'Unknown; reports are not distinct kills and reportShare is not a drop chance.',
			'minimumReports' => DropObservationSummary::MIN_REPORTS,
			'cacheSeconds' => DropDatabaseRepository::CACHE_SECONDS
		] + $result );
	}

	public function getAllowedParams(): array {
		$params = [];
		foreach ( [ 'zone', 'npc', 'item', 'q', 'detail', 'snapshot' ] as $field ) {
			$params[$field] = [ ParamValidator::PARAM_TYPE => 'string', StringDef::PARAM_MAX_CHARS =>
				$field === 'detail' ? 69 : ( $field === 'snapshot' ? 64 : DropDatabaseRepository::FILTER_MAX_CHARS ) ];
		}
		$params['instance'] = [ ParamValidator::PARAM_TYPE => [ 'normal', 'raid', 'unknown' ] ];
		$params['pool'] = [ ParamValidator::PARAM_TYPE => [ 'npc' ] ];
		$params['offset'] = [ ParamValidator::PARAM_TYPE => 'integer', ParamValidator::PARAM_DEFAULT => 0,
			IntegerDef::PARAM_MIN => 0, IntegerDef::PARAM_MAX => PHP_INT_MAX ];
		$params['limit'] = [ ParamValidator::PARAM_TYPE => 'integer', ParamValidator::PARAM_DEFAULT => 50,
			IntegerDef::PARAM_MIN => 1, IntegerDef::PARAM_MAX => 500 ];
		return $params;
	}

	public function isWriteMode(): bool { return false; }
	public function mustBePosted(): bool { return false; }
	public function isInternal(): bool { return false; }
	public function getHelpUrls(): array { return [ 'https://eqlwiki.com/API_Documentation' ]; }
}
