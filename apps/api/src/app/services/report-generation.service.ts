/**
 * Report Generation Service
 *
 * Generates personalized weekly status reports for users.
 * Fetches Linear data, categorizes issues, applies cooldown filtering,
 * and formats the report for delivery.
 */

import { LinearClient, type LinearIssue } from '@slack-linear-rundown/linear';
import { GitHubClient } from '@slack-linear-rundown/github';
import type { User } from '@slack-linear-rundown/database';
import type {
  UserReport,
  Issue,
  SuccinctReportConfig,
} from '@slack-linear-rundown/slack';
import { formatSuccinctReport } from '@slack-linear-rundown/slack';
import * as IssueSyncService from './issue-sync.service.js';
import * as GitHubSyncService from './github-sync.service.js';
import * as CorrelationService from './linear-github-correlation.service.js';
import * as SyncStatusService from './sync-status.service.js';
import * as GitHubTokenService from './github-token.service.js';
import { ProgressEmitter } from './report-progress.service.js';
import { logger } from '../utils/logger.js';
import { environment } from '../../environment/environment.js';

/**
 * Result of report generation with metadata.
 */
export interface ReportResult {
  reportText: string;
  issuesCount: number;
  periodStart: Date;
  periodEnd: Date;
}

/**
 * Generate a complete report for a user.
 * Main entry point that orchestrates the entire report generation process.
 *
 * @param user - Database user record
 * @param linearClient - Initialized Linear client
 * @param options - Optional configuration (encryptionKey, GitHub tokens/app credentials)
 * @returns Promise<ReportResult> - Formatted report and metadata
 */
