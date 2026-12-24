<?php
declare( strict_types = 1 );

namespace EQLClientData;

use MediaWiki\Html\Html;
use MediaWiki\SpecialPage\SpecialPage;
use MediaWiki\Title\Title;

/** Public aggregate browser. Raw observations and contributor identities stay private. */
final class SpecialDropDatabase extends SpecialPage {
    public function __construct( private readonly DropDatabaseRepository $repository ) {
        parent::__construct( 'DropDatabase' );
    }

    public function execute( $subPage ): void {
        $this->setHeaders();
        $out = $this->getOutput();
        $out->addModuleStyles( 'ext.eqlDropDatabase.styles' );
        $out->addModules( 'ext.eqlDropDatabase.browser' );
        $out->setPageTitle( $this->msg( 'dropdatabase' )->text() );
        $request = $this->getRequest();
        if ( $request->getText( 'entry' ) !== '' ) {
            $this->submissionPage();
            return;
        }
        $filters = [];
        foreach ( [ 'q', 'zone', 'npc', 'item', 'instance' ] as $field ) {
            $filters[$field] = mb_substr( trim( $request->getText( $field ) ), 0, DropDatabaseRepository::FILTER_MAX_CHARS );
        }
        $filters['offset'] = max( 0, $request->getInt( 'offset' ) );
        $filters['limit'] = 50;
        $out->addHTML( Html::openElement( 'div', [ 'class' => 'eql-drop-database' ] ) );
        $out->addHTML( Html::element( 'p', [], 'Each base item includes reports from all its ranks. Expand an entry to see the individual submissions.' ) );
        $out->addHTML( Html::rawElement( 'details', [ 'class' => 'eql-drop-about' ],
            Html::element( 'summary', [], 'About these observations' ) .
            Html::element( 'p', [], 'The percentage shows the item’s share of reported loot for the same zone, NPC, instance and difficulty across servers and tiers. Solo and Group describe the difficulty when known. The instance can still be unknown.' ) .
            Html::element( 'p', [], 'Reports can overlap or miss kills, so this percentage cannot establish a drop chance per kill. A single report may include several copies. Expand an entry to see quantities. Entries appear after their first eligible report. Results refresh within five minutes.' ) ) );
        $out->addHTML( $this->integrationGuide() );
        $out->addHTML( $this->form( $filters ) );
        try {
            $summary = $this->repository->searchSummary( $filters );
        } catch ( \Throwable $error ) {
            $out->addHTML( Html::element( 'p', [ 'role' => 'status' ], 'The drop database is temporarily unavailable. Please try again later.' ) . '</div>' );
            return;
        }
        if ( !$summary['available'] ) {
            $out->addHTML( Html::element( 'p', [ 'role' => 'status' ], 'Observation storage has not been activated on this wiki.' ) . '</div>' );
            return;
        }
        if ( $summary['windowed'] ) {
            $out->addHTML( Html::element( 'p', [ 'role' => 'status' ], 'Showing a recent window of ' . number_format( $summary['windowLimit'] ) . ' loot reports. Older reports are outside these totals.' ) );
        }
        if ( ( $summary['cumulativeStatus'] ?? '' ) === 'backfilling' ) {
            $out->addHTML( Html::element( 'p', [ 'role' => 'status' ], 'All-history totals are being prepared. These results still use the recent received-report view.' ) );
        }
        $total = (int)$summary['totalRows'];
        $out->addHTML( Html::element( 'p', [ 'role' => 'status' ], number_format( $total ) . ' matching entries' ) );
        if ( !$summary['rows'] ) {
            $out->addHTML( Html::element( 'p', [], 'No corpse-loot reports match these filters yet. Try clearing a filter.' ) );
        } else {
            $out->addHTML( $this->table( $summary['rows'], $summary['snapshot'], $summary['detailsAvailable'] ?? true ) );
        }
        $nav = '';
        if ( $filters['offset'] > 0 ) {
            $nav .= $this->pageLink( 'Previous', $filters, max( 0, $filters['offset'] - 50 ) ) . ' ';
        }
        if ( $filters['offset'] + count( $summary['rows'] ) < $total ) {
            $nav .= $this->pageLink( 'Next', $filters, $filters['offset'] + 50 );
        }
        $out->addHTML( Html::rawElement( 'nav', [ 'aria-label' => 'Drop database pages' ], $nav ) );
        $out->addHTML( '</div>' );
    }

