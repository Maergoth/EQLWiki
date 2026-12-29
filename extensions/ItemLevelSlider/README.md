# Shared item scaling

`item-scaling-core.js` is the shared arithmetic engine. `item-scaling-rules.json`
is its sole coefficient source. The wiki slider and Eye of Zomm use that engine
instead of maintaining independent forward formulas. The portable engine and
JSON rules are MIT licensed; see `item-scaling-core.LICENSE`. Existing wiki
adapter files retain their existing licenses.

Legacy registration in `ItemLevelSlider.php` loads the engine before the DOM
adapter and injects the same JSON as `wgEQLItemScalingRules`. Template parsing,
layout, green modified values, saved slider state and dynamic-card refresh stay
in `itemlevelslider.js`. ClassSlotEquip uses one list control to update the
populated numeric cells with this module. The Equipment By Class hover link
passes its source table to the preview hook so the card follows the list
level. Other transient previews remain at +0.
The engine and rules ship as files. The optional `Neg` flag also requires the
[database template updates](../../PROJECT.md#item-mote-penalties).

## Negative item stats

Add `|Neg=yes` to `{{Itempage}}` or a direct `{{Itembox}}` call only when
motes make penalties stronger. `|Neg=no`, blank and missing fields keep the
current reduction toward zero. The parameter name is case-sensitive. Itembox
normalizes the value to `data-ils-neg="1"` for yes, ignoring case, and `"0"`
otherwise. Legacy markup without the attribute also uses reduction.

Rules revision 5 adds the per-item boolean `amplifyNegatives` in engine
version 2. For negative primary stats (AC, HP, mana, endurance, attributes
and the five ordinary saves), `true` scales the magnitude like a
positive value and restores the minus sign. Magnitudes through 10 gain the
whole rank. Larger values use the fractional curve and floor the magnitude.
At rank 5, −25 becomes −37 with `Neg=yes` and −13 with reduction.
Regeneration, haste and other stat families keep their existing rules.
Pass the flag from the item's metadata, never from the sign of a stat or
the user's saved rank.

## Rank 11 and Amplification

The [companion calculations and observations](https://github.com/kaltinril/everquest-companion/blob/85bd22b399347b8ec61740d9ebb16045d66f5d23/src/shared/itemUpgrade.ts#L40-L163)
support +11 as a separate whole rank. The slider, including its shared
equipment-list control, offers an unchecked Amplified checkbox only at +11.
A +11 name or an Augmented label alone does not establish a filled slot.

Revision 6 estimates weapon damage from the donor at +10. Add
`0.10 × donor DMG at +10 × host delay / donor delay` to the empty +11 host.
Use integer remainders to round to nearest, keeping exact halves down.
For the weapon's own amplification the delays cancel. Positive donor HP,
attributes and five ordinary saves add the floor of 10% of their +10 values.
The UI separates heroic attributes from regular points. Numeric totals
include both. Generated Void gains +2, including on weapons without qualifying
stats. An authored Void value suppresses generation.

| Host at +11 | Empty | Own | Other donor | Result |
| --- | ---: | ---: | --- | ---: |
| Gnoll Slayer (final) | 31 | 34 | Arydryidriyorn | 36 |
| Arydryidriyorn | 25 | 27 | Gnoll Slayer (final) | 27 |
| Hammer of Exoneration | 8 (inferred) | 9 | Gnoll Slayer (final) | 12 |
| Gnoll Slayer (final) | 31 | 34 | Hammer of Exoneration | 32 |

These are estimates based on player comparisons. The Hammer swap gives
4.5 extra damage and the observed result is 12. More halfway examples would
help distinguish rounding policies. Delay, damage bonus, Accuracy, Attack,
Range and bane damage receive no transfer. The comparison enforces class
restrictions. Haste, intrinsic Void interactions and effects need more evidence.

For own amplification keep the earlier 20% of absolute base, rounded down,
for Backstab, AC, mana, endurance, nonweapon primaries and growing penalties.
Shrinking penalties and ammo-only items skip this addition. Do not infer
these bonuses for different donors.

On individual +11 weapon cards **Amplified** loads the donor list once per
page. Check up to three classes to compare donors. The third check collapses
the grid and shows all three codes. Full saved combinations open collapsed.
Select the **Classes** row to edit them. **Clear** keeps Any as the explicit
preference. Any considers all classes the weapon supports. If none of your
classes can use it, the card shows its restrictions and keeps your selection.
Class changes apply across open comparisons. **Use own** and
**Best donor** switch the estimate without changing gear or the saved rank.
If the catalog or host cannot be identified, the existing manual mainspace
lookup remains available. Parsing a selected title requires one named weapon
card with damage, delay, usable classes and explicit weapon slots on each side.

On activation, a named account requests its [published characters](../../docs/PLAYER_LIST.md#class-combinations-for-weapon-comparisons)
separately from the public weapon catalog. One usable sheet supplies the
default. With several sheets the player can choose a character. Checking
classes manually overrides the automatic default. Only explicit choices
save to `userjs-eql-amp-classes-v1` as comma-separated class codes, the
selected character ID or `any`. A character choice follows that sheet on
later uploads. Anonymous preferences use only the wiki-specific browser
key `ils-classes-v1:<wiki>:anon`. No profile data moves into guest storage.

`rankAmplificationDonors(host, donors, classes)` accepts one class code
or an array. Each ranked row includes `resultClasses`. The same
`amplificationClasses(weaponClasses, donorClasses)` intersection applies
to manual comparisons. A BRD ROG ENC weapon with a SHM ROG BER donor
becomes ROG only. Both BRD WAR ENC and BRD SHM ENC fail that check.
The weapon catalog supplies the donor's listed class restrictions. The
build filters suggestions without changing the resulting item's list.
When a swap narrows the classes, the wiki updates the plain Class line
for the duration of the preview. Unknown class lists cannot justify a swap.

Each row also carries `resultSlots`. The shared `amplificationSlots` helper
keeps the intersection of PRIMARY, SECONDARY and RANGE from the weapon
and donor. A Primary/Range donor leaves a Primary/Secondary weapon usable
in Primary only. On a ranged-only weapon it keeps Range. The same check
applies before ranking, searching or previewing a manually chosen title.
Missing or disjoint slots and ammo alone cannot qualify. The numeric Range
stat has no bearing on eligibility. A narrower slot list appears in the
donor menu and preview, and Use own restores the original Slot line.
Multi-use weapons keep additional equipment slots such as Ammo and Back
only when both weapons list them. The v2 catalog cache includes these
slots so the comparison can preserve them without a second lookup.

The optional `eql.equipmentClassDefaults` hook provides a read-only function
returning the preference as a promise of full names. Equipment By Class
uses that combination on entry and still matches any class in the search.
Temporary filter changes stay local to the builder. No weapon catalog is
requested for this initialization.

Pass unranked stats with a unique title and expanded class codes. Exclude the host, ambiguous
titles and GM event donors. Rank by the resulting integer damage, then HP
and title. A damage tie keeps own selected. Other changes compare the
donor bonuses with the host's own amplification, including bonuses lost.
This is a ranking of revision 6 estimates, not a new formula revision.

The read-only `action=eqlamplificationdonors` API reads the completed
`eye-of-zomm-pack.json` in the configured wiki cache directory. A bounded
reader relies on the pretty-printed layout from `BuildEyeOfZommPack` and
checks the schema, era, completeness and exact item count. Only the public
weapon title, slot and class codes, relevant integers, icon identity, URL
and event flag are returned. The server cache key changes when the snapshot
is replaced. Browsers may cache a successful response for five minutes.
The API never rebuilds the dataset or reads player profiles.

## Release-time synchronization

Eye of Zomm bundles the exact engine and JSON rules from a reviewed wiki commit.
Its source-sync script records that commit and each file's SHA-256; its source
check rejects edited or mismatched copies. Formula changes therefore need one
canonical implementation change, followed by source synchronization into a new
app version. An installed app keeps its packaged formulas for its entire version,
including previews, reverse calculations and contribution review.

The app does not poll the wiki, download rules or apply formula changes while it
is running. There is no item-scaling API endpoint. A wiki formula deployment uses
the normal application deployment; the matching app formulas arrive through an
app update. ResourceLoader versions deployed JavaScript normally, and the wiki
injects the tracked rules into page config. No public API documentation page
needs publishing for this feature.

## Portable engine contract

The classic script exposes `globalThis.EQLItemScalingCore`; CommonJS consumers
receive the same API through `module.exports`. ES modules may import it for its
side effect. `createEngine(rules)` validates and freezes an independent copy.
Engines expose:

- `normalizeRank(full, fraction)`, `effectiveLevel(full, fraction)` and
  `canonicalStatKey(key)`; ranks 0, 10 and 11 force fraction zero.
- `statFamily(key)` for primary/flat/damage/backstab/range/weight, or null for
  fields without an independent scaling family.
- `scaleStat(key, base, full, {fraction, weapon, accuracyPercent, amplifyNegatives, amplified})` keeps null
  unknown. Explicit percentage Accuracy requires its weapon context; unitless
  Accuracy is preserved.
- `weaponEligible(stats, slots)`, `accuracyBonus(full, fraction)`,
  `voidEligible(statsOrKeys)` and `voidBonus(statsOrKeys, full, amplified)`. Distinct positive
  primary or HP/Mana/End regen fields qualify for Void. Two qualifying fields grant +1 Void per whole
  rank. Haste, Attack, weapon DMG, Backstab, delay and weight are excluded.
- `scaleItemStats(stats, full, {fraction, slots, accuracyPercent, amplifyNegatives, amplified})` preserves
  input keys, generates missing contextual Accuracy/Void only above tier zero,
  and scales explicit Void from its listed base using the flat
  family. The wiki DOM adapter also suppresses a generated duplicate when explicit
  Void/Corruption is present, including zero or an unknown value.
- For a swap pass `amplificationDonor` in the options with the donor's unranked
  stats. `amplificationBonuses(hostStats, donorStats)` returns transferable
  deltas or null. Use unranked numeric values on both sides. Omit the donor
  for own amplification. A null donor gives the empty-slot result.

Only standalone weapon DMG scales. Elemental/bane DMG, delay and damage bonus
remain independent. Generated damage bonuses still belong to `Template:Itembox`.
Backstab and fractional Accuracy remain screenshot-derived working models, not
published game formulas. Matching the wiki does not turn them into verified
game mechanics. Preserve the reviewed rates and ceiling/rounding policy when
updating both clients.

Revision 5 treats explicit SV Void (SV Corruption) as a flat stat. A
positive base gains one per whole rank, so 25 becomes 30 at +5. Negative,
zero and unknown values stay fixed. All supported aliases retain their label.

Void reverse recovery requires context: an observed value alone cannot establish
whether it came from an intrinsic base or the generated bonus. Consumers should
keep automatic recovery contextual/unknown and forward-check any manually
supplied base, rather than inserting a zero base. Existing saved observations
and item article stats are not rewritten by this formula change.

Rules revision 3 corrects arithmetic at exact decimal weight boundaries without
changing the 9% reduction or ceiling to one decimal place. Whole ranks evaluate
the decimal base/rate with checked safe-integer numerators and denominators;
integer remainders determine the ceiling without an epsilon or premature
rounding. Weight 2.5 becomes 0.7 at rank 8 and 0.3 at rank 10; weight 1 becomes
0.1 at rank 10, and weight 5 becomes 4.1 at rank 2. A genuinely fractional
display tenth still rounds upward. Nonzero fractional ranks retain the existing
logarithmic curve, and values beyond safe integer arithmetic retain the numeric
fallback. This is an arithmetic correction; engine version 1 and all coefficient
values remain unchanged.

Revision 5 uses `log2(2^rank + fraction)` for damage and primary magnitudes
above ten. Floor the increment for both growth and reduction. For example,
Mana −45 with `Neg=yes` at 1 + 1/2 becomes −52. Backstab still uses
linear progress. Positive Range gains 10 per whole rank.

One observation remains unresolved: Lustrous Russet Vambraces at `3 + 0/8`
displays AC 16, while its current [base AC 15, revision 177316](https://eqlwiki.com/index.php?title=Lustrous_Russet_Vambraces&oldid=177316)
predicts 19 with floor or 20 with rounding. Its STR/DEX agree with rank 3.
Keep this exception documented rather than adding an item-specific formula.

## Changing a formula

For coefficient changes, edit the JSON and increment its positive integer
`revision`. The validator permits only known keys and bounded coefficients;
`maxTier` remains 10. Run `node ops/test-item-scaling-core.cjs` and the existing
`node ops/test-item-level-slider.cjs` DOM suite with the documented jsdom runtime.
Update fixtures only against evidence for an intentional formula change.

A new engine contract or scaling family needs a new supported `engineVersion`
plus compatible client code. A reviewed correction within the existing contract
increments the rules revision and changes the recorded engine hash together;
revisions 2 through 4 retain engine version 1. Synchronize the app's vendored
engine/rules using its checked source-sync
script, record the wiki commit and source hashes, then ship a new app version.
Both coefficient and algorithm changes follow this release process. Do not add
runtime formula checks or a second hand-maintained implementation in a consumer.
