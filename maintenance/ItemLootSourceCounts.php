<?php
/** Pure global authored-loot aggregation for the static client pack. No I/O. */
require_once __DIR__ . '/../extensions/DynamicZoneList/NpcLootWikitext.php';

final class EqlItemLootSourceCounts {
    // Public revisions reviewed for incidental notes and ground locations.
    // Keys bind the exact title, LF and full source. Values document provenance,
    // never counts. Any edit invalidates the review. See LOOT_SOURCE_GROUP_COUNTS.md.
    private const REVIEWED_DROP_NOTES = [
        '0417e3ef629724368d37015fed505f8a90437872f9633acd7f1fecc252b5e362' => 209762, // Confirmation repeats an existing bullet
        'd06569115dff6a9339e0bbf516bffec3ccb4a6604f22b9eb8e67c0f3ef9ed529' => 213219, // Vendor sale price
        '281148d3f7cbee055737498f6af09b3f2c34856fdfd9cdbf3a91b36aeb47c18b' => 208954, // Rarity and sample size
        '712d1fee2149fe2168da0d9b5c163b29ca83bd16f4f579406fd46d90a18b3a70' => 206958, // Gender note and repeat sighting
        'ca07c1b86097ffbb87273aa850ef12bb4eef6cc8d3c71d04c65cb0df8678b365' => 214180, // Item identification note
        '6cf78cea0e4bab4d23cdb39d86f0b15ff4423b32e8511cbbe7c7ea1ce8e18441' => 212403, // Rarity only
        '78a2a949e8416e33ef5a146a015350d7145185a26e7c126f33c7a53b431ac729' => 214237, // Shield use and light source
        'fcc081d30fc975cc7ed1d0b8bb24bd7d07b12ab67108059d563158ef8c148176' => 213335, // Appearance and attributes
        '15788e0c2ca43aa9607ee3460d686453e09168bcb6e2801e48cce3ca0f28e61c' => 197752, // Directions to underwater room
        '873e4ebeda36da32a19315fc9f9e41dc07e485c1c7c274ff85f8754b68acd5af' => 197305, // Fishing only
        '4ccd6a1c3641c1e74d3254bad70d275a199f5440918aa7a2ac910d8f3382e614' => 196136, // Ground locations after named drops
        'dbad8f8ad69084610b4809fe4008f4c991d2e1661bcf3f763157cf8596e4364d' => 210621, // Ground location after named drops
        'a7a1e81e59d2bd0fbdf21c4c7269779aa0305e0408e01478dc670654ac140ecf' => 194661, // NPC room as landmark
        'ebae68cb02551733e9387d6ba98c1c5de4657583c19eb6111dcafd154ceb9618' => 208821, // Spawn point as landmark
        '45e6b3d92b2675f358f7cddacfe59866ffee12f8894219a794284984cda6346c' => 193632, // Farm harvest
        'a81ca5e9f3232e0fa1a25726e15364a496f4256d13ecac37fa0d75e1c04428c2' => 214750, // Ground location inside hut
        '52650fcbf3fadbb6885ef4bcdc2edcab5a763e12c76c40e64d96afb4b16eb8c7' => 214432, // Ground coordinates and wing
        'b0f0051d8f47779618a086964f877576bcddd536bab762d26f2d4cd474a7b864' => 208353, // Ground spawn map and locations
        '2d69d0b2dbf680610094ed6c117113ddde054adcc8ae5d9c963cd0ed738c55f6' => 211776, // Ground location and timer
        'b305b6d5622a89d4ce265b0a6481c73380f7454a5db8fdbc42a3b8e52b520d74' => 208669, // Randomized ground locations
        'e4b458c2e8bb3ee5d32856a6ae44bfb91c0b6de9063ce05be39c2fa9812f6675' => 208714, // Ground locations by section
        '9221e8b8723f59e47a246b300bbb4ad5b81a3c406df5f8fb4ea5e97e98a3675f' => 215289, // Ground locations with one disputed zone
        '3a35b0fc2003f7d6655d340f520263116703fde8ef8633f1a28c7cc65e89b35a' => 212923, // Ground location and wing
        '2c67f622263e0737b8f72b01ecab38bcad193ebd9508b514049f1f91a280dbe9' => 212926, // Ground location and wing
        'd26e8b085b57df353e1fbebf851572feddaa1e122a173664f1672de2cc3151b1' => 207779, // Farm harvest
        'c28bf5317dccfef6f66b59c89e133adb56c33900099d5723734294c5457da1d8' => 207817, // Farm harvest
        'e79219e996546e3944f92fa916587d542271cfdd86bbf2de571c434c3104d125' => 206089, // Link to reader comments about rarity
    ];

