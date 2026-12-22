import { expect, type APIRequestContext } from "@playwright/test";

const directionMap: Record<string, string> = { LR: "L", FB: "F", S: "S" };

export const fetchMoves = async (
  request: APIRequestContext,
  backendUrl: string,
  scoresheetId: string,
  count: number,
): Promise<{ moveId: string; direction: string }[]> => {
  const response = await request.get(
    `${backendUrl}/availablemoves/?sheet_id____list=${scoresheetId}&limit=20`,
  );
  expect(response.status()).toBe(200);
  const moves = (await response.json()) as Array<{
    id: string;
    direction: string;
  }>;
  expect(moves.length).toBeGreaterThanOrEqual(count);

  return moves.slice(0, count).map((move) => {
    expect(Object.keys(directionMap)).toContain(move.direction);

    return { moveId: move.id, direction: directionMap[move.direction]! };
  });
};

export const fetchTwoMoves = (
  request: APIRequestContext,
  backendUrl: string,
  scoresheetId: string,
) => fetchMoves(request, backendUrl, scoresheetId, 2);

export const fetchMoveWithBonus = async (
  request: APIRequestContext,
  backendUrl: string,
  scoresheetId: string,
): Promise<{ moveId: string; direction: string; bonusId: string }> => {
  const bonusResponse = await request.get(
    `${backendUrl}/availablebonuses/?sheet_id____list=${scoresheetId}&limit=1`,
  );
  expect(bonusResponse.status()).toBe(200);
  const bonuses = (await bonusResponse.json()) as Array<{
    id: string;
    move_id: string;
  }>;
  expect(bonuses.length).toBeGreaterThan(0);
  const bonus = bonuses[0]!;

  const moveResponse = await request.get(
    `${backendUrl}/availablemoves/?sheet_id____list=${scoresheetId}&id____list=${bonus.move_id}`,
  );
  expect(moveResponse.status()).toBe(200);
  const moves = (await moveResponse.json()) as Array<{
    id: string;
    direction: string;
  }>;
  expect(moves).toHaveLength(1);

  return {
    moveId: moves[0]!.id,
    direction: directionMap[moves[0]!.direction]!,
    bonusId: bonus.id,
  };
};
