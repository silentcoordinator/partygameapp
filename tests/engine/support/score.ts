/**
 * The points table from the rules, written separately from the database's version
 * so that a mistake in one shows up against the other.
 */
export function scoreRound(
  target: string,
  forger: string,
  votes: Map<string, string>,
) {
  const points = new Map<string, number>()
  const add = (player: string, amount: number) =>
    points.set(player, (points.get(player) ?? 0) + amount)

  for (const [voter, choice] of votes) {
    if (voter === forger) continue // the forger's tap is only for show
    if (voter === target) {
      if (choice === forger) add(target, 100)
    } else if (choice === target) {
      add(voter, 100)
    } else {
      add(target, 50)
      add(forger, 50)
    }
  }
  return points
}
