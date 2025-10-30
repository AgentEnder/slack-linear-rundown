/**
 * Represents a Slack user in the workspace.
 */
export interface SlackUser {
  id: string;
  email: string;
  realName: string;
  profile?: {
    firstName?: string;
    lastName?: string;
    displayName?: string;
    image?: string;
  };
}

/**
 * Represents a message to be sent to Slack.
 * Supports both plain text and Block Kit format.
 */
export interface SlackMessage {
  text: string;
  blocks?: unknown[]; // Block Kit blocks (Phase 2)
}

/**
 * Result of attempting to deliver a message via Slack.
 */
export interface SlackDeliveryResult {
  success: boolean;
  error?: string;
  channelId?: string;
  timestamp?: string;
}

/**
 * User report data structure for formatting.
 */
export interface UserReport {
  userName: string;
  issuesCompleted: Issue[];
  issuesInProgress: Issue[];
  issuesUpdated: Issue[];
  otherOpenIssues: Issue[];
  reportPeriodStart: Date;
  reportPeriodEnd: Date;
  linearTeamKey?: string; // Deprecated: Use linearOrgUrlKey instead
  linearOrgUrlKey?: string; // Organization URL key (workspace slug)
  linearUserId?: string;
  githubActivity?: GitHubActivity;
}

/**
 * GitHub activity data for a user's report.
 */
export interface GitHubActivity {
  username: string;
  pullRequests: {
    merged: GitHubPullRequest[];
    active: GitHubPullRequest[];
  };
  issues: {
    closed: GitHubIssue[];
    active: GitHubIssue[];
  };
  reviews: GitHubReview[];
}

/**
 * Simplified GitHub Pull Request for reporting.
 */
export interface GitHubPullRequest {
  number: number;
  title: string;
  html_url: string;
  repository: string; // e.g., "owner/repo"
  merged_at?: string;
  additions?: number;
  deletions?: number;
  changed_files?: number;
  last_activity_at?: string;
  created_at?: string;
}

/**
 * Simplified GitHub Issue for reporting.
 */
export interface GitHubIssue {
  number: number;
  title: string;
  html_url: string;
  repository: string; // e.g., "owner/repo"
  closed_at?: string;
  state_reason?: 'completed' | 'not_planned' | 'reopened';
}

/**
 * Simplified GitHub Review for reporting.
 */
export interface GitHubReview {
  pull_request_url: string;
  pull_request_number: number;
  pull_request_title: string;
  repository: string; // e.g., "owner/repo"
  state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED';
  submitted_at: string;
}

/**
 * Represents a Linear issue for reporting.
 */
export interface Issue {
  identifier: string; // e.g., "ENG-123"
  title: string;
  projectName?: string;
  state: string;
  priority?: number;
  estimate?: number;
  dueDate?: string;
  updatedAt?: string;
}

/**
 * Cooldown status for a user.
 */
export interface CooldownStatus {
  isInCooldown: boolean;
  weekNumber?: number;
  totalWeeks?: number;
  endDate?: Date;
}
