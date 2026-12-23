<?php
declare( strict_types = 1 );

namespace MediaWiki\Api\Hook {
    interface ApiCheckCanExecuteHook { public function onApiCheckCanExecute( $module, $user, &$message ); }
}
namespace MediaWiki\Config {
    class Config {
        public function __construct( private string $dir, private array $blocked = [] ) {}
        public function get( $name ) {
            return match ( $name ) {
                'Server' => 'https://eqlwiki.com',
                'EQLClientDataBlockedApps' => $this->blocked,
                'EQLClientDataBlockedCrawlers', 'EQLClientDataDatasetBlockedApps', 'EQLClientDataDatasetBlockedAccounts' => [],
                default => $this->dir,
            };
        }
    }
}
namespace MediaWiki\Rest\Module {
    class Module {}
}
namespace MediaWiki\Rest {
    class Handler {}
    interface RequestInterface { public function getHeaderLine( $name ); }
}
namespace MediaWiki\Deferred {
    class DeferredUpdates {
        public static function addCallableUpdate( $cb ) { $cb(); }
    }
}
namespace {
    use EQLClientData\AppDevice;
    use EQLClientData\AppKeyHook;
    use EQLClientData\AppKeyRegistry;
    use EQLClientData\AppKeyUsage;

    require __DIR__ . '/../includes/Rest/Hook/RestCheckCanExecuteHook.php';
    require __DIR__ . '/../includes/Rest/HttpException.php';
    foreach ( [ 'AppKeyRegistry', 'AppAccessPolicy', 'AppKeyHook', 'AppKeyUsage', 'AppDevice', 'SignedApp', 'SignedAppReport' ] as $class ) {
        require __DIR__ . "/../extensions/EQLClientData/includes/$class.php";
    }
    function check( $ok, string $label ): void {
        if ( !$ok ) {
            throw new RuntimeException( $label );
        }
    }
    class RequestFixture implements MediaWiki\Rest\RequestInterface {
        public string $path = '';
        public function getRequestURL() { return $this->path; }
        public bool $named = false;
        public int $account = 7;
        public function getId() { return $this->account; }
        public string $ip = '2001:db8::80';
        public string $method = 'GET';
        public string $body = '';
        public string $name = 'Test Player';
        public bool $write = false;
        public bool $internal = false;
        public $token = false;
        public ?self $generator = null;
        public function getIP() { return $this->ip; }
        public function getName() { return $this->name; }
        public function getRawInput() { return $this->body; }
        public function isWriteMode() { return $this->write; }
        public function isInternal() { return $this->internal; }
        public function isInternalMode() { return $this->internal; }
        public function needsToken() { return $this->token; }
        public function getModuleManager() { return $this; }
        public function getModule( $name, $group, $fresh ) { return $this->generator; }
        public function extractRequestParams() { return [ 'meta' => explode( '|', $this->params['meta'] ?? '' ) ]; }
        public array $headers = [];
        public array $params = [ 'action' => 'query', 'format' => 'json', 'prop' => 'info', 'titles' => 'Example' ];
        public array $result = [];
        public function isNamed() { return $this->named; }
        public function getRequest() { return $this; }
        public function getMain() { return $this; }
        public function getOutput() { return $this; }
        public function addVaryHeader( $header ) {}
        public function getModuleName() { return $this->params['action']; }
        public function getHeader( $name ) { return $this->headers[$name] ?? false; }
        public function getHeaderLine( $name ) { return $this->headers[$name] ?? ''; }
        public function getVal( $name, $default = null ) { return $this->params[$name] ?? $default; }
        public function getValueNames() { return array_keys( $this->params ); }
        public function getRawQueryString() { return http_build_query( $this->params ); }
        public function getMethod() { return $this->method; }
        public function getProtocol() { return 'https'; }
        public function response() { return $this; }
        public function header( $header ) { $this->result[] = $header; }
        public function dieWithError( $message, $code, $data, $status ) { throw new LogicException( $code, $status ); }
    }
    $dir = sys_get_temp_dir() . '/eql-keys-' . bin2hex( random_bytes( 12 ) );
    mkdir( $dir, 0700 );
    $now = AppKeyHook::CUTOFF;
    check( gmdate( 'c', $now ) === '2026-12-31T17:00:00+00:00', 'Noon Eastern' );
    $hook = new AppKeyHook( new MediaWiki\Config\Config( $dir ) );
    $request = new RequestFixture();
    $expect = static function ( RequestFixture $r, int $time, int $expected ) use ( $dir, $hook ) {
        $status = 200;
        try {
            $hook->check( $r, $r, $dir, $time );
        } catch ( LogicException $e ) {
            $status = $e->getCode();
            check( $e->getMessage() === 'eql-key-required', 'Helpful error' );
        }
        check( $status === $expected, "Expected $expected but got $status" );
    };
    try {
        AppKeyRegistry::install( $dir );
        $registry = new AppKeyRegistry( $dir, true );
        $key = $registry->issue( 7, 'Alice', 'Inventory', 'Desktop' );
        $id = $registry->lookup( $key );
        check( $id > 0 && !$registry->lookup( $key . 'a' ), 'Exact credential' );
        check( !str_contains( file_get_contents( "$dir/keys.sqlite" ), $key ), 'No raw token on disk' );
        check( $registry->listing( 8, false, PHP_INT_MAX ) === [], 'Account isolation' );
        $row = $registry->listing( 8, true, PHP_INT_MAX )[0];
        check( $row['creator'] === 'Alice' && $row['label'] === 'Desktop' && $row['app'] === 'Inventory'
            && !isset( $row['digest'] ), 'Private admin metadata' );
        check( !$registry->revoke( 8, $id, false ), 'Cross-owner revocation' );
        foreach ( [ 'Inventory', '<script>' ] as $bad ) {
            try {
                $registry->issue( 7, 'Alice', $bad, 'Desktop' );
                throw new RuntimeException( 'Duplicate or invalid label' );
            } catch ( DomainException ) {}
        }
        $expect( $request, $now - 1, 200 );
        $expect( $request, $now, 403 );
        $request->params['key'] = $key;
        $expect( $request, $now, 403 );
        unset( $request->params['key'] );
        $request->headers = [ AppKeyHook::HEADER => $key ];
        $expect( $request, $now, 200 );
        $expect( $request, $now + 1, 200 );
        $expect( $request, $now + 60, 200 );
        $stats = AppKeyUsage::summary( $dir, $id, $now + 60 );
        check( $stats['day'] === 3 && $stats['peak'] === 2, 'Minute buckets' );
        AppKeyUsage::record( $dir, $id, $now + 86460 );
        check( AppKeyUsage::summary( $dir, $id, $now + 86460 )['day'] === 1, 'Ring expiry' );
        check( $registry->revoke( 7, $id, false ), 'Owner revocation' );
        $expect( $request, $now - 1, 200 );
        $expect( $request, $now, 403 );
        $request->headers = [ 'Sec-Fetch-Site' => 'same-origin' ];
        $expect( $request, $now, 200 );
        $request->headers['Origin'] = 'https://eqlwiki.com.invalid';
        $expect( $request, $now, 403 );
        $request->headers = [ 'User-Agent' => 'EQLWiki-EyeOfZomm/1.1.5', 'Referer' => 'https://eqlwiki.com/' ];
        $expect( $request, $now, 403 );
        $request->named = true;
        $expect( $request, $now, 200 );
        $request->named = false;
        $bootstrap = new RequestFixture();
        foreach ( [ [ 'action' => 'clientlogin' ], [ 'action' => 'query', 'meta' => 'siteinfo', 'format' => 'json' ],
            [ 'action' => 'query', 'meta' => 'tokens', 'type' => 'login' ] ] as $fields ) {
            $bootstrap->params = $fields;
            $expect( $bootstrap, $now, 200 );
        }
        $bootstrap->params['list'] = 'search';
        $expect( $bootstrap, $now, 403 );

        $config = dirname( PHP_BINARY ) . '/extras/ssl/openssl.cnf';
        $pair = openssl_pkey_new( [ 'private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1' ]
            + ( is_file( $config ) ? [ 'config' => $config ] : [] ) );
        $pub = preg_replace( '~-----[^-]+-----|\s~', '', openssl_pkey_get_details( $pair )['key'] );
        $nonce = bin2hex( random_bytes( 16 ) );
        $message = implode( "\n", [ 'EQL-EOZ-1', $now, $nonce, 'GET', 'https://eqlwiki.com/api.php?' .
            $request->getRawQueryString(), hash( 'sha256', '' ) ] );
        openssl_sign( $message, $signature, $pair, OPENSSL_ALGO_SHA256 );
        $request->headers[AppDevice::HEADER] = "$pub.$now.$nonce." . base64_encode( $signature );
        $expect( $request, $now + 91, 403 );
        $request->params['titles'] = 'Different';
        $expect( $request, $now, 403 );
        $request->params['titles'] = 'Example';
        $expect( $request, $now - 1, 200 );
        $expect( $request, $now, 403 );
        check( in_array( 'X-EQL-Device-Status: replayed', $request->result ), 'Legacy replay rejected' );
        check( AppDevice::report( $dir, $now )['calls'] === 1, 'Replay and changed requests excluded' );
        foreach ( [ 7, 8, 7, 0 ] as $actor ) {
            $request->named = $actor !== 0;
            $request->account = $actor;
            $newNonce = bin2hex( random_bytes( 16 ) );
            openssl_sign( str_replace( $nonce, $newNonce, $message ), $signature, $pair, OPENSSL_ALGO_SHA256 );
            $request->headers[AppDevice::HEADER] = "$pub.$now.$newNonce." . base64_encode( $signature );
            $expect( $request, $now, $actor ? 200 : 403 );
        }
        $report = AppDevice::report( $dir, $now );
        $counts = array_column( reset( $report['accounts'] ), 'hits', 'account' );
        ksort( $counts );
        check( $report['profiles'] === 1 && $counts === [ 0 => 2, 7 => 2, 8 => 1 ], 'Verified accounts and guest calls stay separate' );
        check( in_array( 'X-EQL-Device-Status: upgrade-required', $request->result ), 'Legacy cutoff' );
        require __DIR__ . '/signed-app-cases.php';
        require __DIR__ . '/api-access-cases.php';
        echo "API key lifecycle, cutoff, private reporting and device signature checks passed.\n";
    } finally {
        unset( $registry );
        foreach ( glob( "$dir/*" ) as $file ) {
            unlink( $file );
        }
        rmdir( $dir );
    }
}
