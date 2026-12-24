// Order is shared by the index, section menus, Next, and the numbered tour links.
// Only authored local titles are destinations. A missing control never blocks navigation.
'use strict';

function lesson( title, page, target, text, example, fallback ) {
	return { title, page, target, text, example, fallback };
}

const players = 'Player_List';
const gear = 'Equipment_By_Class';
const weapon = 'Ragebringer';
const viewer = 'Special:ZoneViewer';
const drops = 'Special:DropDatabase';
const home = 'Main_Page';
const help = 'Help:Contents';
const icons = 'Icon_List';
const api = 'API_Documentation';
const list = '.eql-player-list';
const loot = '#Known_Loot';
const item = '.ils-slider-container';
const viewerHome = '.eqlzv-root';

module.exports = [
	{
		title: 'Personal tools and progress tracking', icon: 'journal',
		intro: 'Keep a private list of places to return to and mark your progress as you play.',
		lessons: [
			lesson( 'Your personal to-do list', home, '#eql-todo-toggle',
				'Open the header checklist from any page. Expand a task for notes, checklists and a progress slider. At 100% the task checks itself off.', 'notes' ),
			lesson( 'Save a page or section', 'Old_Sebilis', '#Camps',
				'Hover over a heading and select the green +, or tap the heading itself. Confirm to save this camp list.', 'heading' ),
			lesson( 'Back up your list', 'Old_Sebilis', '#eql-todo-toggle',
				'Download list backup saves a JSON copy, including unsaved notes. Keep it somewhere private.', 'backup' ),
			lesson( 'Quest checklists', 'Darkforge_Armor_Quests', '.checkbox-list li',
				'Check the box beside a piece as you collect it. Sign in to sync across devices. Guest checks can carry over only on a page your account has never saved.', 'check' ),
			lesson( 'Raid targets', 'Category:Raid_Encounters', '.checkbox-list li',
				'Find a boss under its era and zone. Check it off after the kill. You decide when to clear it for the next run.' ),
			lesson( 'Plane of Sky rewards', 'Plane_of_Sky', '.eql-sky-reward-number',
				'Check off runes and turn-ins. Enter the upgrade level of each reward beside the + sign. These numbers save with the page.', 'sky', '.eql-sky-table-checklist' ),
			lesson( 'Unread Talk changes', home, '#ca-talk',
				'A green number counts edits since you last read this discussion in this browser. Open Talk to catch up.' ),
			lesson( 'New announcements', home, '.eql-announcements-toggle',
				'Show or hide the news panel. Look for NEW! when fresh announcements arrive.', null, '.eql-announcements-title' )
		]
	},
	{
		title: 'Character builds and equipment', icon: 'shield',
		intro: 'Find a three-class build, meet Eye of Zomm and compare gear in the Character Database.',
		lessons: [
			lesson( 'Three-class build guides', 'Build_Guides', '.class-guides-dropdown select',
				'Pick three different classes in any order and choose Open Guide. Try this Bard, Cleric and Warrior combination.', 'classes' ),
			lesson( 'Combined abilities', 'Sample_Build', '.eql-build-ability-panel',
				'Expand the class panels to compare skills, spells and songs. Check Disciplines farther down the same guide.', null, '#Abilities' ),
			lesson( 'Eye of Zomm', home, '#mw-content-text a[href$="/Player_List"]',
				'Eye of Zomm is a free Windows and Linux app for maps, combat logs and sharing characters. Find shared profiles in the Character Database beneath the wiki logo. Next takes you there.', 'eoz' ),
			lesson( 'Character Database', players, '.eql-pl-filters',
				'Search by character or wiki name. Filter by server, level or class. To share your own profile with Eye of Zomm, open Add your character above the filters.', null, list ),
			lesson( 'Inspect equipment', players, '.eql-pl-expandable',
				'Expand a row, then hover or focus gear to inspect its stats, effects and socketed Exaltations. Select the name for the full profile.', 'player', list ),
			lesson( 'Rankings and Gear Score', players, '.eql-pl-ordering',
				'Choose Gear Score under Order by. Open the calculation notes for the provisional weights, or compare a single stat.', 'score', list ),
			lesson( 'Achievements', players, '.eql-pl-ordering',
				'Order by Achievement count to compare completions. On a profile, expand Achievements and a category to see individual objectives.', 'achievements', list ),
			lesson( 'Equipment search', gear, '.eql-equipment-builder-controls',
				'Choose a slot and up to three classes. Results include gear usable by any of them. Require a stat to narrow the search.', 'gear' ),
			lesson( 'Item upgrade levels', weapon, item,
				'Drag the level slider to preview upgrades. Green numbers show what changes. Return to zero for the base item.', 'rank' ),
			lesson( 'Fractional upgrades', weapon, item,
				'Move between whole ranks to preview the next partial upgrade. Use the small – and + controls for finer adjustments.', 'fraction' ),
			lesson( 'Amplification and donors', weapon, item,
				'At +11, check Amplified. On supported weapons, compare compatible donors against Use own. Check the remaining classes and slots.', 'amplify' ),
			lesson( 'Upgrade a whole list', gear, '.eql-equipment-builder-controls',
				'After a search, move the slider above the results to preview the same rank across the list. Compare the updated columns.', 'listRank' ),
			lesson( 'Dual Wield calculator', 'Skill_Dual_Wield', '#eql-dual-wield-calculator .dwc',
				'Enter damage and delay for two one-handers and a two-hander. Check both hand orders and toggle your abilities. The scores estimate relative performance.', null, '#Dual_Wield_Calculator' ),
			lesson( 'Gear set totals', 'Darkforge_Armor_Quests', '.eql-gear-set-table',
				'Compare individual pieces by slot, then read the combined stats and weight at the bottom of the set.', null, '#Rewards' )
		]
	},
	{
		title: 'Items, spells and loot', icon: 'spark',
		intro: 'Trace an item back to its source and check how spells change with upgrades.',
		lessons: [
			lesson( 'Drop Database', drops, '.eql-drop-filters',
				'Search for all or part of a zone, NPC or item name. Try flask and choose Find drops to see matching reports.', 'drop' ),
			lesson( 'Loot observation history', drops, '.eql-drop-entry',
				'Expand a result for sightings, submission times and quantities. A character name appears only when the player chose to share it.', 'history', '.eql-drop-about' ),
			lesson( 'Reported loot percentages', 'Trakanon', '.eql-drop-observed',
				'Gray percentages show each item’s share of reported loot. They cannot predict the chance per kill. Editor-supplied rates take priority.', null, loot ),
			lesson( 'Follow an item to its source', 'Trakanon', '.eql-mobpage .ih a, .eql-mobpage .hbdiv a',
				'Follow a loot link and look for Drops From on the item. The wiki also uses recorded sources to fill in NPC loot lists.', null, loot ),
			lesson( 'Quest item lookup', 'Category:Quest_Items', '.dqil-filter-input',
				'Type a quest or item name to filter the list. Check Obtained, Related Quest and Notes for the next turn-in.', 'quest' ),
			lesson( 'Item tooltips', 'Darkforge_Armor_Quests', '.checkbox-list .hbdiv',
				'Hover a linked item to see its stat card without leaving the quest. Keyboard focus works on supported item links too.', 'hover', '.eql-gear-set-table' ),
			lesson( 'Spell and effect previews', 'Cleric', '.spell-hbdiv',
				'Hover a spell name for a quick preview. Look for the same treatment on linked effects in item descriptions.', 'hover', '#Spells' ),
			lesson( 'Merchant inventories', 'Tumpy_Irontoe', '.merchant-page-items-sold .hbdiv',
				'Look under Items Sold and hover a name to check the merchandise. Spell vendors also show spell previews.', 'hover', '.merchant-page-items-sold' ),
			lesson( 'Spell upgrades', 'Spirit_of_Wolf', '.sls-slider-container',
				'Compare ranks 0 through 10. Check mana, cast time and duration. Some spells also gain pet levels or higher target limits.', 'spell', '.eql-spellpage' ),
			lesson( 'Master spell list', 'Category:Spells', '.eql-spell-lazy-heading',
				'Open a class heading to load its spell or song list. Open another to compare two classes on the same page.' ),
			lesson( 'Spellblade compatibility', 'Cleric', '.eql-fast-reuse-icon',
				'Look beside the spell name for the Spellblade Compatible icon. Select it to read about the invocation.', null, '#Spells' )
		]
	},
	{
		title: 'Maps and exploration', icon: 'compass',
		intro: 'Start with your own game folder in the 3D viewer, or jump to the wiki maps below. The tutorial never opens your files.',
		lessons: [
			lesson( '3D Zone Viewer', viewer, '.eqlzv-toolbar .eqlzv-primary',
				'Select your EverQuest folder, choose a zone and press Load Zone. Your browser reads the files locally. You can follow this tour without them.', null, viewerHome ),
			lesson( 'Walk and fly', viewer, '.eqlzv-segmented',
				'Choose First Person and click inside the view. Move with WASD and press G to toggle flight. Escape releases the mouse.', null, viewerHome ),
			lesson( 'Full map and minimap', viewer, '.eqlzv-viewport',
				'With a zone loaded, press M for the full map. Press again for the minimap and once more to close it. The arrow shows your facing.', null, viewerHome ),
			lesson( 'Connected world atlas', viewer, '.eqlzv-world-button',
				'After selecting a folder, open World Map. Drag to pan, scroll to zoom and select a zone preview to load it in 3D.', null, viewerHome ),
			lesson( 'Dungeon floors', viewer, '.eqlzv-floor-picker',
				'Choose one or more floors to reveal rooms hidden above or below you. Use Cut above for finer control.', null, viewerHome ),
			lesson( 'Path to location', viewer, '.eqlzv-goto-label',
				'Pick a point from the suggestions to preview a golden route. The beam still marks your destination if the viewer cannot find a path.', null, viewerHome ),
			lesson( 'Named NPC links', viewer, '.eqlzv-options',
				'Enable Named mob labels under Display. In Top Down, select a label to open the NPC’s wiki page in a new tab.', null, viewerHome ),
			lesson( 'Clickable world map', 'Zones', '.eql-world-map-stage',
				'Select a zone name on the map to open its guide. The lists underneath organize zones by era.' ),
			lesson( 'Zone connections', 'Zone_Connection_World', '.eql-connection-map-wrap',
				'Hover to magnify one area. Click the map for a 2× view and click again to zoom out.' ),
			lesson( 'Copy a waypoint', 'Plane_of_Sky', '.eql-copy-waypoint',
				'Select highlighted coordinates. When Copied appears, paste the /way command into game chat.', null, '#Quest_Givers' ),
			lesson( 'Normal and raid views', 'Old_Sebilis', '#eql-raid-view-toggle',
				'Switch to Raid View for the instance map and mechanics. Share the address after switching to send your group straight there.', null, '#Raid_Instance' ),
			lesson( 'Zone directories', 'Old_Sebilis', '[id="What.27s_in_this_zone.3F"], [id="What\'s_in_this_zone?"]',
				'Look under What’s in this zone? for automatic lists of local NPCs, loot and quests. Follow a name for more details.' )
		]
	},
	{
		title: 'Search and browsing', icon: 'search',
		intro: 'Find a name, keep your place and choose what the wiki shows you.',
		lessons: [
			lesson( 'Out of Era filter', home, '#eql-era-filter-toggle',
				'Use the clock to cycle through On, Outline, Hide and Off. If a result seems missing, try Off to see everything.' ),
			lesson( 'Partial title search', home, '#p-search',
				'Start typing a title. Raku can find Rakusha Cloak. Use the arrow keys and Enter to choose a suggestion.', 'search' ),
			lesson( 'Search selected text', 'Skill_Dual_Wield', '#mw-content-text .mw-parser-output > p',
				'Highlight a short name or phrase in an article and choose Search wiki to look it up without retyping it.', 'selection' ),
			lesson( 'Pinned navigation', 'Skill_Dual_Wield', '#eql-main-menu-toggle',
				'Open the menu and pin it beside the guide. Select a heading in the contents to jump there. Unpin when you need more room.', 'menu' ),
			lesson( 'Collapse announcements', home, '.eql-announcements-toggle',
				'Show or hide the announcements. This browser remembers your choice and flags fresh news.', null, '.eql-announcements' ),
			lesson( 'Advertising placement', home, '#eql-ads-toggle',
				'In the footer, X turns ads off, 1 places them below the article and 2 puts them on the right when space allows.', null, '#eql-support-button' ),
			lesson( 'Analytics preferences', home, '#eql-analytics-settings-link',
				'Open Analytics settings in the footer to choose whether to allow audience measurement in this browser. The ad setting is separate.', null, '#footer' )
		]
	},
	{
		title: 'Editing and contribution tools', icon: 'quill',
		intro: 'Start with a blueprint, find the right artwork and help other players verify information.',
		lessons: [
			lesson( 'Page blueprints', help, '#Create_New_Page',
				'Search for the title you want to create. On a new, empty source page, pick a blueprint and fill in its fields. Preview before saving.' ),
			lesson( 'Start a build guide', 'Build_Guides', '.class-guides-dropdown select',
				'Choose three classes. If no guide exists and you can create pages, Open Guide fills in a starter layout for that combination.', 'classes' ),
			lesson( 'Icon Finder', icons, '.eql-icon-list-finder-toggle',
				'Open Icon Finder here or in the source editor. Paste or drop a tightly cropped icon to see the closest matches.' ),
			lesson( 'Icon catalog', icons, '.eql-icon-catalog-toolbar',
				'Choose the item or spell library and enter an exact ID. Open a result to see its file page.', 'icon', '#eql-icon-catalog' ),
			lesson( 'Copy an icon ID or markup', icons, '.eql-icon-list-finder-toggle',
				'In the finder, click a matching image to copy its ID. Open the corner menu for markup and other IDs that share the artwork.', 'finder' ),
			lesson( 'Missing image prompts', help, '#Images',
				'Choose Upload your image! on a missing picture. The wiki fills in the expected filename. Check it before choosing your image.' ),
			lesson( 'Image conversion', help, '#Images',
				'Select an image your browser can read. The upload form can convert it to the destination format. Converting an animation can leave a still image.' ),
			lesson( 'Verify a page', weapon, '#verificationBanner',
				'Minimize the red notice while checking an imported page. Once you have confirmed the facts, typing Verified and pressing Enter marks it for everyone.', null, '#firstHeading' ),
			lesson( 'Performance diagnostics', home, '#eql-perf-gear-button',
				'Signed in? Hover the cog for statistics. Click it, reproduce a slowdown in this tab, then click again to copy the report.', null, '#vector-user-links-dropdown-label' )
		]
	},
	{
		title: 'Community and integrations', icon: 'people',
		intro: 'Meet other players, share what you find and build tools with wiki data.',
		lessons: [
			lesson( 'Wiki Forum', home, '#eql-main-menu-toggle',
				'Choose Wiki Forum from the main menu. Use your wiki account to join discussions. Login and account changes happen on the wiki.', 'forum' ),
			lesson( 'Images in forum posts', home, '#eql-main-menu-toggle',
				'In the forum post editor, paste an image or drag it into your message. Preview the post to check the image placement.', 'forum' ),
			lesson( 'Publish a character', players, '.eql-player-list-intro .mw-collapsible-toggle',
				'Open Character in Eye of Zomm. Import your gear and achievements, review your stats, then sign in through the app to share your profile in the Character Database.', 'publish', '#Add_your_character' ),
			lesson( 'Report drop observations', drops, '.eql-drop-integration',
				'In Eye of Zomm, sign in to the wiki and enable drop observation sync. Open this guide for reporting from another app.', null, '.eql-drop-about' ),
			lesson( 'API and dataset', api, '#eql-dataset',
				'Use the daily dataset for bulk lookups. Copy the sync URL to check for updates, or browse the API examples below.', null, '#Daily_dataset' ),
			lesson( 'Personal API keys', api, 'a[href*="Special:ApiKeys"]',
				'Sign in to generate or revoke keys for private tools. Keep keys private. Choose Next to finish, or revisit a section from the overview.', null, '#Private_API_keys' )
		]
	}
];
