/**
 * Wins Page
 * Displays detailed breakdown of wins this week
 * - Merged PRs grouped by repo
 * - Completed issues grouped by project/team
 * - Stats and metrics
 */

import { useState, useEffect } from 'react';
import './CategoryPage.css';

interface GitHubPR {
  number: number;
  title: string;
  html_url: string;
  repository: string;
  merged_at: string;
  additions?: number;
  deletions?: number;
  changed_files?: number;
}

interface CompletedIssue {
  id: number;
  identifier: string;
  title: string;
  project_name?: string;
  team_name?: string;
  completed_at?: string;
  priority?: number;
}

interface WinsData {
  mergedPRs: GitHubPR[];
  completedIssues: CompletedIssue[];
  stats: {
    totalPRs: number;
    totalIssues: number;
    totalAdditions: number;
    totalDeletions: number;
    totalFiles: number;
  };
}

export function Wins() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [winsData, setWinsData] = useState<WinsData | null>(null);

  useEffect(() => {
    fetchWinsData();
  }, []);

  const fetchWinsData = async () => {
    try {
      setLoading(true);
      setError(null);

      // Fetch completed issues
      const issuesRes = await fetch('/api/user/issues/completed', {
        credentials: 'include',
      });

      if (!issuesRes.ok) {
        throw new Error('Failed to fetch completed issues');
      }

      const issuesData = await issuesRes.json();
      const completedIssues = issuesData.issues || [];

      // TODO: Add endpoint to fetch merged PRs from last 7 days
      // For now, use empty array
      const mergedPRs: GitHubPR[] = [];

      // Calculate stats
      const stats = {
        totalPRs: mergedPRs.length,
        totalIssues: completedIssues.length,
        totalAdditions: mergedPRs.reduce((sum, pr) => sum + (pr.additions || 0), 0),
        totalDeletions: mergedPRs.reduce((sum, pr) => sum + (pr.deletions || 0), 0),
        totalFiles: mergedPRs.reduce((sum, pr) => sum + (pr.changed_files || 0), 0),
      };

      setWinsData({ mergedPRs, completedIssues, stats });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  const groupPRsByRepo = (prs: GitHubPR[]) => {
    const grouped: Record<string, GitHubPR[]> = {};
    for (const pr of prs) {
      if (!grouped[pr.repository]) {
        grouped[pr.repository] = [];
      }
      grouped[pr.repository].push(pr);
    }
    return grouped;
  };

  const groupIssuesByProject = (issues: CompletedIssue[]) => {
    const grouped: Record<string, CompletedIssue[]> = {};
    for (const issue of issues) {
      const key = issue.project_name || issue.team_name || 'Other';
      if (!grouped[key]) {
        grouped[key] = [];
      }
      grouped[key].push(issue);
    }
    return grouped;
  };

  if (loading) {
    return (
      <div className="category-page">
        <div className="page-content">
          <p>Loading wins...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="category-page">
        <div className="page-content">
          <p style={{ color: 'red' }}>Error: {error}</p>
        </div>
      </div>
    );
  }

  if (!winsData) {
    return null;
  }

  const groupedPRs = groupPRsByRepo(winsData.mergedPRs);
  const groupedIssues = groupIssuesByProject(winsData.completedIssues);

  return (
    <div className="category-page">
      <div className="page-header">
        <h1 className="page-title">
          <span className="page-icon">🎉</span>
          This Week's Wins
        </h1>
        <p className="page-description">
          Your accomplishments from the last 7 days
        </p>
      </div>

      <div className="page-content">
        {/* Stats Summary */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '1rem', marginBottom: '2rem' }}>
          <div style={{ padding: '1rem', backgroundColor: '#f8f9fa', borderRadius: '8px', textAlign: 'center' }}>
            <div style={{ fontSize: '2rem', fontWeight: 'bold', color: '#22c55e' }}>{winsData.stats.totalPRs}</div>
            <div style={{ fontSize: '0.875rem', color: '#64748b' }}>PRs Merged</div>
          </div>
          <div style={{ padding: '1rem', backgroundColor: '#f8f9fa', borderRadius: '8px', textAlign: 'center' }}>
            <div style={{ fontSize: '2rem', fontWeight: 'bold', color: '#3b82f6' }}>{winsData.stats.totalIssues}</div>
            <div style={{ fontSize: '0.875rem', color: '#64748b' }}>Issues Completed</div>
          </div>
          <div style={{ padding: '1rem', backgroundColor: '#f8f9fa', borderRadius: '8px', textAlign: 'center' }}>
            <div style={{ fontSize: '2rem', fontWeight: 'bold', color: '#8b5cf6' }}>{winsData.stats.totalFiles}</div>
            <div style={{ fontSize: '0.875rem', color: '#64748b' }}>Files Changed</div>
          </div>
          <div style={{ padding: '1rem', backgroundColor: '#f8f9fa', borderRadius: '8px', textAlign: 'center' }}>
            <div style={{ fontSize: '2rem', fontWeight: 'bold', color: '#f59e0b' }}>
              {winsData.stats.totalAdditions > 0 ? `+${winsData.stats.totalAdditions}` : '0'}
            </div>
            <div style={{ fontSize: '0.875rem', color: '#64748b' }}>Lines Added</div>
          </div>
        </div>

        {/* Merged PRs */}
        {winsData.mergedPRs.length > 0 && (
          <section style={{ marginBottom: '2rem' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: '600', marginBottom: '1rem' }}>
              Merged Pull Requests
            </h2>
            {Object.entries(groupedPRs).map(([repo, prs]) => (
              <div key={repo} style={{ marginBottom: '1.5rem' }}>
                <h3 style={{ fontSize: '1rem', fontWeight: '600', color: '#64748b', marginBottom: '0.5rem' }}>
                  {repo}
                </h3>
                <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                  {prs.map((pr) => (
                    <li key={pr.number} style={{ padding: '0.75rem', backgroundColor: '#f8f9fa', borderRadius: '6px', marginBottom: '0.5rem' }}>
                      <a href={pr.html_url} target="_blank" rel="noopener noreferrer" style={{ color: '#3b82f6', textDecoration: 'none', fontWeight: '500' }}>
                        #{pr.number} - {pr.title}
                      </a>
                      <div style={{ fontSize: '0.875rem', color: '#64748b', marginTop: '0.25rem' }}>
                        +{pr.additions || 0} −{pr.deletions || 0} • {pr.changed_files || 0} files
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        )}

        {/* Completed Issues */}
        {winsData.completedIssues.length > 0 && (
          <section>
            <h2 style={{ fontSize: '1.25rem', fontWeight: '600', marginBottom: '1rem' }}>
              Completed Issues
            </h2>
            {Object.entries(groupedIssues).map(([project, issues]) => (
              <div key={project} style={{ marginBottom: '1.5rem' }}>
                <h3 style={{ fontSize: '1rem', fontWeight: '600', color: '#64748b', marginBottom: '0.5rem' }}>
                  {project}
                </h3>
                <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                  {issues.map((issue) => (
                    <li key={issue.id} style={{ padding: '0.75rem', backgroundColor: '#f8f9fa', borderRadius: '6px', marginBottom: '0.5rem' }}>
                      <span style={{ fontWeight: '600', color: '#64748b', marginRight: '0.5rem' }}>
                        {issue.identifier}
                      </span>
                      <span>{issue.title}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        )}

        {/* Empty State */}
        {winsData.mergedPRs.length === 0 && winsData.completedIssues.length === 0 && (
          <div style={{ textAlign: 'center', padding: '3rem', color: '#64748b' }}>
            <p style={{ fontSize: '1.125rem', marginBottom: '0.5rem' }}>No wins recorded this week yet!</p>
            <p style={{ fontSize: '0.875rem' }}>Keep working, your accomplishments will appear here.</p>
          </div>
        )}
      </div>
    </div>
  );
}
