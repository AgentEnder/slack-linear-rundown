/**
 * Priorities Page
 * Displays all open issues sorted by priority
 * - Sort by due date, priority, or updated
 * - Visual indicators for overdue items
 * - Priority indicators using Unicode dots
 */

import { useState, useEffect, useMemo } from 'react';
import { Issue } from '../../types/issue';
import { SearchBar } from '../components/SearchBar';
import { FilterBar } from '../components/FilterBar';
import { IssueDetailModal } from '../components/IssueDetailModal';
import { Filters } from '../../types/issue';
import './CategoryPage.css';

type SortOption = 'dueDate' | 'priority' | 'updated';

const PRIORITY_INDICATORS: Record<number, string> = {
  1: '⁘', // Urgent priority (4 floating dots)
  2: '⁖', // High priority (3 floating dots)
  3: '︰', // Medium priority (2 floating dots)
  4: '⸱', // Low priority (1 dot)
  0: '', // No priority
};

export function Priorities() {
  const [issues, setIssues] = useState<Issue[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedIssue, setSelectedIssue] = useState<Issue | null>(null);
  const [filters, setFilters] = useState<Filters>({});
  const [sortBy, setSortBy] = useState<SortOption>('dueDate');

  useEffect(() => {
    fetchIssues();
  }, []);

  const fetchIssues = async () => {
    try {
      setLoading(true);
      setError(null);

      const res = await fetch('/api/user/issues/open', {
        credentials: 'include',
      });

      if (!res.ok) {
        throw new Error('Failed to fetch issues');
      }

      const data = await res.json();
      setIssues(data.issues || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  // Sort and filter issues
  const sortedAndFilteredIssues = useMemo(() => {
    let filtered = [...issues];

    // Apply search filter
    if (filters.search) {
      const search = filters.search.toLowerCase();
      filtered = filtered.filter(
        (issue) =>
          issue.identifier.toLowerCase().includes(search) ||
          issue.title.toLowerCase().includes(search) ||
          issue.description?.toLowerCase().includes(search)
      );
    }

    // Apply other filters
    if (filters.projectId) {
      filtered = filtered.filter(
        (issue) => issue.project_id === filters.projectId
      );
    }
    if (filters.teamId) {
      filtered = filtered.filter((issue) => issue.team_id === filters.teamId);
    }
    if (filters.priority !== undefined) {
      filtered = filtered.filter(
        (issue) => issue.priority === filters.priority
      );
    }

    // Sort issues
    filtered.sort((a, b) => {
      if (sortBy === 'dueDate') {
        // Due date sorting: soonest first, nulls last
        if (a.due_date && !b.due_date) return -1;
        if (!a.due_date && b.due_date) return 1;
        if (a.due_date && b.due_date) {
          const dateCompare = new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
          if (dateCompare !== 0) return dateCompare;
        }
        // If same due date (or both null), sort by priority
        const aPriority = a.priority === 0 ? 999 : a.priority ?? 999;
        const bPriority = b.priority === 0 ? 999 : b.priority ?? 999;
        if (aPriority !== bPriority) return aPriority - bPriority;
        // Then by most recent update
        return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      }

      if (sortBy === 'priority') {
        // Priority sorting: Urgent (1) > High (2) > Medium (3) > Low (4) > None (0)
        // Treat None (0) as lowest priority
        const aPriority = a.priority === 0 ? 999 : a.priority ?? 999;
        const bPriority = b.priority === 0 ? 999 : b.priority ?? 999;
        if (aPriority !== bPriority) return aPriority - bPriority;

        // If same priority, sort by most recent update
        return (
          new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
        );
      }

      // Default: sort by most recent update
      return (
        new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
      );
    });

    return filtered;
  }, [issues, filters, sortBy]);

  const handleSearchChange = (search: string) => {
    setFilters({ ...filters, search: search || undefined });
  };

  const isOverdue = (issue: Issue): boolean => {
    if (!issue.due_date) return false;
    return new Date(issue.due_date) < new Date();
  };

  return (
    <div className="category-page">
      <div className="page-header">
        <h1 className="page-title">
          <span className="page-icon">🎯</span>
          Top Priorities
        </h1>
        <p className="page-description">
          All open issues sorted by priority
        </p>
      </div>

      <div className="page-content">
        <SearchBar
          value={filters.search || ''}
          onChange={handleSearchChange}
          placeholder="Search priorities..."
        />

        <FilterBar filters={filters} onChange={setFilters} />

        <div className="page-toolbar">
          <div className="toolbar-left">
            <span className="issue-count">
              {loading
                ? '...'
                : `${sortedAndFilteredIssues.length} issue${
                    sortedAndFilteredIssues.length !== 1 ? 's' : ''
                  }`}
            </span>
          </div>
          <div className="toolbar-right">
            <label
              htmlFor="sort-select"
              style={{
                marginRight: '0.5rem',
                fontSize: '0.875rem',
                color: '#64748b',
              }}
            >
              Sort by:
            </label>
            <select
              id="sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              style={{
                padding: '0.5rem',
                borderRadius: '6px',
                border: '1px solid #e2e8f0',
                fontSize: '0.875rem',
                backgroundColor: 'white',
              }}
            >
              <option value="dueDate">Due Date (Soonest First)</option>
              <option value="priority">Priority (Urgent → Low)</option>
              <option value="updated">Recently Updated</option>
            </select>
          </div>
        </div>

        {/* Priority Legend */}
        <div
          style={{
            padding: '0.75rem',
            backgroundColor: '#f8f9fa',
            borderRadius: '8px',
            marginBottom: '1rem',
            fontSize: '0.875rem',
            display: 'flex',
            gap: '1.5rem',
            flexWrap: 'wrap',
          }}
        >
          <span>
            <strong>Priority indicators:</strong>
          </span>
          <span>{PRIORITY_INDICATORS[1]} Urgent</span>
          <span>{PRIORITY_INDICATORS[2]} High</span>
          <span>{PRIORITY_INDICATORS[3]} Medium</span>
          <span>{PRIORITY_INDICATORS[4]} Low</span>
          <span>No indicator = None</span>
        </div>

        {/* Custom issue list with priority indicators */}
        {loading ? (
          <div style={{ textAlign: 'center', padding: '2rem' }}>
            Loading issues...
          </div>
        ) : error ? (
          <div style={{ textAlign: 'center', padding: '2rem', color: 'red' }}>
            Error: {error}
          </div>
        ) : sortedAndFilteredIssues.length === 0 ? (
          <div
            style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}
          >
            No issues found
          </div>
        ) : (
          <div
            style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
          >
            {sortedAndFilteredIssues.map((issue) => (
              <div
                key={issue.id}
                onClick={() => setSelectedIssue(issue)}
                style={{
                  padding: '1rem',
                  backgroundColor: 'white',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  borderLeft: isOverdue(issue)
                    ? '4px solid #ef4444'
                    : '4px solid transparent',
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
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.75rem',
                  }}
                >
                  {/* Priority Indicator */}
                  <span
                    style={{
                      fontSize: '1.25rem',
                      lineHeight: '1.5rem',
                      minWidth: '1.5rem',
                    }}
                  >
                    {PRIORITY_INDICATORS[issue.priority ?? 0]}
                  </span>

                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        marginBottom: '0.25rem',
                      }}
                    >
                      <span style={{ fontWeight: '600', color: '#64748b' }}>
                        {issue.identifier}
                      </span>
                      {isOverdue(issue) && (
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
                      {issue.due_date && (
                        <span style={{ fontWeight: isOverdue(issue) ? '600' : 'normal' }}>
                          📅 Due{' '}
                          {new Date(issue.due_date).toLocaleDateString()}
                        </span>
                      )}
                      {issue.project_name && (
                        <span>📁 {issue.project_name}</span>
                      )}
                      {issue.team_name && <span>👥 {issue.team_name}</span>}
                      <span>
                        🕒 Updated{' '}
                        {new Date(issue.updated_at).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <IssueDetailModal
        issue={selectedIssue}
        onClose={() => setSelectedIssue(null)}
      />
    </div>
  );
}