    private array $direct = [];
    private array $linked = [];
    private int $linkedSources = 0;
    private array $itemDiagnostics = [];
    private array $references = [];
    private array $missingItems = [];
    private array $sets = [];
    private bool $complete = true;
    private array $incompleteReasons = [];
    private array $uncertainReferences = [];
    private array $uncertainItems = [];

    public function __construct( private int $maxReferences = 200000, private int $maxNpcs = 1000 ) {}

    public function incomplete( string $reason = 'scan-incomplete' ): void {
        $this->complete = false;
        $this->incompleteReasons[$reason] = ( $this->incompleteReasons[$reason] ?? 0 ) + 1;
    }

    /** Aggregate diagnostics only; no authored source or private page identity. */
    public function diagnostics(): array {
        return [ 'complete' => $this->complete, 'incompleteReasons' => $this->incompleteReasons,
            'items' => count( $this->direct ), 'references' => count( $this->references ), 'collections' => count( $this->sets ),
            'uncertainItems' => count( $this->uncertainItems ), 'itemCounts' => $this->itemDiagnostics ];
    }

    /** Public, canonical set metadata supplied by the bounded producer adapter. */
    public function sets( array $sets ): void {
        if ( count( $sets ) > 10000 ) { $this->incomplete(); }
        $this->sets = array_slice( $sets, 0, 10000, true );
    }

    public function item( string $title, string $text ): void {
        $evidence = self::itemEvidence( $text );
        if ( $evidence['reason'] === 'unsupported-drop-field' ||
            ( !$evidence['reason'] && preg_match( '/^\h*\*\*/m', $text ) ) ) {
            $card = EqlNpcLootWikitext::globalCountCard( $text );
            if ( $card && $card['name'] === $title ) {
                if ( isset( self::REVIEWED_DROP_NOTES[hash( 'sha256', $title . "\n" . $text )] ) ) {
                    // Every monster on these pages has its own primary linked bullet.
                    // A room or spawn point can mention a monster as a landmark.
                    preg_match_all( '/^\h*\*\h*\[\[([^|\[\]#\r\n]+)(?:\|[^\[\]\r\n]+)?\]\]/m', $card['value'], $links );
                    $evidence = [ 'names' => array_unique( $links[1] ), 'reason' => null ];
                } else {
                    $evidence['list'] = EqlNpcLootWikitext::globalAcquisitionList( $card['value'] );
                }
            }
        }
        $this->direct[$title] = $evidence;
    }

    private static function itemEvidence( string $text, ?string $referencedTitle = null ): array {
        $rows = EqlNpcLootWikitext::globalItemSources( $text, $parsed, $reason, $referencedTitle );
        return [ 'reason' => $parsed ? null : $reason, 'names' => array_values( array_unique( array_column( $rows, 'npc' ) ) ) ];
    }

    /** Cache evidence only. An actual NPC reference must independently admit the item. */
    public function referencedItem( string $title, string $text ): void {
        if ( isset( $this->direct[$title] ) || isset( $this->linked[$title] ) || count( $this->linked ) >= 512 ) { return; }
        $evidence = self::itemEvidence( $text, $title );
        if ( $evidence['reason'] === 'unverified-item-identity' ) {
            $card = EqlNpcLootWikitext::globalCountCard( $text );
            if ( $card && !preg_match( '/\b(?:duplicate|disputed|obsolete|disambig|removed|unconfirmed)\b/',
                EqlNpcLootWikitext::identity( $title ) ) ) {
                // This list may corroborate an existing exact NPC reference,
                // never establish one or change the canonical item title.
                $check = self::itemEvidence( $text, $card['name'] );
                if ( !$check['reason'] && $check['names'] ) {
                    $evidence['check'] = $check['names'];
                    $evidence['display'] = $card['name'];
                }
            }
        }
        // Bound the additional monster identity lookups across the whole export.
        if ( $this->linkedSources + count( $evidence['check'] ?? $evidence['names'] ) > min( $this->maxReferences, 2048 ) ) {
            $evidence = [ 'reason' => 'linked-source-limit', 'names' => [] ];
        }
        $this->linkedSources += count( $evidence['check'] ?? $evidence['names'] );
        $this->linked[$title] = $evidence;
    }