export async function generateReportForUser(
  user: User,
  linearClient: LinearClient,
  options?: {
    encryptionKey?: string;
    sharedGitHubToken?: string;
    githubAppId?: string;
    githubAppPrivateKeyPath?: string;
    progressEmitter?: ProgressEmitter;
    skipGitHubCache?: boolean;
  }
): Promise<ReportResult> {
  logger.info(`Generating report for user ${user.id} (${user.email})`);

  const progress = options?.progressEmitter;

  try {
    progress?.emit('init', 'Initializing clients and configuration...');

    if (!user.linear_user_id) {
      throw new Error(
        `User ${user.email} does not have a Linear user ID mapped`
      );
    }

    // Get GitHub client configuration (user token, app installation, or shared token)
    let githubClient: GitHubClient | undefined;
    const githubConfig = await GitHubTokenService.getGitHubClientConfig(user, {
      encryptionKey: options?.encryptionKey,
      sharedGitHubToken: options?.sharedGitHubToken,
      githubAppId: options?.githubAppId,
      githubAppPrivateKeyPath: options?.githubAppPrivateKeyPath,
    });

    if (githubConfig) {
      githubClient = new GitHubClient(githubConfig);
      logger.info(`GitHub client initialized for user ${user.id}`);
    }

    // Calculate date range (last 7 days for categorization, last month for API query)
    const now = new Date();
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(now.getDate() - 7);
    const oneMonthAgo = new Date(now);
    oneMonthAgo.setDate(now.getDate() - 30);

    // Get organization info for URL construction
    const currentUser = await linearClient.getCurrentUser();
    const orgUrlKey = currentUser.organization?.urlKey;

    progress?.emit('linear', 'Fetching Linear issues...');

    // Fetch Linear data for this specific user
    const issues = await fetchLinearDataForUser(
      linearClient,
      user.linear_user_id,
      oneMonthAgo
    );

    // Use all issues without cooldown filtering
    const filteredIssues = issues;

    // Categorize issues by recent activity
    const categorizedIssues = categorizeIssues(filteredIssues, sevenDaysAgo);

    progress?.emit('linear-sync', 'Syncing Linear issues to database...');

    // Sync Linear issues to database for user app
    try {
      await SyncStatusService.withSyncTracking(
        'linear_issues',
        async () => {
          await IssueSyncService.syncIssuesToDatabase(categorizedIssues, {
            userId: user.id!,
            reportPeriodStart: sevenDaysAgo.toISOString().split('T')[0],
            reportPeriodEnd: now.toISOString().split('T')[0],
            snapshotDate: now,
          });
          logger.info(`Synced Linear issues to database for user ${user.id}`);
          return { issuesCount: issues.length };
        },
        (result) => ({ itemsProcessed: result.issuesCount })
      );
    } catch (syncError) {
      // Log the error but don't fail the report generation
      logger.error(
        `Failed to sync Linear issues to database for user ${user.id}`,
        {
          error:
            syncError instanceof Error ? syncError.message : 'Unknown error',
        }
      );
    }

    let username = user.github_username;
    let categorizedGitHub: GitHubSyncService.CategorizedGitHubData | undefined;

    // Sync GitHub data to database (if GitHub client is available)
    if (githubClient && username) {
      // Check if we have recently synced GitHub data (within last hour)
      const githubSyncStatus = await SyncStatusService.getSyncStatus(
        'github_data'
      );
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      const hasRecentSync =
        !options?.skipGitHubCache &&
        githubSyncStatus?.lastSuccessAt &&
        new Date(githubSyncStatus.lastSuccessAt) > oneHourAgo;

      if (hasRecentSync) {
        logger.info(
          `Using cached GitHub data from ${githubSyncStatus.lastSuccessAt} for user ${user.id}`
        );
        progress?.emit('github', 'Using cached GitHub data...');

        // Load cached data from database
        try {
          const [
            completedPRs,
            activePRs,
            completedIssues,
            activeIssues,
            reviews,
          ] = await Promise.all([
            GitHubSyncService.getUserPullRequestsByCategory(
              user.id!,
              'completed_pr'
            ),
            GitHubSyncService.getUserPullRequestsByCategory(
              user.id!,
              'active_pr'
            ),
            GitHubSyncService.getUserIssuesByCategory(
              user.id!,
              'completed_issue'
            ),
            GitHubSyncService.getUserIssuesByCategory(user.id!, 'active_issue'),
            GitHubSyncService.getUserReviews(user.id!),
          ]);

          // Transform database models to API types by extracting plain values
          categorizedGitHub = {
            completedPRs: completedPRs.map((pr) =>
              pr.get({ plain: true })
            ) as any,
            activePRs: activePRs.map((pr) => pr.get({ plain: true })) as any,
            completedIssues: completedIssues.map((issue) =>
              issue.get({ plain: true })
            ) as any,
            activeIssues: activeIssues.map((issue) =>
              issue.get({ plain: true })
            ) as any,
            reviews: reviews.map((review) =>
              GitHubSyncService.transformReviewToAPIFormat(review)
            ) as any,
            repositories: [], // Repositories are not categorized in snapshots
          };

          logger.info(
            `Loaded cached GitHub data for user ${user.github_username}`,
            {
              completedPRs: categorizedGitHub.completedPRs.length,
              activePRs: categorizedGitHub.activePRs.length,
              completedIssues: categorizedGitHub.completedIssues.length,
              activeIssues: categorizedGitHub.activeIssues.length,
              reviews: categorizedGitHub.reviews.length,
            }
          );
        } catch (error) {
          logger.error(
            'Failed to load cached GitHub data, will skip GitHub section',
            { userId: user.id, error }
          );
          categorizedGitHub = undefined;
        }
      } else {
        progress?.emit('github', 'Fetching GitHub activity...');

        try {
          await SyncStatusService.withSyncTracking(
            'github_data',
            async () => {
              logger.info(
                `Fetching GitHub data for user ${user.github_username}`
              );

              // Fetch GitHub activity with progress updates
              const githubActivity = await githubClient.getUserActivity(
                username,
                sevenDaysAgo,
                now,
                (message: string) => progress?.emit('github', message)
              );

              // Categorize GitHub data
              categorizedGitHub = {
                completedPRs: githubActivity.pullRequests.merged,
                activePRs: githubActivity.pullRequests.active,
                completedIssues: githubActivity.issues.closed,
                activeIssues: githubActivity.issues.active,
                reviews: githubActivity.reviews,
                repositories: githubActivity.repositories,
              };

              logger.info(`GitHub activity for user ${user.github_username}`, {
                completedPRs: categorizedGitHub.completedPRs.length,
                activePRs: categorizedGitHub.activePRs.length,
                completedIssues: categorizedGitHub.completedIssues.length,
                activeIssues: categorizedGitHub.activeIssues.length,
                reviews: categorizedGitHub.reviews.length,
              });

              progress?.emit(
                'github-sync',
                'Syncing GitHub data to database...'
              );

              // Sync GitHub data to database
              await GitHubSyncService.syncGitHubDataToDatabase(
                categorizedGitHub,
                {
                  userId: user.id!,
                  reportPeriodStart: sevenDaysAgo.toISOString().split('T')[0],
                  reportPeriodEnd: now.toISOString().split('T')[0],
                  snapshotDate: now,
                }
              );

              // Run correlation to link GitHub PRs/issues with Linear issues
              const prsWithIds = categorizedGitHub.completedPRs
                .concat(categorizedGitHub.activePRs)
                .map((pr) => ({
                  githubPR: pr,
                  dbId: 0, // Will be looked up by correlation service
                }));

              const issuesWithIds = categorizedGitHub.completedIssues
                .concat(categorizedGitHub.activeIssues)
                .map((issue) => ({
                  githubIssue: issue,
                  dbId: 0, // Will be looked up by correlation service
                }));

              progress?.emit(
                'correlate',
                'Correlating GitHub work with Linear issues...'
              );

              // Note: Correlation will look up the database IDs internally
              const correlationResult = await CorrelationService.correlateBatch(
                {
                  prs: prsWithIds,
                  issues: issuesWithIds,
                }
              );

              logger.info(
                `Correlated GitHub work with Linear issues for user ${user.id}`,
                {
                  totalMatches: correlationResult.totalMatches,
                  createdLinks: correlationResult.createdLinks,
                }
              );

              return {
                prsCount:
                  categorizedGitHub.completedPRs.length +
                  categorizedGitHub.activePRs.length,
                issuesCount:
                  categorizedGitHub.completedIssues.length +
                  categorizedGitHub.activeIssues.length,
                reviewsCount: categorizedGitHub.reviews.length,
                correlatedLinks: correlationResult.createdLinks,
              };
            },
            (result) => ({
              itemsProcessed:
                result.prsCount + result.issuesCount + result.reviewsCount,
              correlatedLinks: result.correlatedLinks,
            })
          );
        } catch (githubError) {
          // Log the error but don't fail the report generation
          logger.error(`Failed to sync GitHub data for user ${user.id}`, {
            error:
              githubError instanceof Error
                ? githubError.message
                : 'Unknown error',
            githubUsername: user.github_username,
          });
        }
      }
    } else {
      if (!githubClient) {
        logger.info(
          `GitHub client not available, skipping GitHub sync for user ${user.id}`
        );
      } else if (!user.github_username) {
        logger.info(
          `User ${user.id} does not have a GitHub username mapped, skipping GitHub sync`
        );
      }
    }

    progress?.emit('format', 'Formatting report...');

    // Format the report
    const reportText = formatReport(
      user,
      categorizedIssues,
      sevenDaysAgo,
      now,
      orgUrlKey,
      categorizedGitHub
    );

    const totalIssues =
      categorizedIssues.recentlyCompleted.length +
      categorizedIssues.recentlyStarted.length +
      categorizedIssues.recentlyUpdated.length +
      categorizedIssues.otherOpenIssues.length;

    logger.info(`Generated report for user ${user.id}: ${totalIssues} issues`);

    return {
      reportText,
      issuesCount: totalIssues,
      periodStart: sevenDaysAgo,
      periodEnd: now,
    };
  } catch (error) {
    logger.error(`Failed to generate report for user ${user.id}`, {
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined,
      userId: user.id,
      email: user.email,
    });
    throw error;
  }
}

