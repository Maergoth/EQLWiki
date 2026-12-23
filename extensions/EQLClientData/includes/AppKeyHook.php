<?php
declare( strict_types = 1 );

namespace EQLClientData;

use MediaWiki\Api\Hook\ApiCheckCanExecuteHook;
use MediaWiki\Config\Config;
use MediaWiki\Deferred\DeferredUpdates;
use MediaWiki\Rest\Handler;
use MediaWiki\Rest\Hook\RestCheckCanExecuteHook;
use MediaWiki\Rest\HttpException;
use MediaWiki\Rest\Module\Module;
use MediaWiki\Rest\RequestInterface;

final class AppKeyHook implements ApiCheckCanExecuteHook, RestCheckCanExecuteHook {
    // 31 December 2026, noon in America/New_York. No host timezone dependency.
    public const CUTOFF = 1798736400;
    public const HEADER = 'X-EQL-App-Key';
    private const TOKEN_PATTERN = '/^eql1_[0-9a-f]{64}$/D';
    private readonly ?AppAccessPolicy $policy;

    public function __construct( private readonly Config $config ) {
        $blocked = $config->get( 'EQLClientDataBlockedApps' );
        $this->policy = $blocked ? new AppAccessPolicy( $blocked ) : null;
    }

    public function onRestCheckCanExecute(
        Module $module, Handler $handler, string $path, RequestInterface $request, ?HttpException &$error
    ): bool {
        if ( !$this->policy ) {
            return true;
        }
        $blocked = $this->policy->blocksHeaders(
            $request->getHeaderLine( 'User-Agent' ), $request->getHeaderLine( 'Api-User-Agent' ),
            $request->getHeaderLine( AppDevice::HEADER )
        );
        // REST does not require Action API credentials. A supplied active key can
        // identify a restricted application, but never grants REST permissions.
        $token = $request->getHeaderLine( self::HEADER );
        if ( !$blocked && preg_match( self::TOKEN_PATTERN, $token ) &&
            ( $dir = $this->config->get( 'EQLClientDataAppKeyDirectory' ) )
        ) {
            try {
                ( new AppKeyRegistry( $dir ) )->lookup( $token, $app );
            } catch ( \Throwable ) {
                $error = new HttpException( 'API verification unavailable.', 503, [ 'code' => 'eql-key-unavailable' ] );
                return false;
            }
            $blocked = $app !== null && $this->policy->blocksName( $app );
        }
        if ( $blocked ) {
            $error = new HttpException( 'API access is disabled for this application.', 403,
                [ 'code' => 'eql-app-blocked' ] );
            return false;
        }
        return true;
    }

    /** Browser routing hint, never an identity or an authorization to write. */
    private static function wikiBrowser( $request, string $server ): bool {
        $site = $request->getHeader( 'Sec-Fetch-Site' );
        $origin = $request->getHeader( 'Origin' );
        $ref = $request->getHeader( 'Referer' );
        if ( !$server || ( $site && $site !== 'same-origin' ) ||
            ( $origin && $origin !== $server ) || ( $ref && !str_starts_with( $ref, $server . '/' ) )
        ) {
            return false;
        }
        return $site === 'same-origin' || $origin === $server ||
            ( $ref && $request->getHeader( 'X-Requested-With' ) === 'XMLHttpRequest' );
    }

    private static function bootstrap( $request, string $action ): bool {
        if ( in_array( $action, [ 'login', 'clientlogin', 'logout', 'createaccount' ], true ) ) {
            return true;
        }
        if ( $action !== 'query' ) {
            return false;
        }
        // Keep deployment health checks and the pre-login handshake available.
        // Do not allow other query modules to be combined with these requests.
        $meta = $request->getVal( 'meta' );
        $extra = match ( $meta ) {
            'siteinfo' => $request->getVal( 'siprop', 'general' ) === 'general' ? [ 'siprop' ] : null,
            'tokens' => in_array( $request->getVal( 'type' ), [ 'login', 'createaccount' ], true ) ? [ 'type' ] : null,
            'authmanagerinfo' => [ 'amirequestsfor', 'amimergerequestfields', 'amimessageformat' ],
            'userinfo' => [ 'uiprop' ],
            default => null,
        };
        return $extra !== null && !array_diff(
            $request->getValueNames(), $extra,
            [ 'action', 'meta', 'format', 'formatversion', 'origin', 'utf8', 'maxlag', 'errorformat', 'uselang' ]
        );
    }

