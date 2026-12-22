import { AvailableBonusType } from "../components/roles/scribe/InfoBar/ScoredMove"
import { scoredBonusType } from "../components/roles/scribe/Interfaces"
import { PydanticBonusRelationship } from "../redux/services/aemsApi"
import { scoreBonusWithRelationships } from "./bonusRelationships"

const bonus = (name: string, score = 10): AvailableBonusType => ({
	id: name,
	name,
	score,
	sheet_id: "sheet",
	move_id: "move"
})
const scored = (bonusId: string): scoredBonusType => ({
	id: `scored-${bonusId}`,
	moveId: "scored-move",
	bonusId
})
const includes = (a: string, b: string): PydanticBonusRelationship => ({
	kind: "includes",
	bonus_name: a,
	related_bonus_name: b
})
const excludes = (a: string, b: string): PydanticBonusRelationship => ({
	kind: "excludes",
	bonus_name: a,
	related_bonus_name: b
})
const RELATIONSHIPS = [includes("Huge", "Air"), excludes("Clean", "SuperClean")]

const tap = (
	name: string,
	moveBonuses: AvailableBonusType[],
	scoredOnMove: scoredBonusType[] = [],
	relationships = RELATIONSHIPS
) =>
	scoreBonusWithRelationships(
		moveBonuses.find((b) => b.name === name) as AvailableBonusType,
		moveBonuses,
		scoredOnMove,
		relationships,
		scored
	)
		.map((s) => s.bonusId)
		.sort()

describe("scoreBonusWithRelationships", () => {
	it("scores the bonus a superset includes", () => {
		expect(tap("Huge", [bonus("Air"), bonus("Huge")])).toEqual([
			"Air",
			"Huge"
		])
	})

	it("does not score an included bonus the move gives no points", () => {
		expect(tap("Huge", [bonus("Air", 0), bonus("Huge")])).toEqual(["Huge"])
	})

	it("does not score an included bonus twice", () => {
		expect(
			tap("Huge", [bonus("Air"), bonus("Huge")], [scored("Air")])
		).toEqual(["Air", "Huge"])
	})

	it("follows includes through a chain", () => {
		expect(
			tap(
				"A",
				[bonus("A"), bonus("B"), bonus("C")],
				[],
				[includes("A", "B"), includes("B", "C")]
			)
		).toEqual(["A", "B", "C"])
	})

	it("replaces a mutually exclusive bonus, in either direction", () => {
		const moveBonuses = [bonus("Clean"), bonus("SuperClean")]

		expect(tap("Clean", moveBonuses, [scored("SuperClean")])).toEqual([
			"Clean"
		])
		expect(tap("SuperClean", moveBonuses, [scored("Clean")])).toEqual([
			"SuperClean"
		])
	})

	it("removes bonuses excluded by an included bonus", () => {
		expect(
			tap(
				"Huge",
				[bonus("Air"), bonus("Huge"), bonus("Link")],
				[scored("Link")],
				[includes("Huge", "Air"), excludes("Air", "Link")]
			)
		).toEqual(["Air", "Huge"])
	})

	it("adds only the tapped bonus when the scoresheet has no relationships", () => {
		expect(tap("Huge", [bonus("Air"), bonus("Huge")], [], [])).toEqual([
			"Huge"
		])
	})
})
