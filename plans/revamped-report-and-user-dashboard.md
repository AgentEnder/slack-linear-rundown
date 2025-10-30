# Revamped Report and User Dashboard

## Overview

Redesign the weekly report to be more motivating and actionable, focusing on celebrating wins and highlighting priority work. Move detailed information to the web app dashboard.

## Goals

- Make the Slack report **concise and scannable**
- **Celebrate wins** prominently
- **Focus on actionable priorities** (top 5-7 items)
- Show only **active PRs** (activity in last 2 weeks)
- Highlight **urgent reviews** (PRs open >7 days needing review)
- Provide links to web app for detailed views

## Design Decisions

### Priority Indicators

Replace emoji with Unicode dot characters for better Slack rendering:

- `⁖` (U+2056) - High priority (three dots punctuation - 3 floating dots)
- `﹕` (U+FE55) - Medium priority (two dots punctuation - 3 floating dots)
- `⸱` (U+2E31) - Low priority (word separator dot - 2 dots)
- `` Empty (no dots) - No priority

The number of dots indicates urgency - more dots = higher priority.

### Priority Sorting Logic

Issues are sorted by:

1. **Due date** (earliest first, if present)
2. **Priority** (High → Medium → Low → None)
3. **Most recent update** (updatedAt)

### PR Activity Definition

A PR is considered "active" if it has had **any activity in the last 14 days**:

- New commits pushed
- Comments added
- Reviews submitted
- Any other GitHub activity

Track this with:

- `last_activity_at` - Timestamp of last activity
- `activity_count` - Total number of activities (for future use)

## New Slack Report Format

```
🎉 This Week's Wins
X PRs merged, Y issues completed
→ View details: https://app.example.com/wins

🎯 Top Priorities (max 5 shown)
⁛ NXC-1234 - Fix critical auth bug (Due: Dec 25)
⁖ NXC-5678 - Add dashboard feature (Due: Jan 2)
⁖ NXC-9012 - Update API docs
‥ NXC-3456 - Refactor components
‥ NXC-7890 - Write tests
→ View all 12 open issues: https://app.example.com/issues

🔨 Active PRs (max 3 shown)
nrwl/nx #1234 - Implement new feature
acme/backend #567 - Fix database query
→ View all 5 active PRs: https://app.example.com/prs

⚠️ Urgent Review Needed (max 2 shown, only if PRs open >7 days)
nrwl/nx #5678 - Update documentation (open 9 days)
acme/api #890 - Add validation (open 8 days)
→ View all pending reviews for nrwl/nx: https://github.com/nrwl/nx/pulls
→ View all pending reviews for acme/api: https://github.com/acme/api/pulls

📊 Full report: https://app.example.com/report/weekly
```

### Conditional Sections

- **Urgent Review Needed** - Only shown if there are reviews pending >7 days
- If no wins, PRs, or priorities, show appropriate empty state messages

### Link Strategy

- Wins link → New web app page showing detailed breakdown
- Issues link → Linear filtered view (assignee=user, open issues)
- PRs link → GitHub filtered view or web app page
- Review links → GitHub PR list filtered by repo

## Technical Implementation

### Phase 1: Database Schema Updates

#### Migration: Add PR Activity Tracking

```sql
ALTER TABLE github_pull_requests
  ADD COLUMN last_activity_at TIMESTAMP,
  ADD COLUMN activity_count INTEGER DEFAULT 0;

CREATE INDEX idx_github_pull_requests_last_activity
  ON github_pull_requests(last_activity_at);
```

### Phase 2: Data Layer Updates

#### Linear Client Updates

**File:** `libs/linear/src/lib/linear-client.ts`

Add `dueDate` to issue queries:

```graphql
query IssuesForUser($userId: String!, $after: String) {
  issues(
    filter: { assignee: { id: { eq: $userId } } }
    orderBy: updatedAt
    first: 100
    after: $after
  ) {
    nodes {
      # ... existing fields
      dueDate
    }
  }
}
```

Update TypeScript interfaces to include `dueDate?: string`.

#### GitHub Sync Service Updates

