<?php
declare( strict_types = 1 );

namespace EQLClientData;

use MediaWiki\Config\Config;
use MediaWiki\Context\RequestContext;
use MediaWiki\Hook\SetupAfterCacheHook;

/** Enforce the separate page policy before sessions, redirects, parsing and exports. */
final class CrawlerAccessHook implements SetupAfterCacheHook {
    public function __construct( private readonly Config $config ) {
    }

    public function onSetupAfterCache(): void {
        // Both short URLs and direct action=raw, render and Special:Export use index.php.
        // API requests keep their existing structured errors. Leave other entry points alone.
        if ( MW_ENTRY_POINT !== 'index' ) {
            return;
        }
        $names = $this->config->get( 'EQLClientDataBlockedCrawlers' );
        if ( !$names ) {
            return;
        }
        $request = RequestContext::getMain()->getRequest();
        $policy = new AppAccessPolicy( $names );
        if ( !$policy->blocksHeaders(
            (string)$request->getHeader( 'User-Agent' ),
            (string)$request->getHeader( 'Api-User-Agent' ),
            (string)$request->getHeader( AppDevice::HEADER )
        ) ) {
            return;
        }

        // Setup.php ignores the hook's return value. End only this request, without
        // rendering an article, starting a session or caching a denial for other clients.
        $response = $request->response();
        $response->statusHeader( 403 );
        $response->header( 'Cache-Control: private, no-store' );
        $response->header( 'Content-Type: text/plain; charset=utf-8' );
        if ( $request->getMethod() !== 'HEAD' ) {
            echo "Automated access is disabled for this application. Stop automated requests.\n";
        }
        exit;
    }
}
