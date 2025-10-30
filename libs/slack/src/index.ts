// Export types
export type {
  SlackUser,
  SlackMessage,
  SlackDeliveryResult,
  UserReport,
  Issue,
  CooldownStatus,
  GitHubActivity,
  GitHubPullRequest,
  GitHubIssue,
  GitHubReview,
} from './lib/types.js';

// Export client
export { SlackClient } from './lib/slack-client.js';
export type { SlackClientConfig } from './lib/slack-client.js';

// Export formatters
export {
  formatWeeklyReport,
  formatCooldownBanner,
  aggregateIssuesByPriority,
  buildLinearSearchUrl,
  buildLinearIssueUrl,
} from './lib/formatters.js';

export type { LinearFilterType } from './lib/formatters.js';

// Export succinct formatter
export {
  formatSuccinctReport,
  sortIssuesByPriority,
  filterActivePRs,
  filterUrgentReviews,
} from './lib/succinct-formatter.js';

export type { SuccinctReportConfig } from './lib/succinct-formatter.js';