    /** Documentation only: this disclosure never submits observations. */
    private function integrationGuide(): string {
        $endpoint = wfExpandUrl( wfScript( 'api' ), PROTO_CANONICAL );
        $code = static fn ( string $text ): string => Html::element( 'code', [], $text );
        $documentation = Title::newFromText( 'API Documentation#Private kill/loot observations: schema 1' );
        $example = [ 'schemaVersion' => 1, 'batchId' => 'example-batch-0001', 'clientVersion' => 'ExampleTracker/1.0',
            'events' => [ [ 'id' => 'example-event-0001', 'kind' => 'loot', 'observedAt' => '2026-01-01T12:00:00.000Z',
                'server' => 'Example server', 'zone' => 'Example zone', 'npc' => 'An example skeleton',
                'item' => 'Example item', 'quantity' => 1, 'instance' => 'unknown', 'sourceKind' => 'explicit-corpse' ] ] ];
        $html = Html::element( 'summary', [], 'Share observations from another tool' );
        $html .= Html::element( 'p', [], 'Convert your own recorded events to schema 1. Send real observations, not invented events expanded from aggregate counts or claimed drop chances. Use explicit-corpse only when recorded corpse evidence identifies the NPC.' );
        $html .= Html::rawElement( 'p', [], 'Use ' . $code( 'POST ' . $endpoint ) . ' with ' . $code( 'action=eozobservations' ) .
            '. Use a named, unblocked wiki account with confirmed email and the observation submission right. Authenticate through normal wiki login or a scoped bot password with the ' . $code( 'eozobservations' ) . ' grant. Obtain a CSRF token in that same session. The wiki derives contributor identity from the authenticated account.' );
        $html .= Html::rawElement( 'p', [], 'First POST ' . $code( 'operation=status' ) . ' with your CSRF token and account assertions; require ' .
            $code( 'enabled:true' ) . ' and ' . $code( 'available:true' ) . '. Then submit form fields ' .
            $code( 'operation=submit' ) . ', ' . $code( 'batch' ) . ' (the JSON below), ' . $code( 'token' ) . ', ' .
            $code( 'assert=user' ) . ', ' . $code( 'assertuser=Your canonical account name' ) . ', ' . $code( 'format=json' ) . ' and ' . $code( 'formatversion=2' ) . '.' );
        $html .= Html::element( 'p', [], 'Synthetic example — replace these values with your actual recorded event:' );
        $html .= Html::element( 'pre', [], json_encode( $example, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR ) );
        $html .= Html::rawElement( 'p', [], 'Send known facts immediately. Check the existing ' . $code( 'operation=status' ) .
            ' response for ' . $code( 'limits.supplementFields' ) . '. If present, fill only advertised blanks with ' .
            $code( 'operation=supplement' ) . ' after the original receipt. Use the same account and event ID with a new batch ID. ' .
            'For the event above, this adds a raid label and item tier without counting another drop. Older clients can keep using submit alone.' );
        $followUp = [ 'schemaVersion' => 1, 'batchId' => 'example-batch-0002', 'clientVersion' => $example['clientVersion'],
            'events' => [ [ 'id' => $example['events'][0]['id'], 'instance' => 'raid', 'tier' => 2 ] ] ];
        $html .= Html::element( 'pre', [], json_encode( $followUp, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR ) );
        $html .= Html::element( 'p', [], 'Send 1–' . ObservationPayload::MAX_EVENTS . ' events per batch, at most ' . number_format( ObservationPayload::MAX_BYTES ) .
            ' UTF-8 bytes (256 KiB) total and ' . number_format( ObservationPayload::MAX_EVENT_BYTES ) . ' bytes per normalized event. Keep batch/event IDs and payloads stable for retries; mark only accepted or duplicate IDs delivered. Retain failures locally and back off using the status limits.' );
        $html .= Html::rawElement( 'p', [],
            Html::element( 'a', [ 'href' => $documentation->getLocalURL() ], 'Full API documentation' ) . ' · ' .
            Html::element( 'a', [ 'href' => $endpoint . '?action=help&modules=eozobservations' ], 'Upload module parameters' ) . ' · ' .
            Html::element( 'a', [ 'href' => 'https://github.com/Maergoth/EQLWiki/blob/main/docs/CLIENT_API.md#observation-schema-1-and-backlog-delivery' ], 'Event schema and delivery guide' ) . ' · ' .
            Html::element( 'a', [ 'href' => 'https://github.com/Maergoth/EQLWiki/blob/main/extensions/EQLClientData/sql/mysql/observations.sql' ], 'Storage schema reference' ) );
        return Html::rawElement( 'details', [ 'class' => 'eql-drop-integration' ], $html );
    }

