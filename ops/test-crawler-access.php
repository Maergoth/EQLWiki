<?php
declare( strict_types = 1 );

// Exercise the registered hook including its early exit, without a web server or live data.
namespace MediaWiki\Config {
    class Config {
        public function __construct( private array $names ) {}
        public function get( $key ) {
            if ( $key !== 'EQLClientDataBlockedCrawlers' ) {
                throw new \LogicException( 'Page access must be independent of API settings' );
            }
            return $this->names;
        }
    }
}
namespace MediaWiki\Context {
    class RequestContext {
        public static array $headers;
        public static string $method;
        public static function getMain() { return new self(); }
        public function getRequest() { return $this; }
        public function getHeader( $key ) { return self::$headers[$key] ?? false; }
        public function getMethod() { return self::$method; }
        public function response() { return $this; }
        public function statusHeader( $code ) { echo "HTTP $code\n"; }
        public function header( $value ) { echo "$value\n"; }
    }
}
namespace {
    use MediaWiki\Config\Config;
    use MediaWiki\Context\RequestContext;

    if ( PHP_SAPI !== 'cli' ) {
        exit( 1 );
    }
    $root = dirname( __DIR__ ) . '/extensions/EQLClientData/';
    $manifest = json_decode( file_get_contents( $root . 'extension.json' ), true, 512, JSON_THROW_ON_ERROR );
    $handler = $manifest['HookHandlers'][$manifest['Hooks']['SetupAfterCache']]['class'];
    $products = [ 'ExampleClient', 'ExampleClientEQL-Wiki-Sync' ];
    $agent = [ 'User-Agent' => 'ExampleClientEQL-wiki-sync/1.0 (+contact)' ];
    $cases = [
        'raw product' => [ $agent, true ],
        'alternate spelling' => [ [ 'User-Agent' => 'EXAMPLECLIENT-EQL_Wiki_Sync/2.0' ], true ],
        'head' => [ $agent, true, 'index', 'HEAD' ],
        'post' => [ $agent, true, 'index', 'POST' ],
        'app header' => [ [ 'Api-User-Agent' => 'ExampleClient/2.0' ], true ],
        'device' => [ [ 'X-EQL-Device' => 'v2.example-client.fixture' ], true ],
        'API only' => [ $agent, false, 'index', 'GET', $manifest['config']['EQLClientDataBlockedCrawlers']['value'] ],
        'browser' => [ [ 'User-Agent' => 'Mozilla/5.0', 'Referer' => 'https://exampleclient.com/' ], false ],
        'unidentified' => [ [], false ],
        'unrelated tool' => [ [ 'User-Agent' => 'ExampleClientTools/1.1 (+https://example.org/ExampleClient)' ], false ],
    ];
    foreach ( [ 'api', 'rest', 'cli', 'load', 'thumb' ] as $entry ) {
        $cases[$entry] = [ $agent, false, $entry ];
    }
    foreach ( [ 'Googlebot/2.1', 'bingbot/2.0', 'DuckDuckBot/1.1', 'EQLQuestFinder/1.0', 'EQLWiki-EyeOfZomm/1.1.8' ] as $ua ) {
        $cases[$ua] = [ [ 'User-Agent' => $ua ], false ];
    }
    if ( isset( $argv[1] ) ) {
        $case = $cases[$argv[1]];
        define( 'MW_ENTRY_POINT', $case[2] ?? 'index' );
        RequestContext::$headers = $case[0];
        RequestContext::$method = $case[3] ?? 'GET';
        require dirname( __DIR__ ) . '/includes/Hook/SetupAfterCacheHook.php';
        require $root . 'includes/AppAccessPolicy.php';
        require $root . 'includes/AppDevice.php';
        require $root . 'includes/CrawlerAccessHook.php';
        ( new $handler( new Config( $case[4] ?? $products ) ) )->onSetupAfterCache();
        echo 'continue';
        exit;
    }
    foreach ( $cases as $name => $case ) {
        $proc = proc_open( [ PHP_BINARY, __FILE__, $name ], [ 1 => [ 'pipe', 'w' ] ], $pipes );
        $output = str_replace( "\r\n", "\n", stream_get_contents( $pipes[1] ) );
        fclose( $pipes[1] );
        $expected = $case[1]
            ? "HTTP 403\nCache-Control: private, no-store\nContent-Type: text/plain; charset=utf-8\n" .
                ( ( $case[3] ?? '' ) === 'HEAD' ? '' : "Automated access is disabled for this application. Stop automated requests.\n" )
            : 'continue';
        if ( proc_close( $proc ) !== 0 || $expected !== $output ) {
            throw new RuntimeException( "Unexpected page access decision for $name" );
        }
    }
    echo count( $cases ) . " page access checks passed.\n";
}