    public function npc( string $title, string $text, array $verifiedItemTemplates = [] ): void {
        $parsed = true;
        $text = preg_replace( '/\{\{\s*(?:NPCpage|MerchantPage)\b/i', '{{Namedmobpage', $text );
        $text = preg_replace( '/\|\s*(knownloot|commonloot)\s*=/i', '|$1=', $text );
        $text = preg_replace( '/\|knownloot=/i', '|known_loot=', $text );
        $text = preg_replace( '/\|commonloot=/i', '|common_loot=', $text );
        $rows = EqlNpcLootWikitext::npcLootSources( $text, $parsed, true, true, $verifiedItemTemplates );
        $bounded = false;
        $possible = method_exists( EqlNpcLootWikitext::class, 'possibleNpcLootItems' )
            ? EqlNpcLootWikitext::possibleNpcLootItems( $text, $bounded ) : [];
        if ( !$parsed && !$bounded ) { $this->incomplete( 'unsupported-npc-loot' ); }
        if ( $bounded ) {
            $exact = array_fill_keys( array_column( $rows, 'item' ), true );
            foreach ( $possible as $item ) { if ( !$parsed || !isset( $exact[$item] ) ) { $this->uncertainReferences[$item] = true; } }
        }
        foreach ( $rows as $row ) {
            $key = $row['item'] . "\0" . $title;
            if ( !isset( $this->references[$key] ) && count( $this->references ) >= $this->maxReferences ) {
                $this->incomplete(); break;
            }
            // The canonical article, not a card display name, identifies a mob.
            $this->references[$key] = [ 'item' => $row['item'], 'npc' => $title ];
        }
    }

    /**
     * $resolve is a public-only canonical resolver returning title, pageId,
     * public and complete. A public redlink has pageId=null and complete=true.
     */
    public function apply( array $items, callable $resolve ): array {
        $catalog = $this->catalog( $resolve );
        foreach ( $items as &$item ) { $item = array_replace( $item, $catalog[$item['wikiTitle']] ?? [ 'lootSourceCount' => 0, 'lootSourceCountComplete' => false, 'lootSourceNpcs' => [] ] ); }
        unset( $item );
        return $items;
    }

    /** Includes statless categorized items and public NPC references to missing items. */
    public function catalog( callable $resolve ): array {
        $this->missingItems = [];
        $references = $this->expandedReferences( $resolve );
        $this->expandUncertainty( $resolve );
        $titles = array_diff_key( array_fill_keys( array_keys( $this->direct ), true ), $this->sets );
        $folded = [];
        foreach ( $this->direct as $title => $_ ) { $folded[EqlNpcLootWikitext::identity( $title )][] = $title; }
        foreach ( $references as $reference ) {
            $target = $reference['target'];
            if ( !( $target['complete'] ?? false ) || !( $target['public'] ?? false ) ) { $this->incomplete(); continue; }
            $title = $target['title'];
            if ( !( $target['pageId'] ?? null ) ) {
                $matches = $folded[EqlNpcLootWikitext::identity( $title )] ?? [];
                if ( count( $matches ) === 1 ) { $title = $matches[0]; }
                elseif ( count( $matches ) > 1 ) { $this->incomplete(); continue; }
                $this->missingItems[$title] = true;
            }
            $titles[$title] = true;
        }
        $items = array_map( static fn ( $title ) => [ 'wikiTitle' => $title ], array_keys( $titles ) );
        $catalog = [];
        foreach ( $this->aggregate( $items, $resolve, $references ) as $item ) { $title = $item['wikiTitle']; unset( $item['wikiTitle'] ); $catalog[$title] = $item; }
        ksort( $catalog, SORT_STRING );
        return $catalog;
    }

    private static function displayVariant( string $title, string $name ): bool {
        $article = EqlNpcLootWikitext::identity( $title );
        $display = EqlNpcLootWikitext::identity( $name );
        if ( $article === $display ) { return true; }
        if ( preg_match( '/^(.+) \([\pL\pN \x27-]{1,60}\)$/uD', $article, $match ) ) { return $match[1] === $display; }
        return 'a ' . $article === $display || 'a ' . $display === $article;
    }

