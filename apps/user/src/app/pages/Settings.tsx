/**
 * Settings Page
 * User settings including GitHub connection management and report preview
 */

import { useState, useEffect, useRef } from 'react';
import { Badge, AlertMessage } from '@slack-linear-rundown/ui-components';
import './Settings.css';

interface GitHubStatus {
  connected: boolean;
  username: string | null;
  userId: string | null;
  connectedAt: string | null;
  scopes: string[];
  tokenValid: boolean;
}

interface ReportPreview {
  reportText: string;
  issuesCount: number;
  inCooldown: boolean;
  periodStart: string;
  periodEnd: string;
}

interface ProgressUpdate {
  step: string;
  message: string;
  progress: number;
  metadata?: Record<string, any>;
}

export function Settings() {
  const [githubStatus, setGithubStatus] = useState<GitHubStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);

  // Report preview state
  const [reportPreview, setReportPreview] = useState<ReportPreview | null>(null);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [reportProgress, setReportProgress] = useState<ProgressUpdate | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    fetchGitHubStatus();

    // Cleanup SSE connection on unmount
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, []);

  const fetchGitHubStatus = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch('/api/user/github/status', {
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Failed to fetch GitHub status');
      }

      const data = await response.json();
      setGithubStatus(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  const handleConnect = () => {
    // Redirect to GitHub OAuth flow
    window.location.href = '/auth/github?redirect=/user/settings';
  };

  const handleDisconnect = async () => {
    if (!confirm('Are you sure you want to disconnect your GitHub account? This will remove your GitHub data from future reports.')) {
      return;
    }

    try {
      setDisconnecting(true);
      setError(null);
      setSuccess(null);

      const response = await fetch('/api/user/github/disconnect', {
        method: 'POST',
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Failed to disconnect GitHub');
      }

      setSuccess('GitHub account disconnected successfully');
      await fetchGitHubStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setDisconnecting(false);
    }
  };

  const handleGeneratePreview = async () => {
    try {
      setGeneratingReport(true);
      setError(null);
      setReportProgress(null);
      setReportPreview(null);

      // Get user ID from the session
      const userResponse = await fetch('/api/user/me', {
        credentials: 'include',
      });

      if (!userResponse.ok) {
        throw new Error('Failed to get user info');
      }

      const userData = await userResponse.json();
      const userId = userData.id;

      // Set up SSE connection for progress updates
      const eventSource = new EventSource(`/api/preview-report/${userId}/progress`);
      eventSourceRef.current = eventSource;

      eventSource.addEventListener('connected', () => {
        console.log('SSE connected');
      });

      eventSource.addEventListener('progress', (event) => {
        const progress: ProgressUpdate = JSON.parse(event.data);
        setReportProgress(progress);
      });

      eventSource.addEventListener('complete', (event) => {
        const result = JSON.parse(event.data);
        setGeneratingReport(false);
        setReportProgress(null);
        eventSource.close();

        if (!result.success) {
          setError(result.error || 'Failed to generate preview');
        }
      });

      eventSource.onerror = () => {
        console.error('SSE error');
        setGeneratingReport(false);
        setReportProgress(null);
        eventSource.close();
      };

      // Trigger report generation
      const response = await fetch('/api/preview-report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ userId }),
      });

      if (!response.ok) {
        throw new Error('Failed to generate report preview');
      }

      const data = await response.json();
      setReportPreview(data.preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      setGeneratingReport(false);
      setReportProgress(null);

      // Close event source on error
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    }
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return null;
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="settings-page">
      <div className="page-header">
        <h1 className="page-title">
          <span className="page-icon">⚙️</span>
          Settings
        </h1>
        <p className="page-description">
          Manage your account settings and integrations
        </p>
      </div>

      <div className="page-content">
        {error && (
          <AlertMessage
            type="error"
            text={error}
            onClose={() => setError(null)}
          />
        )}

        {success && (
          <AlertMessage
            type="success"
            text={success}
            onClose={() => setSuccess(null)}
          />
        )}

        <div className="settings-section">
          <h2 className="section-title">GitHub Integration</h2>
          <p className="section-description">
            Connect your GitHub account to include pull request data in your weekly reports.
            This also helps avoid rate limits by using your personal GitHub token.
          </p>

          <div className="github-card">
            {loading ? (
              <div className="card-loading">Loading GitHub status...</div>
            ) : githubStatus ? (
              <>
                <div className="card-header">
                  <h3 className="card-title">GitHub Connection</h3>
                  <Badge variant={githubStatus.connected ? 'success' : 'inactive'}>
                    {githubStatus.connected ? 'Connected' : 'Not Connected'}
                  </Badge>
                </div>

                <div className="card-content">
                  {githubStatus.connected ? (
                    <>
                      <div className="info-row">
                        <span className="info-label">Username:</span>
                        <span className="info-value">
                          <code>@{githubStatus.username}</code>
                        </span>
                      </div>

                      <div className="info-row">
                        <span className="info-label">Connected:</span>
                        <span className="info-value">
                          {formatDate(githubStatus.connectedAt)}
                        </span>
                      </div>

                      {!githubStatus.tokenValid && (
                        <div className="warning-message">
                          ⚠️ Your GitHub token may have expired. Try reconnecting.
                        </div>
                      )}

                      <div className="card-actions">
                        <button
                          onClick={handleDisconnect}
                          className="disconnect-button"
                          disabled={disconnecting}
                        >
                          {disconnecting ? 'Disconnecting...' : 'Disconnect GitHub'}
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="not-connected-message">
                        Your GitHub account is not connected. Connect it to get pull request
                        data in your reports and use your own GitHub rate limit quota.
                      </p>

                      <div className="card-actions">
                        <button
                          onClick={handleConnect}
                          className="connect-button"
                        >
                          Connect GitHub Account
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="card-error">Failed to load GitHub status</div>
            )}
          </div>
        </div>

        {/* Report Preview Section */}
        <div className="settings-section">
          <h2 className="section-title">Weekly Report Preview</h2>
          <p className="section-description">
            Generate a preview of your weekly report to see what will be sent to Slack.
          </p>

          <div className="github-card">
            <div className="card-header">
              <h3 className="card-title">Report Generation</h3>
            </div>

            <div className="card-content">
              <div className="card-actions">
                <button
                  onClick={handleGeneratePreview}
                  className="connect-button"
                  disabled={generatingReport}
                >
                  {generatingReport ? 'Generating...' : 'Generate Preview'}
                </button>
              </div>

              {/* Progress Indicator */}
              {reportProgress && (
                <div className="progress-container">
                  <div className="progress-bar-wrapper">
                    <div
                      className="progress-bar"
                      style={{ width: `${reportProgress.progress}%` }}
                    />
                  </div>
                  <div className="progress-message">
                    {reportProgress.message} ({reportProgress.progress}%)
                  </div>
                </div>
              )}

              {/* Report Preview */}
              {reportPreview && (
                <div className="report-preview-container">
                  <div className="preview-header">
                    <h4>Report Preview</h4>
                    <div className="preview-meta">
                      Period: {new Date(reportPreview.periodStart).toLocaleDateString()} - {new Date(reportPreview.periodEnd).toLocaleDateString()}
                      {reportPreview.inCooldown && (
                        <Badge variant="warning">In Cooldown</Badge>
                      )}
                    </div>
                  </div>
                  <div className="report-preview-content">
                    <pre>{reportPreview.reportText}</pre>
                  </div>
                  <div className="preview-footer">
                    Total issues: {reportPreview.issuesCount}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
