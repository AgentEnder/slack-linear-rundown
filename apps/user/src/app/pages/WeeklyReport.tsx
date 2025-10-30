/**
 * Weekly Report Page - Interactive Dashboard
 * Displays full weekly report with collapsible sections
 * Shows detailed information about issues, PRs, and activity
 */

import { useState, useEffect } from 'react';
import { Issue } from '../../types/issue';
import { IssueDetailModal } from '../components/IssueDetailModal';
import './CategoryPage.css';

interface PullRequest {
  id: number;
  number: number;
  title: string;
  url: string;
  state: string;
  created_at: string;
  updated_at: string;
  merged_at?: string;
  closed_at?: string;
  repo_name: string;
  repo_owner: string;
  linear_issue_id?: string;
  linear_issue_identifier?: string;
}

interface ReportData {
  completed: Issue[];
  started: Issue[];
  updated: Issue[];
  open: Issue[];
  activePRs: PullRequest[];
  mergedPRs: PullRequest[];
  periodStart: string;
  periodEnd: string;
}

interface SectionProps {
  title: string;
  icon: string;
  count: number;
  defaultExpanded?: boolean;
  children: React.ReactNode;
}

function CollapsibleSection({ title, icon, count, defaultExpanded = true, children }: SectionProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

  return (
    <div style={{ marginBottom: '1rem' }}>
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        style={{
          width: '100%',
          padding: '1rem',
          backgroundColor: 'white',
          border: '1px solid #e2e8f0',
          borderRadius: '8px',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '1rem',
          fontWeight: '600',
          textAlign: 'left',
          transition: 'all 0.2s',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.backgroundColor = '#f8f9fa';
          e.currentTarget.style.borderColor = '#cbd5e1';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = 'white';
          e.currentTarget.style.borderColor = '#e2e8f0';
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span style={{ fontSize: '1.25rem' }}>{icon}</span>
          <span>{title}</span>
          <span
            style={{
              fontSize: '0.875rem',
              padding: '0.25rem 0.5rem',
              backgroundColor: '#f1f5f9',
              color: '#64748b',
              borderRadius: '12px',
              fontWeight: '500',
            }}
          >
            {count}
          </span>
        </div>
        <span style={{ fontSize: '1.25rem', color: '#64748b' }}>
          {isExpanded ? '▼' : '▶'}
        </span>
      </button>

      {isExpanded && (
        <div
          style={{
            marginTop: '0.5rem',
            padding: '1rem',
            backgroundColor: 'white',
            border: '1px solid #e2e8f0',
            borderTop: 'none',
            borderRadius: '0 0 8px 8px',
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

interface IssueCardProps {
  issue: Issue;
  onSelect: (issue: Issue) => void;
}

function IssueCard({ issue, onSelect }: IssueCardProps) {
  const isOverdue = issue.due_date && new Date(issue.due_date) < new Date();

  return (
    <div
      onClick={() => onSelect(issue)}
      style={{
        padding: '0.75rem',
        marginBottom: '0.5rem',
        border: '1px solid #e2e8f0',
        borderLeft: isOverdue ? '4px solid #ef4444' : '4px solid #3b82f6',
        borderRadius: '6px',
        cursor: 'pointer',
        transition: 'all 0.2s',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.backgroundColor = '#f8f9fa';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.backgroundColor = 'white';
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', marginBottom: '0.5rem' }}>
        <span style={{ fontWeight: '600', color: '#64748b', fontSize: '0.875rem' }}>
          {issue.identifier}
        </span>
        {isOverdue && (
          <span
            style={{
              fontSize: '0.75rem',
              padding: '0.125rem 0.5rem',
              backgroundColor: '#fee2e2',
              color: '#dc2626',
              borderRadius: '4px',
              fontWeight: '500',
            }}
          >
            Overdue
          </span>
        )}
        {issue.priority && issue.priority > 0 && (
          <span
            style={{
              fontSize: '0.75rem',
              padding: '0.125rem 0.5rem',
              backgroundColor: issue.priority === 1 ? '#fee2e2' : issue.priority === 2 ? '#ffedd5' : '#fef3c7',
              color: issue.priority === 1 ? '#dc2626' : issue.priority === 2 ? '#ea580c' : '#ca8a04',
              borderRadius: '4px',
              fontWeight: '500',
            }}
          >
            P{issue.priority}
          </span>
        )}
        {issue.estimate && (
          <span
            style={{
              fontSize: '0.75rem',
              padding: '0.125rem 0.5rem',
              backgroundColor: '#e0e7ff',
              color: '#4f46e5',
              borderRadius: '4px',
            }}
          >
            {issue.estimate} pts
          </span>
        )}
      </div>

      <div style={{ fontWeight: '500', marginBottom: '0.5rem' }}>
        {issue.title}
      </div>

      <div
        style={{
          fontSize: '0.875rem',
          color: '#64748b',
          display: 'flex',
          gap: '1rem',
          flexWrap: 'wrap',
        }}
      >
        {issue.state_name && (
          <span>
            {issue.state_type === 'completed' ? '✅' : issue.state_type === 'started' ? '🔄' : '⚪'} {issue.state_name}
          </span>
        )}
        {issue.due_date && (
          <span>📅 Due {new Date(issue.due_date).toLocaleDateString()}</span>
        )}
        {issue.project_name && <span>📁 {issue.project_name}</span>}
        {issue.team_name && <span>👥 {issue.team_name}</span>}
      </div>
    </div>
  );
}

interface PRCardProps {
  pr: PullRequest;
}

function PRCard({ pr }: PRCardProps) {
  const getStateColor = () => {
    if (pr.merged_at) return '#8b5cf6';
    if (pr.state === 'closed') return '#64748b';
    return '#10b981';
  };

  const getStateLabel = () => {
    if (pr.merged_at) return 'Merged';
    if (pr.state === 'closed') return 'Closed';
    return 'Open';
  };

  return (
    <div
      style={{
        padding: '0.75rem',
        marginBottom: '0.5rem',
        border: '1px solid #e2e8f0',
        borderLeft: `4px solid ${getStateColor()}`,
        borderRadius: '6px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', marginBottom: '0.5rem' }}>
        <span style={{ fontWeight: '600', color: '#64748b', fontSize: '0.875rem' }}>
          #{pr.number}
        </span>
        <span
          style={{
            fontSize: '0.75rem',
            padding: '0.125rem 0.5rem',
            backgroundColor: getStateColor() + '20',
            color: getStateColor(),
            borderRadius: '4px',
            fontWeight: '500',
          }}
        >
          {getStateLabel()}
        </span>
        {pr.linear_issue_identifier && (
          <span
            style={{
              fontSize: '0.75rem',
              padding: '0.125rem 0.5rem',
              backgroundColor: '#e0e7ff',
              color: '#4f46e5',
              borderRadius: '4px',
            }}
          >
            {pr.linear_issue_identifier}
          </span>
        )}
      </div>

      <div style={{ fontWeight: '500', marginBottom: '0.5rem' }}>
        <a
          href={pr.url}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: '#3b82f6', textDecoration: 'none' }}
          onMouseEnter={(e) => {
            e.currentTarget.style.textDecoration = 'underline';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.textDecoration = 'none';
          }}
        >
          {pr.title}
        </a>
      </div>

      <div
        style={{
          fontSize: '0.875rem',
          color: '#64748b',
          display: 'flex',
          gap: '1rem',
          flexWrap: 'wrap',
        }}
      >
        <span>📦 {pr.repo_owner}/{pr.repo_name}</span>
        {pr.merged_at ? (
          <span>✅ Merged {new Date(pr.merged_at).toLocaleDateString()}</span>
        ) : (
          <span>🕒 Updated {new Date(pr.updated_at).toLocaleDateString()}</span>
        )}
      </div>
    </div>
  );
}

export function WeeklyReport() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reportData, setReportData] = useState<ReportData | null>(null);
  const [selectedIssue, setSelectedIssue] = useState<Issue | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    fetchReport();
  }, []);

  const fetchReport = async (forceRegenerate = false) => {
    try {
      setLoading(true);
      setIsGenerating(forceRegenerate);
      setError(null);

      // Get current user ID
      const userRes = await fetch('/api/user/me', {
        credentials: 'include',
      });

      if (!userRes.ok) {
        throw new Error('Failed to fetch user info');
      }

      const userData = await userRes.json();

      // Fetch report data from all category endpoints
      const [completedRes, startedRes, updatedRes, openRes, prsRes] = await Promise.all([
        fetch('/api/user/issues/completed', { credentials: 'include' }),
        fetch('/api/user/issues/started', { credentials: 'include' }),
        fetch('/api/user/issues/updated', { credentials: 'include' }),
        fetch('/api/user/issues/open', { credentials: 'include' }),
        fetch('/api/user/github/prs', { credentials: 'include' }),
      ]);

      if (!completedRes.ok || !startedRes.ok || !updatedRes.ok || !openRes.ok) {
        throw new Error('Failed to fetch issues');
      }

      const [completedData, startedData, updatedData, openData, prsData] = await Promise.all([
        completedRes.json(),
        startedRes.json(),
        updatedRes.json(),
        openRes.json(),
        prsRes.ok ? prsRes.json() : Promise.resolve({ activePRs: [], mergedPRs: [] }),
      ]);

      const activePRs: PullRequest[] = prsData.activePRs || [];
      const mergedPRs: PullRequest[] = prsData.mergedPRs || [];

      // Calculate report period (last 7 days)
      const now = new Date();
      const weekAgo = new Date(now);
      weekAgo.setDate(weekAgo.getDate() - 7);

      setReportData({
        completed: completedData.issues || [],
        started: startedData.issues || [],
        updated: updatedData.issues || [],
        open: openData.issues || [],
        activePRs,
        mergedPRs,
        periodStart: weekAgo.toISOString(),
        periodEnd: now.toISOString(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setLoading(false);
      setIsGenerating(false);
    }
  };

  const handleRegenerate = () => {
    fetchReport(true);
  };

  if (loading) {
    return (
      <div className="category-page">
        <div className="page-header">
          <h1 className="page-title">
            <span className="page-icon">📊</span>
            Weekly Report
          </h1>
        </div>
        <div className="page-content">
          <div style={{ textAlign: 'center', padding: '3rem' }}>
            {isGenerating ? 'Generating report...' : 'Loading report...'}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="category-page">
        <div className="page-header">
          <h1 className="page-title">
            <span className="page-icon">📊</span>
            Weekly Report
          </h1>
        </div>
        <div className="page-content">
          <div style={{ textAlign: 'center', padding: '3rem', color: 'red' }}>
            Error: {error}
          </div>
          <div style={{ textAlign: 'center' }}>
            <button
              onClick={() => fetchReport(false)}
              style={{
                padding: '0.75rem 1.5rem',
                backgroundColor: '#3b82f6',
                color: 'white',
                border: 'none',
                borderRadius: '6px',
                fontSize: '0.875rem',
                fontWeight: '500',
                cursor: 'pointer',
              }}
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!reportData) {
    return null;
  }

  const periodStart = new Date(reportData.periodStart).toLocaleDateString();
  const periodEnd = new Date(reportData.periodEnd).toLocaleDateString();

  const totalIssues =
    reportData.completed.length +
    reportData.started.length +
    reportData.updated.length +
    reportData.open.length;

  return (
    <div className="category-page">
      <div className="page-header">
        <h1 className="page-title">
          <span className="page-icon">📊</span>
          Weekly Report
        </h1>
        <p className="page-description">
          Activity from {periodStart} to {periodEnd}
        </p>
      </div>

      <div className="page-content">
        {/* Summary Stats */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '1rem',
            marginBottom: '1.5rem',
          }}
        >
          <div
            style={{
              padding: '1rem',
              backgroundColor: 'white',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
            }}
          >
            <div style={{ fontSize: '0.875rem', color: '#64748b', marginBottom: '0.25rem' }}>
              Completed
            </div>
            <div style={{ fontSize: '2rem', fontWeight: '600', color: '#10b981' }}>
              {reportData.completed.length}
            </div>
          </div>

          <div
            style={{
              padding: '1rem',
              backgroundColor: 'white',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
            }}
          >
            <div style={{ fontSize: '0.875rem', color: '#64748b', marginBottom: '0.25rem' }}>
              Started
            </div>
            <div style={{ fontSize: '2rem', fontWeight: '600', color: '#3b82f6' }}>
              {reportData.started.length}
            </div>
          </div>

          <div
            style={{
              padding: '1rem',
              backgroundColor: 'white',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
            }}
          >
            <div style={{ fontSize: '0.875rem', color: '#64748b', marginBottom: '0.25rem' }}>
              In Progress
            </div>
            <div style={{ fontSize: '2rem', fontWeight: '600', color: '#f59e0b' }}>
              {reportData.updated.length}
            </div>
          </div>

          <div
            style={{
              padding: '1rem',
              backgroundColor: 'white',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
            }}
          >
            <div style={{ fontSize: '0.875rem', color: '#64748b', marginBottom: '0.25rem' }}>
              Total Issues
            </div>
            <div style={{ fontSize: '2rem', fontWeight: '600', color: '#64748b' }}>
              {totalIssues}
            </div>
          </div>
        </div>

        {/* Action Bar */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            marginBottom: '1.5rem',
          }}
        >
          <button
            onClick={handleRegenerate}
            disabled={isGenerating}
            style={{
              padding: '0.5rem 1rem',
              backgroundColor: isGenerating ? '#e2e8f0' : '#f8f9fa',
              color: isGenerating ? '#94a3b8' : '#334155',
              border: '1px solid #e2e8f0',
              borderRadius: '6px',
              fontSize: '0.875rem',
              fontWeight: '500',
              cursor: isGenerating ? 'not-allowed' : 'pointer',
            }}
          >
            {isGenerating ? 'Refreshing...' : '🔄 Refresh Data'}
          </button>
        </div>

        {/* Collapsible Sections */}
        <CollapsibleSection
          title="Completed This Week"
          icon="✅"
          count={reportData.completed.length}
          defaultExpanded={true}
        >
          {reportData.completed.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
              No completed issues this week
            </div>
          ) : (
            reportData.completed.map((issue) => (
              <IssueCard key={issue.id} issue={issue} onSelect={setSelectedIssue} />
            ))
          )}
        </CollapsibleSection>

        <CollapsibleSection
          title="Started This Week"
          icon="🚀"
          count={reportData.started.length}
          defaultExpanded={reportData.started.length > 0}
        >
          {reportData.started.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
              No issues started this week
            </div>
          ) : (
            reportData.started.map((issue) => (
              <IssueCard key={issue.id} issue={issue} onSelect={setSelectedIssue} />
            ))
          )}
        </CollapsibleSection>

        <CollapsibleSection
          title="In Progress"
          icon="🔄"
          count={reportData.updated.length}
          defaultExpanded={false}
        >
          {reportData.updated.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
              No issues in progress
            </div>
          ) : (
            reportData.updated.map((issue) => (
              <IssueCard key={issue.id} issue={issue} onSelect={setSelectedIssue} />
            ))
          )}
        </CollapsibleSection>

        {reportData.mergedPRs.length > 0 && (
          <CollapsibleSection
            title="Merged Pull Requests"
            icon="✅"
            count={reportData.mergedPRs.length}
            defaultExpanded={true}
          >
            {reportData.mergedPRs.map((pr) => (
              <PRCard key={pr.id} pr={pr} />
            ))}
          </CollapsibleSection>
        )}

        {reportData.activePRs.length > 0 && (
          <CollapsibleSection
            title="Active Pull Requests"
            icon="🔀"
            count={reportData.activePRs.length}
            defaultExpanded={true}
          >
            {reportData.activePRs.map((pr) => (
              <PRCard key={pr.id} pr={pr} />
            ))}
          </CollapsibleSection>
        )}

        <CollapsibleSection
          title="Other Open Issues"
          icon="📋"
          count={reportData.open.length}
          defaultExpanded={false}
        >
          {reportData.open.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
              No other open issues
            </div>
          ) : (
            reportData.open.map((issue) => (
              <IssueCard key={issue.id} issue={issue} onSelect={setSelectedIssue} />
            ))
          )}
        </CollapsibleSection>
      </div>

      <IssueDetailModal
        issue={selectedIssue}
        onClose={() => setSelectedIssue(null)}
      />
    </div>
  );
}
