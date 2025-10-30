/**
 * GitHub GraphQL Queries
 *
 * These queries replace multiple REST API calls with efficient GraphQL queries.
 * GraphQL API has 5,000 points/hour vs REST's 5,000 requests/hour.
 */

/**
 * Get comprehensive user activity in a single query
 *
 * This replaces ~75+ REST API calls with 1 GraphQL query.
 * Cost: ~100-200 points (depending on number of results)
 *
 * Fetches:
 * - User info
 * - Pull requests (authored, with stats)
 * - Issues (involved in)
 * - Recent repositories
 *
 * Note: Date filtering is done in application code after fetching,
 * as GitHub's GraphQL API doesn't support date filters on these fields.
 */
export const USER_ACTIVITY_QUERY = `
  query GetUserActivity($username: String!) {
    user(login: $username) {
      login
      id
      databaseId

      # Pull Requests authored by user
      pullRequests(first: 100, orderBy: {field: UPDATED_AT, direction: DESC}) {
        nodes {
          id
          databaseId
          number
          title
          body
          state
          isDraft
          createdAt
          updatedAt
          closedAt
          mergedAt
          url
          additions
          deletions
          changedFiles
          mergeable
          merged

          author {
            login
            ... on User {
              id
              databaseId
            }
          }

          mergedBy {
            login
            ... on User {
              id
              databaseId
            }
          }

          headRef {
            name
            target {
              oid
            }
          }

          baseRef {
            name
            target {
              oid
            }
          }

          repository {
            id
            databaseId
            name
            nameWithOwner
            owner {
              login
              ... on User {
                id
                databaseId
              }
              ... on Organization {
                id
                databaseId
              }
            }
          }
        }

        pageInfo {
          hasNextPage
          endCursor
        }
      }

      # Issues involving user (created, assigned, or mentioned)
      issues(first: 100, orderBy: {field: UPDATED_AT, direction: DESC}) {
        nodes {
          id
          databaseId
          number
          title
          body
          state
          stateReason
          createdAt
          updatedAt
          closedAt
          url

          author {
            login
            ... on User {
              id
              databaseId
            }
          }

          assignees(first: 10) {
            nodes {
              login
              id
              databaseId
            }
          }

          labels(first: 20) {
            nodes {
              id
              name
              color
              description
            }
          }

          repository {
            id
            databaseId
            name
            nameWithOwner
            owner {
              login
              ... on User {
                id
                databaseId
              }
              ... on Organization {
                id
                databaseId
              }
            }
          }
        }

        pageInfo {
          hasNextPage
          endCursor
        }
      }

      # Repositories contributed to recently
      repositoriesContributedTo(
        first: 50
        orderBy: {field: UPDATED_AT, direction: DESC}
        contributionTypes: [COMMIT, PULL_REQUEST, ISSUE, REPOSITORY]
      ) {
        nodes {
          id
          databaseId
          name
          nameWithOwner
          description
          url
          createdAt
          updatedAt
          pushedAt
          isPrivate
          isFork
          isArchived

          defaultBranchRef {
            name
          }

          owner {
            login
            ... on User {
              id
              databaseId
            }
            ... on Organization {
              id
              databaseId
            }
          }
        }

        pageInfo {
          hasNextPage
          endCursor
        }
      }
    }
  }
`;

/**
 * Get PR reviews given by a user
 *
 * Note: GraphQL doesn't have a direct "reviews by user" query,
 * so we search for PRs reviewed-by the user, then get review details.
 * This is still more efficient than REST as we can fetch review details
 * in the same query.
 *
 * Cost: ~50-100 points per 100 PRs reviewed
 */
export const USER_REVIEWS_QUERY = `
  query GetUserReviews($searchQuery: String!, $cursor: String) {
    search(
      query: $searchQuery
      type: ISSUE
      first: 100
      after: $cursor
    ) {
      nodes {
        ... on PullRequest {
          id
          number
          title
          url
          updatedAt

          repository {
            id
            databaseId
            name
            nameWithOwner
            owner {
              login
            }
          }

          # Get all reviews for this PR
          reviews(first: 50) {
            nodes {
              id
              databaseId
              state
              body
              submittedAt
              url

              author {
                login
                ... on User {
                  id
                  databaseId
                }
              }
            }
          }
        }
      }

      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

/**
 * Get PRs involving the user (authored or participated in)
 *
 * This search query finds PRs where the user is the author OR involved in.
 * This includes PRs in private org repositories the user has access to.
 *
 * Cost: ~50-100 points per 100 PRs
 */
export const USER_PRS_SEARCH_QUERY = `
  query SearchUserPRs($searchQuery: String!, $cursor: String) {
    search(
      query: $searchQuery
      type: ISSUE
      first: 100
      after: $cursor
    ) {
      nodes {
        ... on PullRequest {
          id
          databaseId
          number
          title
          body
          state
          isDraft
          createdAt
          updatedAt
          closedAt
          mergedAt
          url
          additions
          deletions
          changedFiles
          mergeable
          merged

          author {
            login
            ... on User {
              id
              databaseId
            }
          }

          mergedBy {
            login
            ... on User {
              id
              databaseId
            }
          }

          headRef {
            name
            target {
              oid
            }
          }

          baseRef {
            name
            target {
              oid
            }
          }

          repository {
            id
            databaseId
            name
            nameWithOwner
            owner {
              login
              ... on User {
                id
                databaseId
              }
              ... on Organization {
                id
                databaseId
              }
            }
          }
        }
      }

      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

/**
 * Get issues involving the user (created, assigned, or mentioned)
 *
 * This search query finds issues where the user is involved.
 * This includes issues in private org repositories the user has access to.
 *
 * Cost: ~50-100 points per 100 issues
 */
export const USER_ISSUES_SEARCH_QUERY = `
  query SearchUserIssues($searchQuery: String!, $cursor: String) {
    search(
      query: $searchQuery
      type: ISSUE
      first: 100
      after: $cursor
    ) {
      nodes {
        ... on Issue {
          id
          databaseId
          number
          title
          body
          state
          stateReason
          createdAt
          updatedAt
          closedAt
          url

          author {
            login
            ... on User {
              id
              databaseId
            }
          }

          assignees(first: 10) {
            nodes {
              login
              id
              databaseId
            }
          }

          labels(first: 20) {
            nodes {
              id
              name
              color
              description
            }
          }

          repository {
            id
            databaseId
            name
            nameWithOwner
            owner {
              login
              ... on User {
                id
                databaseId
              }
              ... on Organization {
                id
                databaseId
              }
            }
          }
        }
      }

      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

/**
 * Get rate limit information
 *
 * GraphQL provides detailed rate limit info including cost calculation.
 * Cost: 1 point (essentially free)
 */
export const RATE_LIMIT_QUERY = `
  query GetRateLimit {
    rateLimit {
      limit
      remaining
      resetAt
      cost
      nodeCount
    }
  }
`;
