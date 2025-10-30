/**
 * GitHub GraphQL Client
 *
 * Provides efficient data fetching using GitHub's GraphQL API (v4).
 * GraphQL API offers:
 * - Higher rate limits: 5,000 points/hour vs 5,000 requests/hour (REST)
 * - More efficient: Fetch exactly what you need in 1-3 queries vs 75+ REST calls
 * - Better pagination: Cursor-based instead of offset-based
 */

import { graphql } from '@octokit/graphql';
import { GraphqlResponseError } from '@octokit/graphql';
import {
  USER_ACTIVITY_QUERY,
  USER_REVIEWS_QUERY,
  USER_PRS_SEARCH_QUERY,
  USER_ISSUES_SEARCH_QUERY,
  RATE_LIMIT_QUERY,
} from './graphql-queries.js';
import type {
  GitHubPullRequest,
  GitHubIssue,
  GitHubReview,
  GitHubRepository,
  GitHubUserActivity,
} from './types.js';

interface GraphQLRateLimitInfo {
  limit: number;
  remaining: number;
  resetAt: string;
  cost: number;
  nodeCount: number;
}

interface GraphQLClientOptions {
  token: string;
  baseUrl?: string;
}

export class GitHubGraphQLClient {
  private client: typeof graphql;
  private rateLimitInfo: GraphQLRateLimitInfo | null = null;

  constructor(options: GraphQLClientOptions) {
    this.client = graphql.defaults({
      headers: {
        authorization: `token ${options.token}`,
      },
      ...(options.baseUrl && { baseUrl: options.baseUrl }),
    });
  }

  /**
   * Get current rate limit information
   */
  public getRateLimitInfo(): GraphQLRateLimitInfo | null {
    return this.rateLimitInfo;
  }

  /**
   * Fetch and update rate limit information
   */
  async fetchRateLimitInfo(): Promise<GraphQLRateLimitInfo> {
    try {
      const response = await this.client<{ rateLimit: GraphQLRateLimitInfo }>(
        RATE_LIMIT_QUERY
      );

      this.rateLimitInfo = response.rateLimit;

      // Log rate limit info
      console.log(
        `GitHub GraphQL API rate limit: ${this.rateLimitInfo.remaining}/${this.rateLimitInfo.limit} points remaining ` +
          `(last query cost: ${this.rateLimitInfo.cost} points, resets at ${this.rateLimitInfo.resetAt})`
      );

      // Warn if getting low on points
      if (this.rateLimitInfo.remaining < 500) {
        console.warn(
          `GitHub GraphQL API rate limit warning: Only ${this.rateLimitInfo.remaining} points remaining. ` +
            `Resets at ${this.rateLimitInfo.resetAt}`
        );
      }

      return this.rateLimitInfo;
    } catch (error) {
      console.error('Failed to fetch rate limit info:', error);
      throw error;
    }
  }

  /**
   * Extract rate limit info from GraphQL response headers
   */
  private extractRateLimitFromHeaders(error: unknown): void {
    if (error instanceof GraphqlResponseError) {
      const headers = error.headers;
      if (headers) {
        // GraphQL API uses different header names than REST
        const limit = headers['x-ratelimit-limit'];
        const remaining = headers['x-ratelimit-remaining'];
        const reset = headers['x-ratelimit-reset'];

        if (limit && remaining && reset) {
          this.rateLimitInfo = {
            limit: parseInt(limit as string, 10),
            remaining: parseInt(remaining as string, 10),
            resetAt: new Date(
              parseInt(reset as string, 10) * 1000
            ).toISOString(),
            cost: 0, // Not available in headers
            nodeCount: 0,
          };

          console.log(
            `GitHub GraphQL API rate limit (from error): ${this.rateLimitInfo.remaining}/${this.rateLimitInfo.limit} points remaining`
          );
        }
      }
    }
  }