    private function form( array $filters ): string {
        $html = Html::openElement( 'form', [ 'method' => 'get', 'action' => $this->getPageTitle()->getLocalURL(), 'class' => 'eql-drop-filters' ] );
        $html .= Html::element( 'input', [ 'type' => 'hidden', 'name' => 'title', 'value' => $this->getPageTitle()->getPrefixedText() ] );
        foreach ( [ 'q' => 'Search', 'zone' => 'Zone', 'npc' => 'NPC', 'item' => 'Item' ] as $key => $label ) {
            $html .= Html::rawElement( 'label', [], Html::element( 'span', [], $label ) . Html::element( 'input', [ 'name' => $key, 'value' => $filters[$key], 'type' => 'search',
                'placeholder' => $key === 'q' ? 'Zone, NPC or item' : 'Any part of name', 'maxlength' => DropDatabaseRepository::FILTER_MAX_CHARS ] ) );
        }
        $options = '';
        foreach ( [ '' => 'All instances', 'normal' => 'Normal', 'raid' => 'Raid', 'unknown' => 'Unknown' ] as $value => $label ) {
            $options .= Html::element( 'option', [ 'value' => $value, 'selected' => $filters['instance'] === $value ], $label );
        }
        $html .= Html::rawElement( 'label', [], Html::element( 'span', [], 'Instance' ) . Html::rawElement( 'select', [ 'name' => 'instance' ], $options ) );
        $html .= Html::element( 'button', [ 'type' => 'submit' ], 'Find drops' );
        $html .= Html::element( 'a', [ 'href' => $this->getPageTitle()->getLocalURL() ], 'Clear filters' );
        return $html . '</form>';
    }

    private function table( array $rows, string $snapshot, bool $detailsAvailable = true ): string {
        $html = '<div class="eql-drop-table-scroll"><table class="wikitable eql-drop-table"><caption>Observed loot</caption><thead><tr>';
        foreach ( [ 'Zone', 'NPC', 'Item', 'Instance / difficulty', 'Times reported', '% of reported drops', 'Submissions' ] as $label ) {
            $html .= Html::element( 'th', [ 'scope' => 'col' ], $label );
        }
        $html .= '</tr></thead><tbody>';
        foreach ( $rows as $row ) {
            $html .= '<tr>';
            foreach ( [ 'zone', 'npc', 'item' ] as $field ) {
                $label = $row[$field . 'Title'] ?: $row[$field];
                $title = Title::newFromText( $label );
                $link = $title && $title->getNamespace() === NS_MAIN
                    ? $this->getLinkRenderer()->makeLink( $title, $label ) : Html::element( 'span', [], $label );
                $html .= Html::rawElement( 'td', [], $link );
            }
            $instance = ucfirst( $row['instance'] );
            if ( isset( $row['difficulty'] ) ) {
                $instance .= ' / ' . $row['difficulty'];
            }
            foreach ( [ $instance, number_format( $row['reports'] ), number_format( $row['reportShare'], 1 ) . '%' ] as $value ) {
                $html .= Html::element( 'td', [], $value );
            }
            if ( !$detailsAvailable ) {
                $html .= Html::element( 'td', [], 'Submission history is temporarily unavailable.' ) . '</tr>';
                continue;
            }
            $fallback = Html::element( 'a', [ 'href' => $this->getPageTitle()->getLocalURL( [
                'entry' => $row['entryId'], 'snapshot' => $snapshot
            ] ) ], 'Open submission history' );
            $html .= Html::rawElement( 'td', [], Html::rawElement( 'details', [
                'class' => 'eql-drop-entry', 'data-entry' => $row['entryId'], 'data-snapshot' => $snapshot
            ], Html::element( 'summary', [], 'View submissions' ) .
                Html::rawElement( 'div', [ 'class' => 'eql-drop-detail-content', 'aria-live' => 'polite' ],
                    Html::rawElement( 'p', [], $fallback ) ) ) );
            $html .= '</tr>';
        }
        return $html . '</tbody></table></div>';
    }

