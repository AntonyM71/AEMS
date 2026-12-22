import { AvailableBonusType } from "../components/roles/scribe/InfoBar/ScoredMove"
import { scoredBonusType } from "../components/roles/scribe/Interfaces"
import { PydanticBonusRelationship } from "../redux/services/aemsApi"

const includeClosure = (
	name: string,
	relationships: PydanticBonusRelationship[]
): Set<string> => {
	const seen = new Set([name])
	const stack = [name]
	while (stack.length) {
		const current = stack.pop()
		relationships
			.filter(
				(r) =>
					r.kind === "includes" &&
					r.bonus_name === current &&
					!seen.has(r.related_bonus_name)
			)
			.forEach((r) => {
				seen.add(r.related_bonus_name)
				stack.push(r.related_bonus_name)
			})
	}

	return seen
}

const excludedBy = (
	names: Set<string>,
	relationships: PydanticBonusRelationship[]
): Set<string> =>
	new Set(
		relationships
			.filter((r) => r.kind === "excludes")
			.flatMap((r) => {
				if (names.has(r.bonus_name)) {
					return [r.related_bonus_name]
				}
				if (names.has(r.related_bonus_name)) {
					return [r.bonus_name]
				}

				return []
			})
	)

/**
 * The move's scored bonuses after tapping an unscored `tapped` bonus: it, plus
 * every bonus it includes that the move offers for points, minus every scored
 * bonus those are mutually exclusive with.
 */
export const scoreBonusWithRelationships = (
	tapped: AvailableBonusType,
	moveBonuses: AvailableBonusType[],
	scoredOnMove: scoredBonusType[],
	relationships: PydanticBonusRelationship[],
	newScoredBonus: (bonusId: string) => scoredBonusType
): scoredBonusType[] => {
	const included = includeClosure(tapped.name, relationships)
	const alreadyScored = new Set(scoredOnMove.map((s) => s.bonusId))
	const toAdd = [
		tapped,
		...moveBonuses.filter(
			(b) =>
				b.id !== tapped.id &&
				included.has(b.name) &&
				b.score > 0 &&
				!alreadyScored.has(b.id)
		)
	]
	const excluded = excludedBy(
		new Set(toAdd.map((b) => b.name)),
		relationships
	)
	const nameOf = new Map(moveBonuses.map((b) => [b.id, b.name]))

	return [
		...scoredOnMove.filter(
			(s) => !excluded.has(nameOf.get(s.bonusId) ?? "")
		),
		...toAdd.map((b) => newScoredBonus(b.id))
	]
}
