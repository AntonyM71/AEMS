/*
 * Alloy model of scoresheet bonus relationships and the scribe's tap rule
 * (relationship_errors in Server/app/scoresheetEndpoints.py,
 * scoreBonusWithRelationships in Webapp/src/utils/bonusRelationships.ts,
 * openspec/specs/judging-workflow and scoresheet-builder). Scoring is not
 * modelled here: it sums whatever is scored, so it is unaffected
 * (see scoring-ranking.als).
 *
 * The checks show that the server's validation is what makes the tap rule
 * safe: a valid set never lets a tap leave two mutually exclusive bonuses on
 * one move, and the tapped bonus and everything it includes stay scored.
 */

module bonus_relationships

-- A bonus type (one name on one scoresheet).
sig Bonus { includes: set Bonus, excludes: set Bonus }

-- Exclusion is stored once but always read both ways.
fact ExclusionIsSymmetric { excludes = ~excludes }

-- relationship_errors returns nothing. A self-pair is either a one-step
-- include cycle or a self-exclusion, so it needs no separate rule.
pred valid {
	no iden & ^includes
	no iden & excludes
	all b: Bonus | let c = b.*includes | no (c -> c) & excludes
}

pred consistent[scored: set Bonus] { no (scored -> scored) & excludes }

-- One tap on an unscored bonus of one move. `offered` is the move's bonuses
-- with a score above zero.
one sig Tap {
	offered: set Bonus,
	scoredBefore: set Bonus,
	tapped: one Bonus,
	scoredAfter: set Bonus
}

fact TapRule {
	Tap.scoredBefore in Tap.offered
	Tap.tapped in Tap.offered - Tap.scoredBefore
	-- Includes are followed by name, whether or not the move offers the
	-- bonuses in between.
	let added = Tap.tapped + ((Tap.tapped.^includes & Tap.offered) - Tap.scoredBefore) |
		Tap.scoredAfter = (Tap.scoredBefore - added.excludes) + added
}

assert TapKeepsTheMoveConsistent {
	(valid and consistent[Tap.scoredBefore]) implies consistent[Tap.scoredAfter]
}
check TapKeepsTheMoveConsistent for 6

assert TapScoresTheBonusAndWhatItIncludes {
	valid implies (Tap.tapped.*includes & Tap.offered) in Tap.scoredAfter
}
check TapScoresTheBonusAndWhatItIncludes for 6

-- Without validation the rule can produce a contradiction, which is why the
-- server rejects such a set. Expected: an instance is found.
run ContradictionBreaksATap {
	not valid and consistent[Tap.scoredBefore] and not consistent[Tap.scoredAfter]
} for 4

-- Smoke test: a chain and an exclusion can coexist in a valid set.
run ValidChainAndExclusion {
	valid and some b: Bonus | some b.includes.includes and some Bonus.excludes
} for 4
