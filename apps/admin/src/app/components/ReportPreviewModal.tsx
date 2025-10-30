import { useState, useRef, ReactNode } from 'react';
import { MessageDisplay } from '@slack-linear-rundown/ui-components';
import styles from './ReportPreviewModal.module.css';

export interface ReportPreviewModalProps {
  userId: number;
  userName: string;
  onSendSuccess?: (result: {
    issuesCount: number;
    inCooldown: boolean;
  }) => void;
  onSendError?: (error: string) => void;
  children: (props: { onClick: () => void; disabled: boolean }) => ReactNode;
}

interface ProgressUpdate {
  step: string;
  message: string;
  progress: number;
  metadata?: Record<string, any>;
}

/**
 * Reusable component that handles the preview -> confirm -> send flow for reports.
 * Uses render props pattern for maximum flexibility in button rendering.
 *
 * @example
 * <ReportPreviewModal
 *   userId={user.id}
 *   userName={user.name}
 *   onSendSuccess={(result) => showSuccessMessage(result)}
 *   onSendError={(error) => showErrorMessage(error)}
 * >
 *   {({ onClick, disabled }) => (
 *     <button onClick={onClick} disabled={disabled}>
 *       Send Report
 *     </button>
 *   )}
 * </ReportPreviewModal>
 */
export default function ReportPreviewModal({
  userId,
  userName,
  onSendSuccess,
  onSendError,
  children,
}: ReportPreviewModalProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [preview, setPreview] = useState<{
    reportText: string;
    issuesCount: number;
    inCooldown: boolean;
  } | null>(null);
  const [progress, setProgress] = useState<ProgressUpdate | null>(null);
  const [forceRegenerate, setForceRegenerate] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);

  const openPreview = async (skipCache = false) => {
    setIsOpen(true);
    setLoading(true);
    setPreview(null);
    setProgress(null);

    try {
      // Set up SSE connection for progress updates
      const eventSource = new EventSource(
        `/api/preview-report/${userId}/progress`
      );
      eventSourceRef.current = eventSource;

      eventSource.addEventListener('connected', () => {
        console.log('SSE connected for preview');
      });

      eventSource.addEventListener('progress', (event) => {
        const progressData: ProgressUpdate = JSON.parse(event.data);
        setProgress(progressData);
      });

      eventSource.addEventListener('complete', (event) => {
        const result = JSON.parse(event.data);
        setProgress(null);
        eventSource.close();

        if (!result.success) {
          onSendError?.(result.error || 'Failed to generate preview');
          setLoading(false);
          setIsOpen(false);
        }
      });

      eventSource.onerror = () => {
        console.error('SSE error');
        setProgress(null);
        eventSource.close();
      };

      // Trigger report generation
      const response = await fetch('/api/preview-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, forceRegenerate: skipCache }),
      });

      const result = await response.json();

      if (response.ok && result.success) {
        setPreview({
          reportText: result.preview.reportText,
          issuesCount: result.preview.issuesCount,
          inCooldown: result.preview.inCooldown,
        });
      } else {
        const error =
          result.error || result.message || 'Failed to generate preview';
        onSendError?.(error);
        setIsOpen(false);
      }
    } catch (error) {
      const errorMessage = 'Network error: ' + (error as Error).message;
      onSendError?.(errorMessage);
      setIsOpen(false);
    } finally {
      setLoading(false);
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    }
  };

  const closeModal = () => {
    if (sending) return; // Prevent closing while sending
    setIsOpen(false);
    setPreview(null);
    setProgress(null);
    setForceRegenerate(false);
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }
  };

  const handleForceRegenerate = () => {
    setForceRegenerate(true);
    openPreview(true);
  };

  const confirmSend = async () => {
    if (!preview) return;

    setSending(true);

    try {
      const response = await fetch('/api/trigger-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
      });

      const result = await response.json();

      if (response.ok && result.success) {
        const userResult = result.results[0];
        if (userResult.success) {
          onSendSuccess?.({
            issuesCount: userResult.issuesCount || 0,
            inCooldown: userResult.inCooldown || false,
          });
          setIsOpen(false);
          setPreview(null);
        } else {
          const error = `Failed to send report: ${
            userResult.error || 'Unknown error'
          }`;
          onSendError?.(error);
        }
      } else {
        const error = result.error || result.message || 'Failed to send report';
        onSendError?.(error);
      }
    } catch (error) {
      const errorMessage = 'Network error: ' + (error as Error).message;
      onSendError?.(errorMessage);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {children({ onClick: () => openPreview(), disabled: sending })}

      {isOpen && (
        <div className={styles.modal} onClick={closeModal}>
          <div
            className={styles.modalContent}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHeader}>
              <h3>Report Preview for {userName}</h3>
              <button
                onClick={closeModal}
                className={styles.closeButton}
                aria-label="Close"
                disabled={sending}
              >
                ×
              </button>
            </div>

            <div className={styles.modalBody}>
              {loading ? (
                <div className={styles.loading}>
                  {progress ? (
                    <>
                      <div className={styles.progressBar}>
                        <div
                          className={styles.progressFill}
                          style={{ width: `${progress.progress}%` }}
                        />
                      </div>
                      <div className={styles.progressMessage}>
                        {progress.message} ({progress.progress}%)
                      </div>
                    </>
                  ) : (
                    'Initializing...'
                  )}
                </div>
              ) : preview ? (
                <>
                  <div className={styles.previewInfo}>
                    <span className={styles.previewLabel}>Issues:</span>
                    <span className={styles.previewValue}>
                      {preview.issuesCount || 0}
                    </span>
                    {preview.inCooldown && (
                      <span className={styles.cooldownBadge}>In Cooldown</span>
                    )}
                  </div>
                  <MessageDisplay
                    content={preview.reportText}
                    showControls={true}
                  />
                </>
              ) : (
                <div className={styles.empty}>No preview available</div>
              )}
            </div>

            <div className={styles.modalFooter}>
              <button
                onClick={closeModal}
                className={styles.cancelButton}
                disabled={sending}
                type="button"
              >
                Cancel
              </button>
              <button
                onClick={handleForceRegenerate}
                className={styles.regenerateButton}
                disabled={loading || sending}
                type="button"
                title="Force regenerate report, bypassing GitHub cache"
              >
                {loading && forceRegenerate ? 'Regenerating...' : '🔄 Force Regenerate'}
              </button>
              <button
                onClick={confirmSend}
                className={styles.sendButton}
                disabled={loading || !preview || sending}
                type="button"
              >
                {sending ? 'Sending...' : 'Send Report'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