/**
 * Fetch Linear data for a specific user.
 * Retrieves ALL open issues + recently closed issues (updated in past month)
 * that are assigned to the specified user.
 *
 * @param linearClient - Initialized Linear client
 * @param linearUserId - Linear user ID to fetch issues for
 * @param oneMonthAgo - Date representing one month ago
 * @returns Promise<LinearIssue[]> - Array of issues
 */
export async function fetchLinearDataForUser(
  linearClient: LinearClient,
  linearUserId: string,
  oneMonthAgo: Date
): Promise<LinearIssue[]> {
  try {
    const issues = await linearClient.getIssuesForUser(
      linearUserId,
      oneMonthAgo
    );
    logger.info(
      `Fetched ${issues.length} issues from Linear for user ${linearUserId}`
    );
    return issues;
  } catch (error) {
    logger.error('Failed to fetch Linear data for user', {
      linearUserId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    throw error;
  }
}

/**
 * Fetch Linear data for a user.
 * Retrieves ALL open issues + recently closed issues (updated in past month).
 *
 * @deprecated Use fetchLinearDataForUser instead for user-specific issues
 * @param linearClient - Initialized Linear client
 * @param oneMonthAgo - Date representing one month ago
 * @returns Promise<LinearIssue[]> - Array of issues
 */
export async function fetchLinearData(
  linearClient: LinearClient,
  oneMonthAgo: Date
): Promise<LinearIssue[]> {
  try {
    const issues = await linearClient.getAllAssignedIssues(oneMonthAgo);
    logger.info(`Fetched ${issues.length} issues from Linear`);
    return issues;
  } catch (error) {
    logger.error('Failed to fetch Linear data', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    throw error;
  }
}

/**
 * Categorized issues by activity type.
 */
interface CategorizedIssues {
  recentlyCompleted: LinearIssue[];
  recentlyStarted: LinearIssue[];
  recentlyUpdated: LinearIssue[];
  otherOpenIssues: LinearIssue[];
}

/**
 * Categorize issues into 4 buckets based on recent activity.
 *
 * CRITICAL LOGIC:
 * 1. recentlyCompleted: Closed in last 7 days
 * 2. recentlyStarted: Created in last 7 days (and still open)
 * 3. recentlyUpdated: Updated in last 7 days (but not in other categories)
 * 4. otherOpenIssues: All other open issues not in above categories
 *
 * @param issues - Array of Linear issues
 * @param periodStart - Start of the recent period (7 days ago)
 * @returns Categorized issues
 */
export function categorizeIssues(
  issues: LinearIssue[],
  periodStart: Date
): CategorizedIssues {
  const recentlyCompleted: LinearIssue[] = [];
  const recentlyStarted: LinearIssue[] = [];
  const recentlyUpdated: LinearIssue[] = [];
  const otherOpenIssues: LinearIssue[] = [];

  const periodStartTime = periodStart.getTime();

  for (const issue of issues) {
    const completedAt = issue.completedAt
      ? new Date(issue.completedAt).getTime()
      : null;
    const createdAt = new Date(issue.createdAt).getTime();
    const updatedAt = new Date(issue.updatedAt).getTime();
    const isOpen =
      issue.state.type !== 'completed' && issue.state.type !== 'canceled';

    // 1. Recently completed (closed in last 7 days)
    if (completedAt && completedAt >= periodStartTime) {
      recentlyCompleted.push(issue);
      continue;
    }

    // 2. Recently started (created in last 7 days and still open)
    if (isOpen && createdAt >= periodStartTime) {
      recentlyStarted.push(issue);
      continue;
    }

    // 3. Recently updated (updated in last 7 days but not completed or started)
    if (isOpen && updatedAt >= periodStartTime) {
      recentlyUpdated.push(issue);
      continue;
    }

    // 4. Other open issues (not recently touched but still assigned)
    if (isOpen) {
      otherOpenIssues.push(issue);
    }
  }

  logger.info('Categorized issues', {
    recentlyCompleted: recentlyCompleted.length,
    recentlyStarted: recentlyStarted.length,
    recentlyUpdated: recentlyUpdated.length,
    otherOpenIssues: otherOpenIssues.length,
  });

  return {
    recentlyCompleted,
    recentlyStarted,
    recentlyUpdated,
    otherOpenIssues,
  };
}

/**
 * Format the report using the succinct formatter.
 *
 * @param user - Database user record
 * @param categorizedIssues - Issues categorized by activity
 * @param periodStart - Start of report period
 * @param periodEnd - End of report period
 * @param orgUrlKey - Organization URL key from Linear
 * @param githubData - Optional GitHub activity data
 * @returns Formatted report text
 */
function formatReport(
  user: User,
  categorizedIssues: CategorizedIssues,
  periodStart: Date,
  periodEnd: Date,
  orgUrlKey?: string,
  githubData?: GitHubSyncService.CategorizedGitHubData
): string {
  // Convert LinearIssue to Slack Issue format
  const mapToSlackIssue = (issue: LinearIssue): Issue => ({
    identifier: issue.identifier,
    title: issue.title,
    projectName: issue.project?.name,
    state: issue.state.name,
    priority: issue.priority,
    estimate: issue.estimate,
    dueDate: issue.dueDate,
    updatedAt: issue.updatedAt,
  });

  // Build UserReport for formatter
  const report: UserReport = {
    userName: user.slack_real_name || user.linear_name || user.email,
    issuesCompleted: categorizedIssues.recentlyCompleted.map(mapToSlackIssue),
    issuesInProgress: categorizedIssues.recentlyStarted.map(mapToSlackIssue),
    issuesUpdated: categorizedIssues.recentlyUpdated.map(mapToSlackIssue),
    otherOpenIssues: categorizedIssues.otherOpenIssues.map(mapToSlackIssue),
    reportPeriodStart: periodStart,
    reportPeriodEnd: periodEnd,
    linearOrgUrlKey: orgUrlKey,
    linearUserId: user.linear_user_id ?? undefined,
    githubActivity: githubData ? mapToGitHubActivity(githubData) : undefined,
  };

  // Configure succinct formatter
  const config: SuccinctReportConfig = {
    baseUrl: new URL('/wins', environment.API_URL).toString(),
    linearOrgKey: orgUrlKey,
    maxPriorities: 5,
    maxActivePRs: 3,
    maxUrgentReviews: 2,
  };

  return formatSuccinctReport(report, config);
}

/**
 * Converts GitHub data from service format to Slack report format.
 *
 * @param githubData - Categorized GitHub data from sync service
 * @returns GitHub activity in Slack report format
 */
function mapToGitHubActivity(
  githubData: GitHubSyncService.CategorizedGitHubData
): import('@slack-linear-rundown/slack').GitHubActivity {
  // Helper to convert GitHub PR to Slack PR format
  const mapPR = (
    pr: import('@slack-linear-rundown/github').GitHubPullRequest
  ): import('@slack-linear-rundown/slack').GitHubPullRequest => ({
    number: pr.number,
    title: pr.title,
    html_url: pr.html_url,
    repository: pr.repository?.full_name || 'unknown',
    merged_at: pr.merged_at,
    additions: pr.additions,
    deletions: pr.deletions,
    changed_files: pr.changed_files,
    last_activity_at: pr.updated_at, // GitHub's updated_at reflects last activity
    created_at: pr.created_at,
  });

  // Helper to convert GitHub issue to Slack issue format
  const mapIssue = (
    issue: import('@slack-linear-rundown/github').GitHubIssue
  ): import('@slack-linear-rundown/slack').GitHubIssue => ({
    number: issue.number,
    title: issue.title,
    html_url: issue.html_url,
    repository: issue.repository?.full_name || 'unknown',
    closed_at: issue.closed_at,
    state_reason: issue.state_reason,
  });

  // Helper to convert GitHub review to Slack review format
  const mapReview = (
    review: import('@slack-linear-rundown/github').GitHubReview
  ): import('@slack-linear-rundown/slack').GitHubReview => {
    return {
      pull_request_url: review.html_url,
      pull_request_number: review.pull_request_number || 0,
      pull_request_title: review.pull_request_title || '',
      repository: review.repository || 'unknown',
      state: review.state as 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED',
      submitted_at: review.submitted_at,
    };
  };

  return {
    username: '', // Not needed for display
    pullRequests: {
      merged: githubData.completedPRs.map(mapPR),
      active: githubData.activePRs.map(mapPR),
    },
    issues: {
      closed: githubData.completedIssues.map(mapIssue),
      active: githubData.activeIssues.map(mapIssue),
    },
    reviews: githubData.reviews.map(mapReview),
  };
}