  /**
   * Retry a GraphQL request with exponential backoff
   */
  private async retryRequest<T>(
    operation: () => Promise<T>,
    maxRetries = 3
  ): Promise<T> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await operation();
      } catch (error: any) {
        lastError = error as Error;

        // Don't retry on client errors (4xx except 429)
        if (error.status && error.status >= 400 && error.status < 500 && error.status !== 429) {
          throw error;
        }

        // Don't retry on last attempt
        if (attempt === maxRetries) {
          break;
        }

        // Calculate exponential backoff: 1s, 2s, 4s
        const delay = Math.pow(2, attempt) * 1000;
        console.log(
          `GraphQL request failed (attempt ${attempt + 1}/${maxRetries + 1}), retrying in ${delay}ms...`,
          { status: error.status, message: error.message }
        );

        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }

    throw lastError;
  }

  /**
   * Get comprehensive user activity
   *
   * Replaces ~75+ REST API calls with 1-3 GraphQL queries.
   * Estimated cost: 100-300 points (vs 75+ requests in REST)
   */
  async getUserActivity(
    username: string,
    since?: Date,
    until?: Date,
    onProgress?: (message: string) => void
  ): Promise<GitHubUserActivity> {
    const sinceDate = since || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const untilDate = until || new Date();

    try {
      onProgress?.('Fetching authored PRs and issues...');

      // Fetch main user activity with retry logic
      const response = await this.retryRequest(() => this.client<{
        user: {
          login: string;
          id: string;
          databaseId: number;
          pullRequests: {
            nodes: any[];
            pageInfo: { hasNextPage: boolean; endCursor: string | null };
          };
          issues: {
            nodes: any[];
            pageInfo: { hasNextPage: boolean; endCursor: string | null };
          };
          repositoriesContributedTo: {
            nodes: any[];
            pageInfo: { hasNextPage: boolean; endCursor: string | null };
          };
        };
      }>(USER_ACTIVITY_QUERY, {
        username,
      }));

      // Fetch rate limit info after the query to see the cost
      await this.fetchRateLimitInfo();

      // Check if user exists in response
      if (!response.user) {
        throw new Error(
          `GitHub user '${username}' not found or query returned no data. ` +
          `Response: ${JSON.stringify(response)}`
        );
      }

      // Transform GraphQL response to our types
      const authoredPRs = this.transformPullRequests(
        response.user.pullRequests.nodes
      );
      const authoredIssues = this.transformIssues(response.user.issues.nodes);
      const repositories = this.transformRepositories(
        response.user.repositoriesContributedTo.nodes
      );

      onProgress?.('Searching for PRs from private repos...');

      // Fetch PRs authored by user via search (includes private org repos)
      const searchPRs = await this.searchUserPullRequests(username, sinceDate);

      console.log(
        `Fetched PRs for ${username}: ${authoredPRs.length} from profile, ${searchPRs.length} from search`
      );

      onProgress?.('Searching for assigned/mentioned issues...');

      // Fetch issues where user is involved (including assigned, mentioned)
      const involvedIssues = await this.searchUserIssues(username, sinceDate);

      console.log(
        `Fetched issues for ${username}: ${authoredIssues.length} authored, ${involvedIssues.length} involved`
      );

      // Merge and deduplicate PRs (using id as unique key)
      // Both sources should only contain PRs authored by the user
      const prMap = new Map<number, GitHubPullRequest>();

      // Add PRs from profile first
      for (const pr of authoredPRs) {
        prMap.set(pr.id, pr);
      }

      // Add PRs from search (may include authored PRs from private org repos)
      let newPRsFromSearch = 0;
      for (const pr of searchPRs) {
        if (!prMap.has(pr.id)) {
          prMap.set(pr.id, pr);
          newPRsFromSearch++;
        }
      }

      // Convert back to array
      const pullRequests = Array.from(prMap.values());

      console.log(
        `Total PRs for ${username}: ${pullRequests.length} (${newPRsFromSearch} additional from search)`
      );

      // Merge and deduplicate issues (using id as unique key)
      const issueMap = new Map<number, GitHubIssue>();

      // Add authored issues first
      for (const issue of authoredIssues) {
        issueMap.set(issue.id, issue);
      }

      // Add involved issues (may include assigned/mentioned issues from private org repos)
      let newIssuesFromSearch = 0;
      for (const issue of involvedIssues) {
        if (!issueMap.has(issue.id)) {
          issueMap.set(issue.id, issue);
          newIssuesFromSearch++;
        }
      }

      // Convert back to array
      const issues = Array.from(issueMap.values());

      console.log(
        `Total issues for ${username}: ${issues.length} (${newIssuesFromSearch} additional from search)`
      );

      onProgress?.('Fetching PR reviews...');

      // Fetch reviews separately (GraphQL doesn't have direct "reviews by user" query)
      const reviews = await this.getUserReviews(username, sinceDate);

      onProgress?.('Categorizing GitHub activity...');

      // Categorize data by date
      const mergedPRs = pullRequests.filter(
        (pr) =>
          pr.merged_at &&
          new Date(pr.merged_at) >= sinceDate &&
          new Date(pr.merged_at) <= untilDate
      );
      const activePRs = pullRequests.filter((pr) => pr.state === 'open');
      const createdPRs = pullRequests.filter(
        (pr) =>
          new Date(pr.created_at) >= sinceDate &&
          new Date(pr.created_at) <= untilDate
      );

      const closedIssues = issues.filter(
        (issue) =>
          issue.closed_at &&
          new Date(issue.closed_at) >= sinceDate &&
          new Date(issue.closed_at) <= untilDate
      );
      const activeIssues = issues.filter((issue) => issue.state === 'open');
      const createdIssues = issues.filter(
        (issue) =>
          new Date(issue.created_at) >= sinceDate &&
          new Date(issue.created_at) <= untilDate
      );

      return {
        username,
        userId: response.user.databaseId,
        since: sinceDate,
        until: untilDate,
        pullRequests: {
          merged: mergedPRs,
          active: activePRs,
          created: createdPRs,
        },
        issues: {
          closed: closedIssues,
          active: activeIssues,
          created: createdIssues,
        },
        reviews,
        repositories,
      };
    } catch (error) {
      this.extractRateLimitFromHeaders(error);
      console.error('Failed to fetch user activity via GraphQL:', error);
      throw error;
    }
  }

  /**
   * Get PR reviews given by a user
   *
   * Estimated cost: 50-100 points per 100 PRs
   */
  async getUserReviews(
    username: string,
    since?: Date
  ): Promise<GitHubReview[]> {
    const sinceDate = since || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);

    try {
      // Build search query for PRs reviewed by user
      const searchQuery = `reviewed-by:${username} is:pr updated:>=${
        ninetyDaysAgo.toISOString().split('T')[0]
      }`;

      const response = await this.retryRequest(() => this.client<{
        search: {
          nodes: any[];
          pageInfo: { hasNextPage: boolean; endCursor: string | null };
        };
      }>(USER_REVIEWS_QUERY, {
        searchQuery,
        cursor: null,
      }));

      const reviews: GitHubReview[] = [];

      // Extract reviews from each PR
      for (const pr of response.search.nodes) {
        if (pr && pr.reviews) {
          for (const review of pr.reviews.nodes) {
            // Filter to only reviews by this user and within date range
            if (
              review.author?.login === username &&
              new Date(review.submittedAt) >= sinceDate
            ) {
              reviews.push({
                id: review.databaseId,
                node_id: review.id,
                user: {
                  login: review.author.login,
                  id: review.author.databaseId,
                  node_id: review.author.id,
                },
                body: review.body || undefined,
                state: review.state,
                html_url: review.url,
                pull_request_url: pr.url,
                submitted_at: review.submittedAt,
                // Enrich with PR information for display
                pull_request_number: pr.number,
                pull_request_title: pr.title,
                repository: pr.repository?.nameWithOwner || 'unknown',
              });
            }
          }
        }
      }

      return reviews;
    } catch (error) {
      this.extractRateLimitFromHeaders(error);
      console.error('Failed to fetch user reviews via GraphQL:', error);
      throw error;
    }
  }

  /**
   * Search for PRs authored by a user (including private org repos)
   *
   * This uses GitHub's search API to find PRs authored by the user,
   * which includes PRs in private organization repositories they have access to.
   *
   * Estimated cost: 50-100 points per 100 PRs
   */
  async searchUserPullRequests(
    username: string,
    since?: Date
  ): Promise<GitHubPullRequest[]> {
    const sinceDate = since || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    try {
      // Build search query for PRs authored by the user
      // This only includes PRs where the user is the author
      const searchQuery = `author:${username} is:pr updated:>=${
        sinceDate.toISOString().split('T')[0]
      }`;

      const response = await this.retryRequest(() => this.client<{
        search: {
          nodes: any[];
          pageInfo: { hasNextPage: boolean; endCursor: string | null };
        };
      }>(USER_PRS_SEARCH_QUERY, {
        searchQuery,
        cursor: null,
      }));

      // Filter out null nodes and transform PRs
      const validNodes = response.search.nodes.filter((node) => node !== null);
      console.log(
        `Search returned ${response.search.nodes.length} nodes, ${validNodes.length} valid PRs`
      );

      return this.transformPullRequests(validNodes);
    } catch (error) {
      this.extractRateLimitFromHeaders(error);
      console.error('Failed to search user pull requests via GraphQL:', error);
      throw error;
    }
  }

  /**
   * Search for issues involving a user (including private org repos)
   *
   * This uses GitHub's search API to find issues where the user is involved,
   * which includes issues in private organization repositories they have access to.
   *
   * Estimated cost: 50-100 points per 100 issues
   */
  async searchUserIssues(
    username: string,
    since?: Date
  ): Promise<GitHubIssue[]> {
    const sinceDate = since || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    try {
      // Build search query for issues involving the user
      // This includes: authored, assigned, or mentioned
      const searchQuery = `involves:${username} is:issue updated:>=${
        sinceDate.toISOString().split('T')[0]
      }`;

      const response = await this.retryRequest(() => this.client<{
        search: {
          nodes: any[];
          pageInfo: { hasNextPage: boolean; endCursor: string | null };
        };
      }>(USER_ISSUES_SEARCH_QUERY, {
        searchQuery,
        cursor: null,
      }));

      // Filter out null nodes and transform issues
      const validNodes = response.search.nodes.filter((node) => node !== null);
      console.log(
        `Search returned ${response.search.nodes.length} issue nodes, ${validNodes.length} valid issues`
      );

      return this.transformIssues(validNodes);
    } catch (error) {
      this.extractRateLimitFromHeaders(error);
      console.error('Failed to search user issues via GraphQL:', error);
      throw error;
    }
  }

  /**
   * Transform GraphQL PR data to our PR type
   */
  private transformPullRequests(nodes: any[]): GitHubPullRequest[] {
    const prs = nodes
      .filter((pr) => {
        // Filter out PRs without valid IDs
        if (!pr || !pr.databaseId) {
          console.warn('Skipping PR without databaseId:', {
            hasNode: !!pr,
            id: pr?.id,
            number: pr?.number,
            title: pr?.title?.substring(0, 50),
          });
          return false;
        }
        return true;
      })
      .map((pr) => ({
      id: pr.databaseId || 0,
      node_id: pr.id,
      number: pr.number,
      state: pr.state.toLowerCase() as 'open' | 'closed',
      title: pr.title,
      body: pr.body || undefined,
      created_at: pr.createdAt,
      updated_at: pr.updatedAt,
      closed_at: pr.closedAt || undefined,
      merged_at: pr.mergedAt || undefined,
      draft: pr.isDraft || false,
      user: {
        login: pr.author?.login || '',
        id: pr.author?.databaseId || 0,
        node_id: pr.author?.id || '',
      },
      head: {
        ref: pr.headRef?.name || '',
        sha: pr.headRef?.target?.oid || '',
      },
      base: {
        ref: pr.baseRef?.name || '',
        sha: pr.baseRef?.target?.oid || '',
      },
      html_url: pr.url,
      additions: pr.additions || 0,
      deletions: pr.deletions || 0,
      changed_files: pr.changedFiles || 0,
      mergeable: pr.mergeable || undefined,
      mergeable_state: undefined, // Not available in GraphQL
      merged: pr.merged || false,
      merged_by: pr.mergedBy
        ? {
            login: pr.mergedBy.login,
            id: pr.mergedBy.databaseId || 0,
            node_id: pr.mergedBy.id,
          }
        : undefined,
      repository: {
        id: pr.repository?.databaseId || 0,
        name: pr.repository?.name || '',
        full_name: pr.repository?.nameWithOwner || '',
        owner: {
          login: pr.repository?.owner?.login || '',
          id: pr.repository?.owner?.databaseId || 0,
        },
      },
    }));

    console.log(`Transformed ${prs.length} PRs from ${nodes.length} nodes`);
    return prs;
  }

  /**
   * Transform GraphQL issue data to our issue type
   */
  private transformIssues(nodes: any[]): GitHubIssue[] {
    const issues = nodes
      .filter((issue) => {
        if (!issue || !issue.databaseId) {
          console.warn('Skipping issue without databaseId:', {
            hasNode: !!issue,
            id: issue?.id,
            number: issue?.number,
            title: issue?.title?.substring(0, 50),
          });
          return false;
        }
        return true;
      })
      .map((issue) => ({
        id: issue.databaseId || 0,
        node_id: issue.id,
        number: issue.number,
        state: issue.state.toLowerCase() as 'open' | 'closed',
      state_reason: issue.stateReason?.toLowerCase() as
        | 'completed'
        | 'not_planned'
        | 'reopened'
        | undefined,
      title: issue.title,
      body: issue.body || undefined,
      user: {
        login: issue.author?.login || '',
        id: issue.author?.databaseId || 0,
        node_id: issue.author?.id || '',
      },
      assignee: issue.assignees?.nodes?.[0]
        ? {
            login: issue.assignees.nodes[0].login,
            id: issue.assignees.nodes[0].databaseId,
            node_id: issue.assignees.nodes[0].id,
          }
        : undefined,
      labels: (issue.labels?.nodes || []).map((label: any) => ({
        id: parseInt(label.id.replace(/\D/g, ''), 10) || 0,
        name: label.name,
        color: label.color,
        description: label.description || undefined,
      })),
      created_at: issue.createdAt,
      updated_at: issue.updatedAt,
      closed_at: issue.closedAt || undefined,
      html_url: issue.url,
      repository: {
        id: issue.repository?.databaseId || 0,
        name: issue.repository?.name || '',
        full_name: issue.repository?.nameWithOwner || '',
        owner: {
          login: issue.repository?.owner?.login || '',
          id: issue.repository?.owner?.databaseId || 0,
        },
      },
      pull_request: undefined, // Issues don't have pull_request field
    }));

    console.log(`Transformed ${issues.length} issues from ${nodes.length} nodes`);
    return issues;
  }

  /**
   * Transform GraphQL repository data to our repository type
   */
  private transformRepositories(nodes: any[]): GitHubRepository[] {
    return nodes.map((repo) => ({
      id: repo.databaseId || 0,
      node_id: repo.id,
      name: repo.name,
      full_name: repo.nameWithOwner,
      description: repo.description || undefined,
      html_url: repo.url,
      updated_at: repo.updatedAt,
      pushed_at: repo.pushedAt || undefined,
      created_at: repo.createdAt || new Date().toISOString(),
      private: repo.isPrivate || false,
      fork: repo.isFork || false,
      archived: repo.isArchived || false,
      default_branch: repo.defaultBranchRef?.name || 'main',
      owner: {
        login: repo.owner?.login || '',
        id: repo.owner?.databaseId || 0,
        node_id: repo.owner?.id || '',
      },
    }));
  }
}