    /** Require mutual, literal links for every source, without folding either page's identity. */
    private function corroborated( string $title, string $display, array $check, callable $resolve ): bool {
        $variant = self::displayVariant( $title, $display );
        $alias = null;
        foreach ( $check as $name ) {
            try { $npc = $resolve( $name ); } catch ( Throwable $error ) { return false; }
            if ( !( $npc['complete'] ?? false ) || !( $npc['public'] ?? false ) || !( $npc['pageId'] ?? null ) ||
                ( $npc['kind'] ?? '' ) !== 'npc' || self::nonMonsterSource( $npc['title'] ) ) { return false; }
            if ( $variant && isset( $this->references[$title . "\0" . $npc['title']] ) ) { continue; }
            // The NPC literally links the card's display name. Only a proven
            // public redirect to this exact item can corroborate that link.
            if ( !isset( $this->references[$display . "\0" . $npc['title']] ) ) { return false; }
            try { $alias ??= $resolve( $display ); } catch ( Throwable $error ) { return false; }
            if ( !( $alias['public'] ?? false ) || !( $alias['complete'] ?? false ) || !( $alias['pageId'] ?? null ) ||
                ( $alias['kind'] ?? '' ) !== 'item' || ( $alias['title'] ?? '' ) !== $title ) { return false; }
        }
        return (bool)$check;
    }

    private static function allPublicTargets( array $names, string $kind, callable $resolve ): bool {
        foreach ( $names as $name ) {
            try { $target = $resolve( $name ); } catch ( Throwable $error ) { return false; }
            if ( !( $target['public'] ?? false ) || !( $target['complete'] ?? false ) ||
                !( $target['pageId'] ?? null ) || ( $target['kind'] ?? '' ) !== $kind ) { return false; }
        }
        return true;
    }

    private function aggregate( array $items, callable $resolve, array $references ): array {
        $index = [];
        $rows = [];
        $issues = [];
        $directNames = [];
        $this->itemDiagnostics = [ 'incompleteUnderSix' => [], 'incompleteCommon' => [], 'linkedItemsUsed' => 0 ];
        $folded = [];
        foreach ( $items as $i => $item ) {
            $title = $item['wikiTitle'];
            $index[$title] = $i;
            $folded[EqlNpcLootWikitext::identity( $title )][] = $i;
            $rows[$i] = [];
            $evidence = $this->direct[$title] ?? $this->linked[$title] ?? null;
            if ( !isset( $this->direct[$title] ) && $evidence ) { $this->itemDiagnostics['linkedItemsUsed']++; }
            if ( isset( $evidence['list'] ) &&
                self::allPublicTargets( $evidence['list']['zones'], 'zone', $resolve ) &&
                self::allPublicTargets( $evidence['list']['plain'], 'npc', $resolve ) ) {
                $evidence = $evidence['list'];
            }
            if ( isset( $evidence['check'] ) &&
                $this->corroborated( $title, $evidence['display'], $evidence['check'], $resolve ) ) {
                $evidence['reason'] = null;
            }
            $directNames[$i] = $evidence['names'] ?? [];
            $issues[$i] = $evidence['reason'] ?? null;
            if ( !$evidence && !isset( $this->missingItems[$title] ) ) { $issues[$i] = 'no-direct-evidence'; }
            if ( isset( $this->uncertainItems[$title] ) ) { $issues[$i] = 'possible-membership'; }
        }
        $add = function ( int $i, string $name ) use ( &$rows, &$issues, $resolve ): void {
            if ( self::nonMonsterSource( $name ) ) { return; }
            try { $npc = $resolve( $name ); } catch ( Throwable $error ) { $issues[$i] ??= 'unresolved-npc'; return; }
            if ( !( $npc['complete'] ?? false ) || !( $npc['public'] ?? false ) ) { $issues[$i] ??= 'unresolved-npc'; return; }
            // Version 2 producer adapters prove an actual public NPC card.
            // Redlinks and arbitrary existing pages remain relationship
            // evidence, but never inflate the verified monster lower bound.
            if ( ( $npc['kind'] ?? null ) === 'skill' && $npc['title'] === 'Skill Forage' && !empty( $npc['pageId'] ) ) {
                return;
            }
            if ( isset( $npc['kind'] ) && $npc['kind'] !== 'npc' ) {
                $issues[$i] ??= $npc['kind'] === 'missing' ? 'missing-npc' : 'non-npc-target';
                return;
            }
            if ( self::nonMonsterSource( $npc['title'] ) ) { return; }
            $id = $npc['pageId'] ?? null;
            $key = $id ? 'id:' . $id : 'missing:' . EqlNpcLootWikitext::identity( $npc['title'] );
            if ( !isset( $rows[$i][$key] ) && count( $rows[$i] ) >= $this->maxNpcs ) { $issues[$i] ??= 'npc-limit'; return; }
            $rows[$i][$key] = [ 'title' => $npc['title'], 'pageId' => $id,
                'spellings' => array_values( array_unique( array_merge( $rows[$i][$key]['spellings'] ?? [],
                    [ EqlNpcLootWikitext::identity( $name ), EqlNpcLootWikitext::identity( $npc['title'] ) ] ) ) ) ];
        };
        foreach ( $directNames as $i => $names ) {
            foreach ( $names as $name ) { $add( $i, $name ); }
        }
        foreach ( $references as $reference ) {
            $target = $reference['target'];
            if ( !( $target['complete'] ?? false ) || !( $target['public'] ?? false ) ) { $this->incomplete(); continue; }
            $i = $index[$target['title']] ?? null;
            // Missing case variants can refer to one known title; two real
            // case-distinct pages are never merged by their display spelling.
            if ( $i === null && !( $target['pageId'] ?? null ) ) {
                $matches = $folded[EqlNpcLootWikitext::identity( $target['title'] )] ?? [];
                if ( count( $matches ) === 1 ) { $i = $matches[0]; }
                elseif ( count( $matches ) > 1 ) { $this->incomplete(); }
            }
            if ( $i !== null ) { $add( $i, $reference['npc'] ); }
        }
        foreach ( $items as $i => &$item ) {
            $knownSpellings = [];
            foreach ( $rows[$i] as $row ) {
                if ( $row['pageId'] ) { foreach ( $row['spellings'] as $spelling ) { $knownSpellings[$spelling] = true; } }
            }
            $names = [];
            foreach ( $rows[$i] as $row ) {
                if ( !$row['pageId'] && isset( $knownSpellings[EqlNpcLootWikitext::identity( $row['title'] )] ) ) { continue; }
                $names[] = $row['title'];
            }
            usort( $names, 'strcmp' );
            $item['lootSourceNpcs'] = $names;
            $item['lootSourceCount'] = count( $names );
            $issue = $this->complete ? $issues[$i] : 'global-scan';
            $item['lootSourceCountComplete'] = $issue === null;
            if ( $issue !== null ) {
                $bucket = count( $names ) < 6 ? 'incompleteUnderSix' : 'incompleteCommon';
                $this->itemDiagnostics[$bucket][$issue] = ( $this->itemDiagnostics[$bucket][$issue] ?? 0 ) + 1;
            }
        }
        unset( $item );
        return $items;
    }

