// How a problem report's topic reads to a person: the Admin tab's list
// (match.ts) and the player's own Report history on the Account screen
// (account.ts) say it the same way.
export const REPORT_TOPIC: Record<string, string> = {
  stuck: 'Stuck', rule: 'Wrong rule', display: 'Looks wrong', other: 'Something else',
  card: 'Card', keyword: 'Keyword', rules: 'Rule', mission: 'Mission', box: 'Box', faction: 'Faction',
};

export function reportTopicLabel(type: string, topic: string): string {
  return `${type === 'board' ? 'Board' : 'Reference'} · ${REPORT_TOPIC[topic] ?? topic}`;
}
