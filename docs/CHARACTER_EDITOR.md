# Build and equip a character

## Player journey

1. Start at **Equip** beside an item's level, check off tracked equipment, or visit your own User page. Finishing a private task and publishing a character are separate choices.
2. Carry the selected item and tier through the first character walkthrough. Show the public destination, ask for a character name, server and three distinct classes, and review the slot before saving. **Skip tutorial** keeps the draft usable. **Add character** starts a second sheet and leaves the first intact.
3. Make a slot itself the entry point for an edit. Place the item search, level and Exaltations below the grid. Keep the current and proposed equipment together, and place **View Other Players** at the bottom. Allow keyboard access and preserve normal item links for visitors.
4. Save explicitly to the owner's public User page. The Player List and Equipment by Class can use the saved sheet. Treat recorded character totals as player reports. Never fabricate a new total from an item change.
5. In Eye of Zomm, open **To-do list → Wiki characters** to refresh the published loadout. Deep links select the character and slot or prepare a tracked item. A link alone never saves. The existing game import and reviewed full-sheet export stay separate. A later full export can replace manual edits for that character.

## Data flow and checks

- Reuse the Character_sheet template and Eye of Zomm identity markers. Keep the public revision as the source of truth. Preserve unrelated prose, achievements and other characters on every edit. Refuse ambiguous matches and stale revisions.
- Render the empty setup only for the signed-in owner. Read editable source on demand. Load searchable item data on interaction, reuse requests and ignore outdated responses. Avoid work proportional to the whole catalog on page load or slider movement.
- Test first use, skipping and returning, second characters, filtered slot choices, paired slots, stat changes, rejected edits, two-account isolation, shared links, keyboard and narrow screens. Use synthetic edits and read-only production verification.

## Integration contract

- `#eql-character?name=Robin&server=Test&slot=Left+ear` opens a slot. A query with `item` starts a comparison and `new=1` starts setup. Resolve the account exclusively from the current session. Opening a link never submits an edit.
- New blocks use the same name/server identity markers as Eye of Zomm. Keep these fields read-only on existing characters to match later full imports. Existing manual templates are edited in place.
- The editor uses a [MediaWiki edit](https://www.mediawiki.org/wiki/API:Edit) with an account assertion, token and revision ID or create-only flag. Omit the base timestamp so a concurrent save by the same user conflicts. Skip state belongs to this browser and account.
- The optional `_fraction` field records the XP numerator for tiers 1–9. The denominator is two raised to the whole tier. A host swap clears the old details and sockets. All donors must share the destination slot and a selected class with the host. Confirm socket types and unreported capacity in game. Exaltations are recorded by donor name and excluded from the preview. Character totals remain player reports.
- Search waits 240 ms after typing, uses up to 14 title suggestions and one batched base-gear request, then shows up to seven compatible results. Slider movement makes no requests. Use **Refresh** in Eye of Zomm after an edit. The private to-do option stays separate from the public sheet.
