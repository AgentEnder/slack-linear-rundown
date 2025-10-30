/**
 * PRs Page
 * Displays GitHub pull requests dashboard
 * - Active PRs (activity in last 2 weeks)
 * - Stale PRs (no activity >2 weeks)
 * - PRs awaiting review
 */

import { useState, useEffect } from 'react';
import './CategoryPage.css';

interface PullRequest {
  number: number;
  title: string;
  html_url: string;
  repository: string;
  state: string;
  created_at: string;
  updated_at?: string;
  last_activity_at?: string;
  additions?: number;
  deletions?: number;
  changed_files?: number;
}

interface Review {
  pull_request_number: number;
  pull_request_title: string;
  repository: string;
  html_url: string;
  state: string;
  submitted_at: string;
}

interface PRsData {
  activePRs: PullRequest[];
  stalePRs: PullRequest[];
  mergedPRs: PullRequest[];
  reviews: Review[];
}

export function PRs() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [prsData, setPRsData] = useState<PRsData | null>(null);
  const [activeTab, setActiveTab] = useState<'active' | 'merged' | 'stale' | 'reviews'>('active');

  useEffect(() => {
    fetchPRsData();
  }, []);

  const fetchPRsData = async () => {
    try {
      setLoading(true);
      setError(null);

      const res = await fetch('/api/user/github/prs', {
        credentials: 'include',
      });

      if (!res.ok) {
        throw new Error('Failed to fetch PR data');
      }

      const data = await res.json();
      setPRsData({
        activePRs: data.activePRs || [],
        stalePRs: data.stalePRs || [],
        mergedPRs: data.mergedPRs || [],
        reviews: [], // TODO: Add reviews endpoint
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  const getDaysSince = (date: string): number => {
    const now = new Date();
    const then = new Date(date);
    const diffMs = now.getTime() - then.getTime();
    return Math.floor(diffMs / (1000 * 60 * 60 * 24));
  };

  const renderPRCard = (pr: PullRequest) => {
    const daysSinceUpdate = getDaysSince(pr.last_activity_at || pr.updated_at || pr.created_at);
    const isStale = daysSinceUpdate > 14;

    return (
      <div
        key={`${pr.repository}-${pr.number}`}
        style={{
          padding: '1rem',
          backgroundColor: 'white',
          border: '1px solid #e2e8f0',
          borderRadius: '8px',
          marginBottom: '0.75rem',
          borderLeft: isStale ? '4px solid #f97316' : '4px solid #22c55e',
        }}
      >
        <div style={{ marginBottom: '0.5rem' }}>
          <a
            href={pr.html_url}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: '#3b82f6', textDecoration: 'none', fontWeight: '500', fontSize: '1rem' }}
          >
            {pr.repository} #{pr.number}
          </a>
        </div>
        <div style={{ fontWeight: '500', marginBottom: '0.5rem' }}>{pr.title}</div>
        <div style={{ fontSize: '0.875rem', color: '#64748b', display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
          <span>🕒 Updated {daysSinceUpdate} days ago</span>
          {pr.additions !== undefined && pr.deletions !== undefined && (
            <span>
              +{pr.additions} −{pr.deletions}
            </span>
          )}
          {pr.changed_files !== undefined && <span>{pr.changed_files} files</span>}
        </div>
      </div>
    );
  };

  const renderReviewCard = (review: Review) => {
    const daysSince = getDaysSince(review.submitted_at);
    const isUrgent = daysSince > 7;

    return (
      <div
        key={`${review.repository}-${review.pull_request_number}-${review.submitted_at}`}
        style={{
          padding: '1rem',
          backgroundColor: 'white',
          border: '1px solid #e2e8f0',
          borderRadius: '8px',
          marginBottom: '0.75rem',
          borderLeft: isUrgent ? '4px solid #ef4444' : '4px solid #eab308',
        }}
      >
        <div style={{ marginBottom: '0.5rem' }}>
          <a
            href={review.html_url}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: '#3b82f6', textDecoration: 'none', fontWeight: '500', fontSize: '1rem' }}
          >
            {review.repository} #{review.pull_request_number}
          </a>
          {isUrgent && (
            <span style={{ marginLeft: '0.5rem', fontSize: '0.75rem', padding: '0.125rem 0.5rem', backgroundColor: '#fee2e2', color: '#dc2626', borderRadius: '4px', fontWeight: '500' }}>
              Urgent
            </span>
          )}
        </div>
        <div style={{ fontWeight: '500', marginBottom: '0.5rem' }}>{review.pull_request_title}</div>
        <div style={{ fontSize: '0.875rem', color: '#64748b' }}>
          Awaiting review for {daysSince} days
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="category-page">
        <div className="page-content">
          <p>Loading pull requests...</p>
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

  if (!prsData) {
    return null;
  }

  return (
    <div className="category-page">
      <div className="page-header">
        <h1 className="page-title">
          <span className="page-icon">🔨</span>
          Pull Requests
        </h1>
        <p className="page-description">
          Your active PRs and pending reviews
        </p>
      </div>

      <div className="page-content">
        {/* Tabs */}
        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.5rem', borderBottom: '1px solid #e2e8f0' }}>
          <button
            onClick={() => setActiveTab('active')}
            style={{
              padding: '0.75rem 1.5rem',
              backgroundColor: 'transparent',
              border: 'none',
              borderBottom: activeTab === 'active' ? '2px solid #3b82f6' : '2px solid transparent',
              color: activeTab === 'active' ? '#3b82f6' : '#64748b',
              fontWeight: activeTab === 'active' ? '600' : '400',
              cursor: 'pointer',
              fontSize: '0.875rem',
            }}
          >
            Active ({prsData.activePRs.length})
          </button>
          <button
            onClick={() => setActiveTab('merged')}
            style={{
              padding: '0.75rem 1.5rem',
              backgroundColor: 'transparent',
              border: 'none',
              borderBottom: activeTab === 'merged' ? '2px solid #3b82f6' : '2px solid transparent',
              color: activeTab === 'merged' ? '#3b82f6' : '#64748b',
              fontWeight: activeTab === 'merged' ? '600' : '400',
              cursor: 'pointer',
              fontSize: '0.875rem',
            }}
          >
            Merged ({prsData.mergedPRs.length})
          </button>
          <button
            onClick={() => setActiveTab('stale')}
            style={{
              padding: '0.75rem 1.5rem',
              backgroundColor: 'transparent',
              border: 'none',
              borderBottom: activeTab === 'stale' ? '2px solid #3b82f6' : '2px solid transparent',
              color: activeTab === 'stale' ? '#3b82f6' : '#64748b',
              fontWeight: activeTab === 'stale' ? '600' : '400',
              cursor: 'pointer',
              fontSize: '0.875rem',
            }}
          >
            Stale ({prsData.stalePRs.length})
          </button>
          <button
            onClick={() => setActiveTab('reviews')}
            style={{
              padding: '0.75rem 1.5rem',
              backgroundColor: 'transparent',
              border: 'none',
              borderBottom: activeTab === 'reviews' ? '2px solid #3b82f6' : '2px solid transparent',
              color: activeTab === 'reviews' ? '#3b82f6' : '#64748b',
              fontWeight: activeTab === 'reviews' ? '600' : '400',
              cursor: 'pointer',
              fontSize: '0.875rem',
            }}
          >
            Pending Reviews ({prsData.reviews.length})
          </button>
        </div>

        {/* Active PRs Tab */}
        {activeTab === 'active' && (
          <div>
            <p style={{ fontSize: '0.875rem', color: '#64748b', marginBottom: '1rem' }}>
              PRs with activity in the last 14 days
            </p>
            {prsData.activePRs.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3rem', color: '#64748b' }}>
                <p>No active pull requests</p>
              </div>
            ) : (
              prsData.activePRs.map(renderPRCard)
            )}
          </div>
        )}

        {/* Merged PRs Tab */}
        {activeTab === 'merged' && (
          <div>
            <p style={{ fontSize: '0.875rem', color: '#64748b', marginBottom: '1rem' }}>
              PRs merged this week
            </p>
            {prsData.mergedPRs.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3rem', color: '#64748b' }}>
                <p>No merged pull requests this week</p>
              </div>
            ) : (
              prsData.mergedPRs.map(renderPRCard)
            )}
          </div>
        )}

        {/* Stale PRs Tab */}
        {activeTab === 'stale' && (
          <div>
            <p style={{ fontSize: '0.875rem', color: '#64748b', marginBottom: '1rem' }}>
              PRs with no activity for more than 14 days
            </p>
            {prsData.stalePRs.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3rem', color: '#64748b' }}>
                <p>No stale pull requests</p>
              </div>
            ) : (
              prsData.stalePRs.map(renderPRCard)
            )}
          </div>
        )}

        {/* Reviews Tab */}
        {activeTab === 'reviews' && (
          <div>
            <p style={{ fontSize: '0.875rem', color: '#64748b', marginBottom: '1rem' }}>
              PRs awaiting your review
            </p>
            {prsData.reviews.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3rem', color: '#64748b' }}>
                <p>No pending reviews</p>
              </div>
            ) : (
              prsData.reviews.map(renderReviewCard)
            )}
          </div>
        )}
      </div>
    </div>
  );
}