    private function expandedReferences( callable $resolve ): array {
        $references = [];
        $memo = [];
        $expandedSets = [];
        $expansions = 0;
        $expand = function ( string $item, string $npc, array $visited = [] ) use ( &$expand, &$references, &$memo, &$expandedSets, &$expansions, $resolve ): void {
            if ( ++$expansions > $this->maxReferences * 2 ) { $this->incomplete(); return; }
            try { $target = $memo[$item] ??= $resolve( $item ); }
            catch ( Throwable $error ) { $this->incomplete(); return; }
            if ( !( $target['complete'] ?? false ) || !( $target['public'] ?? false ) ) { $this->incomplete(); return; }
            $title = $target['title'];
            if ( array_key_exists( $title, $this->sets ) ) {
                $set = $this->sets[$title];
                if ( isset( $visited[$title] ) || count( $visited ) >= 8 || !is_array( $set ) || !is_array( $set['items'] ?? null ) ) { $this->incomplete(); return; }
                // Different paths can reach the same nested set for one mob.
                // Expand it once; a cyclic path is still rejected above.
                $setKey = $title . "\0" . $npc;
                if ( isset( $expandedSets[$setKey] ) ) { return; }
                $expandedSets[$setKey] = true;
                if ( ( $set['complete'] ?? false ) !== true ) {
                    if ( ( $set['possibleItemsComplete'] ?? false ) === true && count( $set['possibleItems'] ?? [] ) <= 1000 ) {
                        foreach ( $set['possibleItems'] as $possible ) { $this->uncertainReferences[$possible] = true; }
                    } else { $this->incomplete( 'unbounded-collection-membership' ); }
                }
                if ( count( $set['items'] ) > 1000 ) { $this->incomplete( 'collection-member-limit' ); }
                $visited[$title] = true;
                foreach ( array_slice( $set['items'], 0, 1000 ) as $member ) {
                    if ( !is_string( $member ) || $member === '' ) { $this->incomplete(); continue; }
                    $expand( $member, $npc, $visited );
                }
                return;
            }
            if ( isset( $target['kind'] ) && in_array( $target['kind'], [ 'npc', 'spell', 'merchant', 'zone', 'quest', 'skill' ], true ) ) { return; }
            if ( isset( $target['kind'] ) && !in_array( $target['kind'], [ 'item', 'missing' ], true ) ) {
                $this->incomplete( 'unresolved-collection-membership' );
                return;
            }
            $key = $title . "\0" . $npc;
            if ( !isset( $references[$key] ) && count( $references ) >= $this->maxReferences ) { $this->incomplete(); return; }
            $references[$key] = [ 'item' => $title, 'npc' => $npc, 'target' => $target ];
        };
        foreach ( $this->references as $reference ) {
            $expand( $reference['item'], $reference['npc'] );
            if ( $expansions > $this->maxReferences * 2 ) { break; }
        }
        return $references;
    }