**File:** `apps/api/src/app/services/github-sync.service.ts`

Add PR activity detection:

```typescript
async function updatePRActivity(pr: GitHubPullRequest): Promise<void> {
  // Fetch PR timeline/events from GitHub API
  // Look for: commits, comments, reviews, status changes
  // Update last_activity_at and activity_count
}
```

When syncing PRs:

1. Check if PR already exists in DB
2. If exists, fetch and update activity data
3. Store `last_activity_at` and `activity_count`

#### Database Model Updates

**File:** `libs/database/src/lib/models/github-pull-request.model.ts`

Add fields:

```typescript
@Column({ type: DataTypes.DATE, allowNull: true })
last_activity_at?: Date;

@Column({ type: DataTypes.INTEGER, defaultValue: 0 })
activity_count?: number;
```

### Phase 3: Report Generation Updates

#### New Report Formatter

**File:** `libs/slack/src/lib/formatters/succinct-report-formatter.ts` (new file)

Create new formatter with methods:

- `formatWins()` - Show counts + link
- `formatTopPriorities()` - Sort by due date → priority → update, max 5
- `formatActivePRs()` - Filter by last_activity_at < 14 days, max 3
- `formatUrgentReviews()` - Filter reviews by open >7 days, max 2 per repo
- `formatFullReport()` - Assemble complete message

Priority sorting implementation:

```typescript
function sortIssuesByPriority(issues: LinearIssue[]): LinearIssue[] {
  return issues.sort((a, b) => {
    // 1. Due date (nulls last)
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    if (a.dueDate && b.dueDate) {
      const dateCompare =
        new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
      if (dateCompare !== 0) return dateCompare;
    }

    // 2. Priority (High=1, Medium=2, Low=3, None=0 treated as 4)
    const priorityOrder = { 1: 0, 2: 1, 3: 2, 0: 3 };
    const aPriority = priorityOrder[a.priority] ?? 3;
    const bPriority = priorityOrder[b.priority] ?? 3;
    if (aPriority !== bPriority) return aPriority - bPriority;

    // 3. Most recent update
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
}
```

Active PR filtering:

```typescript
function getActivePRs(prs: GitHubPullRequest[]): GitHubPullRequest[] {
  const twoWeeksAgo = new Date();
  twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);

  return prs.filter(
    (pr) =>
      pr.state === 'open' &&
      pr.last_activity_at &&
      new Date(pr.last_activity_at) >= twoWeeksAgo
  );
}
```

Urgent review filtering:

```typescript
function getUrgentReviews(reviews: GitHubReview[]): GitHubReview[] {
  const oneWeekAgo = new Date();
  oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);

  return reviews.filter(
    (review) =>
      review.state === 'PENDING' && new Date(review.submitted_at) <= oneWeekAgo
  );
}
```

#### Update Report Generation Service

**File:** `apps/api/src/app/services/report-generation.service.ts`

Update `formatReportText()` to use new formatter:

```typescript
import { formatSuccinctReport } from '@slack-linear-rundown/slack/formatters/succinct-report-formatter';

function formatReportText(data: ReportData): string {
  return formatSuccinctReport(data, {
    baseUrl: process.env.APP_BASE_URL || 'http://localhost:3000',
    linearOrgKey: data.linearOrgUrlKey,
  });
}
```

### Phase 4: Web App Dashboard

#### New Routes

**File:** `apps/user/src/app/app.tsx`

Add routes:

- `/wins` - Detailed wins breakdown page
- `/priorities` - All open issues with sorting
- `/prs` - Active PRs dashboard
- `/report/weekly` - Full report view

#### Wins Detail Page

**File:** `apps/user/src/app/pages/Wins.tsx` (new file)

Show:

- Merged PRs this week (grouped by repo)
- Completed issues (grouped by project/team)
- Code reviews given
- Closed GitHub issues
- Stats and charts

#### Priorities Page

**File:** `apps/user/src/app/pages/Priorities.tsx` (new file)

Show:

- All open Linear issues
- Sortable by due date, priority, updated
- Filterable by project/team
- Visual indicators for overdue items

#### PRs Dashboard

