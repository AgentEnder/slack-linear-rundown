/**
 * User API Routes
 *
 * Routes for the user-facing app to fetch issues and filter options.
 */

import { Router } from 'express';
import { requireJWTAuth } from '../middleware/jwt-auth';
import * as IssueSyncService from '../services/issue-sync.service';
import { logger } from '../utils/logger';
import { revokeGitHubToken, decrypt, type GitHubOAuthConfig } from '@slack-linear-rundown/auth';
import {
  GitHubPullRequest,
  Repository,
  UserGitHubSnapshot,
  IssueGitHubLink,
  Issue,
} from '@slack-linear-rundown/database';

const router = Router();

/**
 * GET /api/user/issues/:category
 * Get user's issues by category (completed, started, updated, open)
 */
router.get('/user/issues/:category', requireJWTAuth, async (req, res) => {
  try {
    const { category } = req.params;
    const userId = req.userId!;

    // Validate category
    const validCategories = ['completed', 'started', 'updated', 'open'];
    if (!validCategories.includes(category)) {
      res.status(400).json({
        error: 'Invalid category',
        message: `Category must be one of: ${validCategories.join(', ')}`,
      });
      return;
    }

    // Parse filters from query params
    const filters: any = {};

    if (req.query.projectId) {
      filters.projectId = String(req.query.projectId);
    }

    if (req.query.teamId) {
      filters.teamId = String(req.query.teamId);
    }

    if (req.query.priority !== undefined) {
      filters.priority = Number(req.query.priority);
    }

    if (req.query.stateType) {
      filters.stateType = String(req.query.stateType);
    }

    if (req.query.search) {
      filters.search = String(req.query.search);
    }

    // Fetch issues
    const issues = await IssueSyncService.getUserIssuesByCategory(
      userId,
      category,
      filters
    );

    logger.info('Fetched user issues', {
      userId,
      category,
      count: issues.length,
      filters,
    });

    res.json({
      issues,
      count: issues.length,
      category,
      filters,
    });
  } catch (error) {
    logger.error('Failed to fetch user issues', {
      error: error instanceof Error ? error.message : 'Unknown error',
      userId: req.userId,
      category: req.params.category,
    });

    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Failed to fetch issues.',
    });
  }
});

/**
 * GET /api/user/filter-options
 * Get available filter options (projects, teams) for the user
 */
router.get('/user/filter-options', requireJWTAuth, async (req, res) => {
  try {
    const userId = req.userId!;

    const filterOptions = await IssueSyncService.getUserFilterOptions(userId);

    logger.info('Fetched user filter options', {
      userId,
      projectCount: filterOptions.projects.length,
      teamCount: filterOptions.teams.length,
    });

    res.json(filterOptions);
  } catch (error) {
    logger.error('Failed to fetch user filter options', {
      error: error instanceof Error ? error.message : 'Unknown error',
      userId: req.userId,
    });

    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Failed to fetch filter options.',
    });
  }
});

/**
 * GET /api/user/me
 * Get current user info
 */
router.get('/user/me', requireJWTAuth, async (req, res) => {
  try {
    const user = req.user!;

    res.json({
      id: user.id,
      email: user.email,
      name: user.slack_real_name || user.linear_name || user.email,
      linearUserId: user.linear_user_id,
      slackUserId: user.slack_user_id,
      githubUsername: user.github_username,
      githubConnected: !!user.github_connected_at,
      githubConnectedAt: user.github_connected_at,
    });
  } catch (error) {
    logger.error('Failed to fetch current user', {
      error: error instanceof Error ? error.message : 'Unknown error',
      userId: req.userId,
    });

    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Failed to fetch user info.',
    });
  }
});

/**
 * GET /api/user/github/status
 * Check GitHub connection status for current user
 */
router.get('/user/github/status', requireJWTAuth, async (req, res) => {
  try {
    const user = req.user!;

    const isConnected = !!user.github_connected_at;
    const hasValidToken = user.github_access_token &&
      (!user.github_token_expires_at || new Date() < user.github_token_expires_at);

    res.json({
      connected: isConnected,
      username: user.github_username,
      userId: user.github_user_id,
      connectedAt: user.github_connected_at,
      scopes: user.github_scopes?.split(' ') || [],
      tokenValid: hasValidToken,
      tokenExpiresAt: user.github_token_expires_at,
    });
  } catch (error) {
    logger.error('Failed to fetch GitHub status', {
      error: error instanceof Error ? error.message : 'Unknown error',
      userId: req.userId,
    });

    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Failed to fetch GitHub status.',
    });
  }
});

/**
 * POST /api/user/github/disconnect
 * Disconnect GitHub account for current user
 *
 * This revokes the OAuth token on GitHub's side, forcing the user
 * to re-authorize the app on next connection.
 */
