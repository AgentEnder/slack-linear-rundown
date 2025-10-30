/**
 * Succinct report formatter
 * Creates motivating, actionable weekly reports that celebrate wins
 * and focus on top priorities
 */

import type {
  UserReport,
  Issue,
  GitHubPullRequest,
  GitHubReview,
} from './types.js';

/**
 * Priority indicators using Unicode dots
 * More dots = higher priority
 */
const PRIORITY_INDICATORS = {
  1: '⁘', // Urgent priority (4 floating dots) - U+2058
  2: '⁖', // High priority (3 floating dots) - U+2056
  3: '︰', // Medium priority (2 floating dots) - U+FE30
  4: '⸱', // Low priority (1 dot) - U+2E31
  0: '', // No priority (empty)
} as const;

/**
 * Configuration for generating succinct reports
 */
export interface SuccinctReportConfig {
  baseUrl: string; // Base URL for web app (e.g., "https://app.example.com")
  linearOrgKey?: string; // Linear org URL key for issue links
  maxPriorities?: number; // Max priorities to show (default: 5)
  maxActivePRs?: number; // Max active PRs to show (default: 3)
  maxUrgentReviews?: number; // Max urgent reviews to show (default: 2)
}

/**
 * Formats a succinct weekly report focused on wins and priorities
 *
 * @param report - User report data
 * @param config - Report configuration
 * @returns Formatted message string
 */
export function formatSuccinctReport(
  report: UserReport,
  config: SuccinctReportConfig
): string {
  const parts: string[] = [];

  // Calculate wins
  const mergedPRCount = report.githubActivity?.pullRequests.merged.length || 0;
  const completedIssuesCount = report.issuesCompleted.length;

  // 🎉 This Week's Wins
  if (mergedPRCount > 0 || completedIssuesCount > 0) {
    parts.push("🎉 This Week's Wins");
    const winParts: string[] = [];
    if (mergedPRCount > 0) {
      winParts.push(
        `${mergedPRCount} PR${mergedPRCount === 1 ? '' : 's'} merged`
      );
    }
    if (completedIssuesCount > 0) {
      winParts.push(
        `${completedIssuesCount} issue${
          completedIssuesCount === 1 ? '' : 's'
        } completed`
      );
    }
    parts.push(winParts.join(', '));
    parts.push(`→ View details: ${config.baseUrl}/wins`);
    parts.push('');
  }

  // 🎯 Top Priorities
  const allOpenIssues = [
    ...report.issuesInProgress,
    ...report.issuesUpdated,
    ...report.otherOpenIssues,
  ];

  if (allOpenIssues.length > 0) {
    const maxPriorities = config.maxPriorities || 5;
    const sortedIssues = sortIssuesByPriority(allOpenIssues);
    const topIssues = sortedIssues.slice(0, maxPriorities);

    parts.push(`🎯 Top Priorities (max ${maxPriorities} shown)`);
    for (const issue of topIssues) {
      parts.push(formatPriorityIssue(issue, config.linearOrgKey));
    }

    if (allOpenIssues.length > maxPriorities) {
      const linearUrl = config.linearOrgKey
        ? `https://linear.app/${config.linearOrgKey}/issues`
        : config.baseUrl + '/issues';
      parts.push(
        `→ View all ${allOpenIssues.length} open issues: ${linearUrl}`
      );
    }
    parts.push('');
  }

  // 🔨 Active PRs (last 14 days)
  if (report.githubActivity) {
    const activePRs = filterActivePRs(
      report.githubActivity.pullRequests.active
    );

    if (activePRs.length > 0) {
      const maxActivePRs = config.maxActivePRs || 3;
      const displayPRs = activePRs.slice(0, maxActivePRs);

      parts.push(`🔨 Active PRs (max ${maxActivePRs} shown)`);
      for (const pr of displayPRs) {
        parts.push(
          `<${pr.html_url}|${pr.repository} #${pr.number}> - ${pr.title}`
        );
      }

      if (activePRs.length > maxActivePRs) {
        parts.push(
          `→ View all ${activePRs.length} active PRs: ${config.baseUrl}/prs`
        );
      }
      parts.push('');
    }
  }

  // ⚠️ Urgent Review Needed (>7 days old)
  if (report.githubActivity) {
    const urgentReviews = filterUrgentReviews(report.githubActivity.reviews);

    if (urgentReviews.length > 0) {
      const maxUrgentReviews = config.maxUrgentReviews || 2;
      const displayReviews = urgentReviews.slice(0, maxUrgentReviews);

      parts.push(
        `⚠️ Urgent Review Needed (max ${maxUrgentReviews} shown, only if PRs open >7 days)`
      );

      for (const review of displayReviews) {
        const daysOpen = calculateDaysOpen(review.submitted_at);
        parts.push(
          `<${review.pull_request_url}|${review.repository} #${review.pull_request_number}> - ${review.pull_request_title} (open ${daysOpen} days)`
        );
      }

      // Group remaining reviews by repository and show links
      if (urgentReviews.length > maxUrgentReviews) {
        const repoGroups = groupByRepository(urgentReviews);
        for (const repo of Object.keys(repoGroups)) {
          const githubUrl = `https://github.com/${repo}/pulls`;
          parts.push(`→ View all pending reviews for ${repo}: ${githubUrl}`);
        }
      }
      parts.push('');
    }
  }

  // 📊 Full Report Link
  parts.push(`📊 Full report: ${config.baseUrl}/report/weekly`);

  return parts.join('\n');
}