    public function onApiCheckCanExecute( $module, $user, &$message ) {
        if ( $module->getMain()->isInternalMode() ) {
            return;
        }
        $dir = $this->config->get( 'EQLClientDataAppKeyDirectory' );
        $this->check( $module, $user, $dir, time() );
    }

    public function check( $module, $user, string $dir, int $now ): void {
        $request = $module->getRequest();
        if ( $this->policy ) {
            $module->getOutput()->addVaryHeader( 'User-Agent' );
            $module->getOutput()->addVaryHeader( 'Api-User-Agent' );
            if ( $this->policy->blocksHeaders(
                (string)$request->getHeader( 'User-Agent' ), (string)$request->getHeader( 'Api-User-Agent' ),
                (string)$request->getHeader( AppDevice::HEADER )
            ) ) {
                $module->dieWithError( 'apierror-eql-app-blocked', 'eql-app-blocked', null, 403 );
            }
        }
        if ( !$dir ) {
            return;
        }
        $module->getOutput()->addVaryHeader( self::HEADER );
        $module->getOutput()->addVaryHeader( AppDevice::HEADER );
        $module->getOutput()->addVaryHeader( 'Sec-Fetch-Site' );
        $token = $request->getHeader( self::HEADER );
        $device = $request->getHeader( AppDevice::HEADER );
        $response = $request->response();
        if ( $device && !$token ) {
            $identity = null;
            $secret = (string)$this->config->get( 'SecretKey' );
            if ( str_starts_with( $device, 'context.' ) && $request->getProtocol() === 'https' &&
                $request->getMethod() === 'GET' && $request->getVal( 'meta' ) === 'userinfo' &&
                $module->getModuleName() === 'query' && self::bootstrap( $request, 'query' )
            ) {
                SignedApp::context( $request, $device, $user, $now, $secret );
                return;
            }
            try {
                $deviceStatus = AppDevice::verify( $request, $device, $dir, $now, $user, $secret, $identity );
            } catch ( \Throwable ) {
                $deviceStatus = 'unavailable';
            }
            // Legacy proofs remain visible in reports, but carry no app or user.
            if ( $deviceStatus === 'accepted' && !$identity && !$user->isNamed() && $now >= self::CUTOFF ) {
                $deviceStatus = 'upgrade-required';
            }
            $response->header( 'X-EQL-Device-Status: ' . $deviceStatus );
            $response->header( 'Access-Control-Expose-Headers: X-EQL-Device-Status', false );
            if ( $identity && !$user->isNamed() && $identity->allowsPublicRead( $module ) ) {
                return;
            }
        }
        $external = !$user->isNamed() &&
            !self::wikiBrowser( $request, rtrim( $this->config->get( 'Server' ), '/' ) ) &&
            !self::bootstrap( $request, $module->getModuleName() );
        if ( !$external && !$token ) {
            return;
        }

        $status = ( $deviceStatus ?? '' ) === 'unavailable' ? 'unavailable' : ( $token ? 'invalid' : 'missing' );
        if ( $token && $request->getProtocol() === 'https' && preg_match( self::TOKEN_PATTERN, $token ) ) {
            $app = null;
            try {
                $id = ( new AppKeyRegistry( $dir ) )->lookup( $token, $app );
                if ( $id ) {
                    $status = $this->policy?->blocksName( $app ) ? 'blocked' : 'accepted';
                }
                if ( $status === 'accepted' ) {
                    // Only the internal numeric id and request time survive into the update.
                    DeferredUpdates::addCallableUpdate( static function () use ( $dir, $id, $now ): void {
                        AppKeyUsage::record( $dir, $id, $now );
                    } );
                }
            } catch ( \Throwable ) {
                $status = 'unavailable';
            }
            if ( $status === 'blocked' ) {
                $module->dieWithError( 'apierror-eql-app-blocked', 'eql-app-blocked', null, 403 );
            }
        }
        $response->header( 'X-EQL-App-Key-Status: ' . $status );
        $response->header( 'X-EQL-App-Key-Required-At: ' . gmdate( 'Y-m-d\TH:i:s\Z', self::CUTOFF ) );
        if ( $status === 'accepted' || !$external || $now < self::CUTOFF ) {
            return;
        }
        if ( $status === 'unavailable' ) {
            $response->header( 'Retry-After: 60' );
            $module->dieWithError( 'apierror-eql-key-unavailable', 'eql-key-unavailable', null, 503 );
        }
        $module->dieWithError( 'apierror-eql-key-required', 'eql-key-required', null, 403 );
    }
}