    /** Possible membership is uncertainty only, never an observed drop cross-product. */
    private function expandUncertainty( callable $resolve ): void {
        $this->uncertainItems = [];
        $seen = [];
        $visit = function ( string $name, int $depth = 0 ) use ( &$visit, &$seen, $resolve ): void {
            if ( isset( $seen[$name] ) ) { return; }
            $seen[$name] = true;
            if ( $depth >= 8 || count( $seen ) > $this->maxReferences ) { $this->incomplete( 'uncertainty-limit' ); return; }
            try { $target = $resolve( $name ); } catch ( Throwable $error ) { $this->incomplete( 'unresolved-uncertainty' ); return; }
            if ( !( $target['public'] ?? false ) || !( $target['complete'] ?? false ) ) { $this->incomplete( 'unresolved-uncertainty' ); return; }
            $title = $target['title'];
            if ( isset( $this->sets[$title] ) ) {
                $set = $this->sets[$title];
                // A reviewed public self-labelled leaf has no member graph.
                // Its own possible identity stays uncertain without poisoning
                // unrelated items or turning the stub into a positive item.
                if ( ( $set['possibleRule'] ?? '' ) === 'literal-self-title' &&
                    ( $set['possibleItemsComplete'] ?? false ) === true &&
                    ( $set['items'] ?? [] ) === [] && ( $set['possibleItems'] ?? [] ) === [ $title ] &&
                    ( $set['source']['wikiTitle'] ?? '' ) === $title &&
                    is_int( $set['source']['revisionId'] ?? null ) && $set['source']['revisionId'] > 0 ) {
                    $this->uncertainItems[$title] = true;
                    return;
                }
                if ( !( $set['complete'] ?? false ) && !( $set['possibleItemsComplete'] ?? false ) ) { $this->incomplete( 'unbounded-collection-membership' ); }
                foreach ( array_unique( array_merge( $set['items'] ?? [], $set['possibleItems'] ?? [] ) ) as $member ) { $visit( $member, $depth + 1 ); }
            } elseif ( !isset( $target['kind'] ) || in_array( $target['kind'], [ 'item', 'missing' ], true ) ) {
                $this->uncertainItems[$title] = true;
            } elseif ( !in_array( $target['kind'], [ 'npc', 'spell', 'merchant', 'zone', 'quest', 'skill' ], true ) ) { $this->incomplete( 'unresolved-uncertainty' ); }
        };
        foreach ( array_keys( $this->uncertainReferences ) as $name ) { $visit( $name ); }
    }

    private static function nonMonsterSource( string $name ): bool {
        if ( in_array( EqlNpcLootWikitext::identity( $name ), [ 'ground spawn', 'ground spawns' ], true ) ) { return true; }
        $label = preg_replace( '/[.!?,;:]+$/', '', EqlNpcLootWikitext::identity( $name ) );
        $label = preg_replace( '/^(?:the )?corpse of /', '', $label );
        $label = preg_replace( "/(?:'s corpse| \\(corpse\\))$/", '', $label );
        return preg_match( "/^[\\p{L}\\p{N}][\\p{L}\\p{N}' .-]{0,183} pet$/u", trim( $label ) ) === 1;
    }
}