/**
 * Sorts issues by priority criteria:
 * 1. Due date (earliest first, nulls last)
 * 2. Priority (High → Medium → Low → None)
 * 3. Most recent update (updatedAt descending)
 *
 * @param issues - Array of issues to sort
 * @returns Sorted array of issues
 */
export function sortIssuesByPriority(issues: Issue[]): Issue[] {
  return [...issues].sort((a, b) => {
    // 1. Due date (nulls last)
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    if (a.dueDate && b.dueDate) {
      const dateCompare =
        new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
      if (dateCompare !== 0) return dateCompare;
    }

    // 2. Priority (High=1, Medium=2, Low=3, None=0 treated as 4)
    const priorityOrder: Record<number, number> = { 1: 0, 2: 1, 3: 2, 0: 3 };
    const aPriority = priorityOrder[a.priority ?? 0] ?? 3;
    const bPriority = priorityOrder[b.priority ?? 0] ?? 3;
    if (aPriority !== bPriority) return aPriority - bPriority;

    // 3. Most recent update
    if (a.updatedAt && b.updatedAt) {
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    }

    return 0;
  });
}

/**
 * Formats a single priority issue with indicator and optional due date
 *
 * @param issue - Issue to format
 * @param linearOrgKey - Optional Linear org key for creating links
 * @returns Formatted issue string
 */
function formatPriorityIssue(issue: Issue, linearOrgKey?: string): string {
  const indicator =
    PRIORITY_INDICATORS[issue.priority as keyof typeof PRIORITY_INDICATORS] ||
    '';
  const prefix = indicator ? `${indicator} ` : '';

  let issueId = issue.identifier;
  if (linearOrgKey) {
    const url = `https://linear.app/${linearOrgKey}/issue/${issue.identifier}`;
    issueId = `<${url}|${issue.identifier}>`;
  }

  let line = `${prefix}${issueId} - ${issue.title}`;

  if (issue.dueDate) {
    const formattedDate = formatDueDate(issue.dueDate);
    line += ` (Due: ${formattedDate})`;
  }

  return line;
}

/**
 * Filters PRs to only those with activity in last 14 days
 *
 * @param prs - Array of pull requests
 * @returns Filtered array of active PRs
 */
export function filterActivePRs(prs: GitHubPullRequest[]): GitHubPullRequest[] {
  const fourteenDaysAgo = new Date();
  fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14);
  const cutoffTime = fourteenDaysAgo.getTime();

  return prs.filter((pr) => {
    if (pr.last_activity_at) {
      return new Date(pr.last_activity_at).getTime() >= cutoffTime;
    }
    // Fallback to created_at if last_activity_at not available
    if (pr.created_at) {
      return new Date(pr.created_at).getTime() >= cutoffTime;
    }
    // If no date info, include it (defensive)
    return true;
  });
}

/**
 * Filters reviews to only those pending for >7 days
 *
 * @param reviews - Array of code reviews
 * @returns Filtered array of urgent reviews
 */
export function filterUrgentReviews(reviews: GitHubReview[]): GitHubReview[] {
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  const cutoffTime = sevenDaysAgo.getTime();

  return reviews.filter((review) => {
    // Only include reviews that are pending (not approved/changes requested)
    // and have been open for more than 7 days
    return (
      review.state === 'COMMENTED' &&
      new Date(review.submitted_at).getTime() <= cutoffTime
    );
  });
}

/**
 * Calculates number of days a review has been open
 *
 * @param submittedAt - ISO date string when review was submitted
 * @returns Number of days open
 */
function calculateDaysOpen(submittedAt: string): number {
  const now = new Date();
  const submitted = new Date(submittedAt);
  const diffMs = now.getTime() - submitted.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  return diffDays;
}

/**
 * Groups reviews by repository
 *
 * @param reviews - Array of code reviews
 * @returns Object mapping repository names to review arrays
 */
function groupByRepository(
  reviews: GitHubReview[]
): Record<string, GitHubReview[]> {
  const groups: Record<string, GitHubReview[]> = {};

  for (const review of reviews) {
    if (!groups[review.repository]) {
      groups[review.repository] = [];
    }
    groups[review.repository].push(review);
  }

  return groups;
}

/**
 * Formats a due date string for display
 *
 * @param dueDate - ISO date string
 * @returns Formatted date string (e.g., "Dec 25")
 */
function formatDueDate(dueDate: string): string {
  const date = new Date(dueDate);
  const month = date.toLocaleDateString('en-US', { month: 'short' });
  const day = date.getDate();
  return `${month} ${day}`;
}
