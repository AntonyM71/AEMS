import { useGetManyScoresheetGetQuery } from "../../../redux/services/aemsApi"

export const useUsesMysteryMultiplier = (scoresheetId?: string): boolean => {
	const { data: scoresheets } = useGetManyScoresheetGetQuery(
		{ idList: [scoresheetId ?? ""] },
		{ skip: !scoresheetId }
	)

	return (
		scoresheets?.find((s) => s.id === scoresheetId)
			?.uses_mystery_multiplier ?? false
	)
}
