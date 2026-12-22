import dynamic from "next/dynamic"

export const ChiefJudge = dynamic(
	() => import("../components/roles/chiefJudge/chiefJudge")
)
export default function Score() {
	return <ChiefJudge />
}
