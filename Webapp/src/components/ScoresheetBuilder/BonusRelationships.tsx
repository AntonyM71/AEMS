import InfoOutlined from "@mui/icons-material/InfoOutlined"
import Grid from "@mui/material/Grid2"
import MenuItem from "@mui/material/MenuItem"
import TextField from "@mui/material/TextField"
import Tooltip from "@mui/material/Tooltip"
import Typography from "@mui/material/Typography"
import { PydanticBonusRelationship } from "../../redux/services/aemsApi"

type Kind = PydanticBonusRelationship["kind"]

export const INCLUDES_HELP =
	"Superset: scoring this bonus also scores the bonuses chosen here, " +
	"on every move that offers them for points. Both count in full, and an " +
	"included bonus can still be turned off on its own. " +
	"For example, Huge includes Air."
export const EXCLUDES_HELP =
	"Mutually exclusive: these bonuses cannot both be scored on one move. " +
	"Scoring one removes the other. For example, Clean and Super Clean."

const relatedTo = (
	name: string,
	kind: Kind,
	relationships: PydanticBonusRelationship[]
): string[] =>
	relationships.flatMap((r) => {
		if (r.kind !== kind) {
			return []
		}
		if (r.bonus_name === name) {
			return [r.related_bonus_name]
		}
		if (kind === "excludes" && r.related_bonus_name === name) {
			return [r.bonus_name]
		}

		return []
	})

const touches = (
	r: PydanticBonusRelationship,
	name: string,
	kind: Kind
): boolean =>
	r.kind === kind &&
	(r.bonus_name === name ||
		(kind === "excludes" && r.related_bonus_name === name))

export const withRelated = (
	relationships: PydanticBonusRelationship[],
	name: string,
	kind: Kind,
	related: string[]
): PydanticBonusRelationship[] => [
	...relationships.filter((r) => !touches(r, name, kind)),
	...related.map((relatedName) => ({
		kind,
		bonus_name: name,
		related_bonus_name: relatedName
	}))
]

export const withoutBonus = (
	relationships: PydanticBonusRelationship[],
	name: string
): PydanticBonusRelationship[] =>
	relationships.filter(
		(r) => r.bonus_name !== name && r.related_bonus_name !== name
	)

/** One stable string per relationship set, however it was entered. */
export const relationshipsKey = (
	relationships: PydanticBonusRelationship[]
): string =>
	JSON.stringify(
		Array.from(
			new Set(
				relationships.map((r) => {
					const pair =
						r.kind === "excludes"
							? [r.bonus_name, r.related_bonus_name].sort(
									(a, b) => a.localeCompare(b)
								)
							: [r.bonus_name, r.related_bonus_name]

					return [r.kind, ...pair].join("\u0000")
				})
			)
		).sort((a, b) => a.localeCompare(b))
	)

const ColumnLabel = ({ label, help }: { label: string; help: string }) => (
	<Typography>
		{label}
		<Tooltip title={help}>
			<InfoOutlined
				fontSize="small"
				aria-label={`What ${label} means`}
				sx={{ verticalAlign: "middle", ml: 0.5 }}
			/>
		</Tooltip>
	</Typography>
)

export const BonusRelationships = ({
	bonusNames,
	relationships,
	setRelationships
}: {
	bonusNames: string[]
	relationships: PydanticBonusRelationship[]
	setRelationships: (r: PydanticBonusRelationship[]) => void
}) => {
	if (bonusNames.length < 2) {
		return null
	}

	const picker = (name: string, kind: Kind, label: string) => (
		<TextField
			select
			fullWidth
			size="small"
			label={label}
			value={relatedTo(name, kind, relationships)}
			slotProps={{
				select: {
					multiple: true,
					renderValue: (selected) => (selected as string[]).join(", ")
				},
				htmlInput: { "data-testid": `${kind}-${name}` }
			}}
			onChange={(event) =>
				setRelationships(
					withRelated(
						relationships,
						name,
						kind,
						event.target.value as unknown as string[]
					)
				)
			}
		>
			{bonusNames
				.filter((other) => other !== name)
				.map((other) => (
					<MenuItem key={other} value={other}>
						{other}
					</MenuItem>
				))}
		</TextField>
	)

	return (
		<Grid container spacing={1} sx={{ my: 2 }} alignItems="center">
			<Grid size={12}>
				<Typography variant="h6">Bonus relationships</Typography>
			</Grid>
			<Grid size={3}>
				<ColumnLabel label="Includes" help={INCLUDES_HELP} />
			</Grid>
			<Grid size={3}>
				<ColumnLabel label="Excludes" help={EXCLUDES_HELP} />
			</Grid>
			<Grid size={6} />
			{bonusNames.map((name) => (
				<Grid
					key={name}
					container
					size={12}
					spacing={1}
					alignItems="center"
				>
					<Grid size={3}>
						{picker(name, "includes", `${name} includes`)}
					</Grid>
					<Grid size={3}>
						{picker(name, "excludes", `${name} excludes`)}
					</Grid>
				</Grid>
			))}
		</Grid>
	)
}