**File:** `apps/user/src/app/pages/PRs.tsx` (new file)

Show:

- Active PRs (with activity in last 2 weeks)
- Stale PRs (no activity >2 weeks)
- PRs awaiting review from user
- Activity timeline for each PR

### Phase 5: GitHub API Integration for PR Activity

**File:** `libs/github/src/lib/github-client.ts`

Add method to fetch PR activity:

```typescript
async getPRActivity(owner: string, repo: string, prNumber: number): Promise<PRActivity> {
  // Fetch PR timeline events
  // Count: commits, comments, reviews, status changes
  // Get timestamp of most recent activity
  return {
    lastActivityAt: Date,
    activityCount: number,
  };
}
```

Call this when syncing PRs to database.

## Testing Strategy

### Unit Tests

- Test priority sorting with various combinations
- Test active PR filtering edge cases
- Test urgent review filtering
- Test formatter output for different scenarios

### Integration Tests

- Test full report generation with new formatter
- Test database migration
- Test PR activity tracking

### Manual Testing

- Generate reports for users with various activity patterns
- Verify Slack message formatting
- Test web app links work correctly
- Verify due dates display correctly
- Check empty states

## Rollout Plan

### Phase 1: Database & Data Layer (Week 1)

1. Create and run migration
2. Update Linear client to fetch due dates
3. Add PR activity tracking to GitHub sync
4. Update TypeScript types

### Phase 2: New Formatter (Week 1-2)

1. Create new succinct formatter
2. Add unit tests
3. Keep old formatter for comparison

### Phase 3: Web App Dashboard (Week 2)

1. Create new pages (wins, priorities, PRs)
2. Add routing
3. Implement basic UI

### Phase 4: Integration & Testing (Week 2-3)

1. Update report generation to use new formatter
2. Test with real data
3. Compare old vs new reports

### Phase 5: Deploy & Monitor (Week 3)

1. Deploy to staging
2. Generate test reports for a few users
3. Gather feedback
4. Deploy to production
5. Monitor engagement metrics

## Success Metrics

### Quantitative

- User engagement with Slack reports (reactions, clicks)
- Click-through rate on web app links
- Time spent on web app dashboard
- Report open rate

### Qualitative

- User feedback on report clarity
- Survey on motivation/usefulness
- Anecdotal reports of behavior change

## Future Enhancements

### V2 Features

- Configurable report sections (users can hide/show sections)
- Custom priority thresholds (e.g., show top 10 instead of 5)
- Weekly goals/OKR tracking
- Team-level reports
- Slack interactive components (complete tasks from Slack)

### Analytics

- Track which items users act on
- Identify patterns in priority vs. completion
- Suggest optimal due dates based on historical data

## Open Questions

1. **Web app authentication** - How do users authenticate to view their dashboard?
2. **URL structure** - Should we use user IDs or usernames in URLs?
3. **Caching strategy** - Cache web app data? For how long?
4. **Mobile responsiveness** - Priority for web app dashboard?
5. **Historical reports** - Should users be able to view past weekly reports?

## Dependencies

- Linear API (dueDate field)
- GitHub API (PR timeline/events)
- Existing report generation infrastructure
- Database migration tooling
- Web app routing and state management

## Risk Assessment

### Low Risk

- Database migration (straightforward, non-breaking)
- Adding new fields to queries
- Creating new formatter (doesn't replace old one initially)

### Medium Risk

- PR activity tracking (may be expensive for high-volume repos)
- Web app dashboard (new surface area, needs design/UX work)
- Sorting logic complexity (edge cases with nulls, ties)

### High Risk

- User engagement (will users actually prefer new format?)
- GitHub API rate limits (fetching PR activity for many PRs)
- Performance (sorting/filtering large datasets)

## Mitigation Strategies

### For API Rate Limits

- Cache PR activity data (update daily, not per-report)
- Batch API requests
- Use conditional requests (ETags)
- Fall back to simpler activity heuristic if rate limited

### For Performance

- Add database indexes on sort fields
- Limit data fetched (pagination, filters)
- Cache computed sort orders
- Profile and optimize slow queries