    private function pageLink( string $label, array $filters, int $offset ): string {
        $filters['offset'] = $offset;
        unset( $filters['limit'] );
        return Html::element( 'a', [ 'href' => $this->getPageTitle()->getLocalURL( array_filter( $filters, static fn ( $v ) => $v !== '' ) ) ], $label );
    }

    /** Real history fallback for browsers without JavaScript; never a sample page. */
    private function submissionPage(): void {
        $out = $this->getOutput();
        $request = $this->getRequest();
        $entry = $request->getText( 'entry' );
        $snapshot = $request->getText( 'snapshot' );
        $offset = max( 0, $request->getInt( 'offset' ) );
        $out->addHTML( Html::element( 'a', [ 'href' => $this->getPageTitle()->getLocalURL() ], 'Back to drop database' ) );
        try {
            $detail = $this->repository->getDetail( $entry, $snapshot, $offset, 25 );
        } catch ( \Throwable $error ) {
            $out->addHTML( Html::element( 'p', [ 'role' => 'status' ], 'This submission history is unavailable or has changed. Return to the database and expand the current entry.' ) );
            return;
        }
        $out->addHTML( Html::element( 'h2', [], 'Submission history' ) );
        $out->addHTML( Html::element( 'p', [], 'Times are UTC. Character names are self-reported and optional; older submissions did not collect them. Each row is one loot event; quantity counts item copies.' ) );
        $html = '<div class="eql-drop-table-scroll"><table class="wikitable eql-drop-submissions"><thead><tr>';
        foreach ( [ 'Character', 'Observed at (UTC)', 'Submitted at (UTC)', 'Quantity' ] as $label ) {
            $html .= Html::element( 'th', [ 'scope' => 'col' ], $label );
        }
        $html .= '</tr></thead><tbody>';
        foreach ( $detail['rows'] as $row ) {
            $html .= '<tr>';
            foreach ( [ $row['characterName'] ?? 'Not provided', $row['observedAt'] ?? 'Not available',
                $row['receivedAt'] ?? 'Not available', (string)$row['quantity'] ] as $value ) {
                $html .= Html::element( 'td', [], $value );
            }
            $html .= '</tr>';
        }
        $out->addHTML( $html . '</tbody></table></div>' );
        $links = '';
        foreach ( [ 'Previous' => $offset > 0 ? max( 0, $offset - 25 ) : null,
            'Next' => $detail['hasMore'] ? $offset + 25 : null ] as $label => $next ) {
            if ( $next === null ) { continue; }
            $links .= Html::element( 'a', [ 'href' => $this->getPageTitle()->getLocalURL( [
                'entry' => $entry, 'snapshot' => $snapshot, 'offset' => $next
            ] ) ], $label ) . ' ';
        }
        $out->addHTML( Html::rawElement( 'nav', [ 'aria-label' => 'Submission history pages' ], $links ) );
    }

    protected function getGroupName(): string { return 'lists'; }
}