router.post('/user/github/disconnect', requireJWTAuth, async (req, res) => {
  try {
    const user = req.user!;

    // Revoke token on GitHub's side if we have one
    if (user.github_access_token) {
      try {
        const encryptionKey = process.env.ENCRYPTION_KEY;
        if (!encryptionKey) {
          throw new Error('ENCRYPTION_KEY not configured');
        }

        // Decrypt the access token
        const accessToken = decrypt(user.github_access_token, encryptionKey);

        // Get OAuth config
        const githubOAuthConfig: GitHubOAuthConfig = {
          clientId: process.env.GITHUB_APP_CLIENT_ID!,
          clientSecret: process.env.GITHUB_APP_CLIENT_SECRET!,
          redirectUri: process.env.GITHUB_OAUTH_REDIRECT_URI || `${process.env.API_URL}/auth/github/callback`,
        };

        // Revoke the token on GitHub
        await revokeGitHubToken(accessToken, githubOAuthConfig);

        logger.info('GitHub token revoked on GitHub side', {
          userId: user.id,
          githubUsername: user.github_username,
        });
      } catch (revokeError) {
        // Log the error but continue with local cleanup
        // Token might already be revoked or expired
        logger.warn('Failed to revoke GitHub token (continuing with local cleanup)', {
          userId: user.id,
          githubUsername: user.github_username,
          error: revokeError instanceof Error ? revokeError.message : 'Unknown error',
        });
      }
    }

    // Clear all GitHub-related fields
    user.github_access_token = null;
    user.github_refresh_token = null;
    user.github_token_expires_at = null;
    user.github_connected_at = null;
    user.github_scopes = null;
    // Keep github_username and github_user_id for historical data

    await user.save();

    logger.info('GitHub account disconnected', {
      userId: user.id,
      githubUsername: user.github_username,
    });

    res.json({
      success: true,
      message: 'GitHub account disconnected successfully',
    });
  } catch (error) {
    logger.error('Failed to disconnect GitHub', {
      error: error instanceof Error ? error.message : 'Unknown error',
      userId: req.userId,
    });

    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Failed to disconnect GitHub account.',
    });
  }
});

/**
 * GET /api/user/github/prs
 * Get user's GitHub pull requests organized by category
 */
router.get('/user/github/prs', requireJWTAuth, async (req, res) => {
  try {
    const userId = req.userId!;

    // Get the latest snapshot date for this user
    const latestSnapshot = await UserGitHubSnapshot.findOne({
      where: { user_id: userId },
      order: [['snapshot_date', 'DESC']],
    });

    if (!latestSnapshot) {
      res.json({
        activePRs: [],
        mergedPRs: [],
        stalePRs: [],
      });
      return;
    }

    // Fetch PRs with repository information
    const activePRSnapshots = await UserGitHubSnapshot.findAll({
      where: {
        user_id: userId,
        category: 'active_pr',
        snapshot_date: latestSnapshot.snapshot_date,
      },
      include: [
        {
          model: GitHubPullRequest,
          as: 'pull_request',
          required: true,
          include: [
            {
              model: Repository,
              as: 'repository',
              required: true,
            },
            {
              model: IssueGitHubLink,
              as: 'linked_issues',
              required: false,
              include: [
                {
                  model: Issue,
                  as: 'linear_issue',
                  required: false,
                },
              ],
            },
          ],
        },
      ],
    });

    const mergedPRSnapshots = await UserGitHubSnapshot.findAll({
      where: {
        user_id: userId,
        category: 'completed_pr',
        snapshot_date: latestSnapshot.snapshot_date,
      },
      include: [
        {
          model: GitHubPullRequest,
          as: 'pull_request',
          required: true,
          include: [
            {
              model: Repository,
              as: 'repository',
              required: true,
            },
            {
              model: IssueGitHubLink,
              as: 'linked_issues',
              required: false,
              include: [
                {
                  model: Issue,
                  as: 'linear_issue',
                  required: false,
                },
              ],
            },
          ],
        },
      ],
    });

    // Helper to map PR to response format
    const mapPR = (snapshot: UserGitHubSnapshot) => {
      const pr = snapshot.pull_request!;
      const repo = pr.repository!;
      const linkedIssueLink = pr.linked_issues?.[0];
      const linkedIssue = linkedIssueLink?.linear_issue;

      return {
        id: pr.id,
        number: pr.number,
        title: pr.title,
        url: `https://github.com/${repo.owner}/${repo.name}/pull/${pr.number}`,
        state: pr.state,
        created_at: pr.created_at.toISOString(),
        updated_at: pr.updated_at.toISOString(),
        merged_at: pr.merged_at?.toISOString(),
        closed_at: pr.closed_at?.toISOString(),
        last_activity_at: pr.last_activity_at?.toISOString(),
        repo_name: repo.name,
        repo_owner: repo.owner,
        additions: pr.additions,
        deletions: pr.deletions,
        changed_files: pr.changed_files,
        is_draft: pr.is_draft,
        linear_issue_id: linkedIssue?.linear_id,
        linear_issue_identifier: linkedIssue?.identifier,
      };
    };

    const activePRs = activePRSnapshots.map(mapPR);
    const mergedPRs = mergedPRSnapshots.map(mapPR);

    // Calculate stale PRs (active PRs with no activity in 14+ days)
    const now = new Date();
    const twoWeeksAgo = new Date(now);
    twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);

    const stalePRs = activePRs.filter((pr) => {
      const lastActivity = new Date(pr.last_activity_at || pr.updated_at);
      return lastActivity < twoWeeksAgo;
    });

    const recentActivePRs = activePRs.filter((pr) => {
      const lastActivity = new Date(pr.last_activity_at || pr.updated_at);
      return lastActivity >= twoWeeksAgo;
    });

    logger.info('Fetched user GitHub PRs', {
      userId,
      activeCount: recentActivePRs.length,
      mergedCount: mergedPRs.length,
      staleCount: stalePRs.length,
    });

    res.json({
      activePRs: recentActivePRs,
      mergedPRs,
      stalePRs,
    });
  } catch (error) {
    logger.error('Failed to fetch user GitHub PRs', {
      error: error instanceof Error ? error.message : 'Unknown error',
      userId: req.userId,
    });

    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Failed to fetch GitHub PRs.',
    });
  }
});

export { router as userRouter };
