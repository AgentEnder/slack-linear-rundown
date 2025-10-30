import { useState } from 'react';
import { parseSlackMrkdwn } from '@slack-linear-rundown/utils';
import styles from './MessageDisplay.module.css';

export interface MessageDisplayProps {
  content: string;
  title?: string;
  showControls?: boolean;
}

/**
 * MessageDisplay component
 *
 * Displays Slack markdown content with options to:
 * - Toggle between rendered and raw text view
 * - Copy raw text to clipboard
 */
export function MessageDisplay({
  content,
  title,
  showControls = true
}: MessageDisplayProps) {
  const [showRawText, setShowRawText] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);

  const renderMessageLine = (line: string, index: number) => {
    const parsedLine = parseSlackMrkdwn(line);
    return (
      <div
        key={index}
        dangerouslySetInnerHTML={{ __html: parsedLine || '&nbsp;' }}
      />
    );
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2000);
    } catch (err) {
      console.error('Failed to copy text:', err);
    }
  };

  return (
    <div className={styles.container}>
      {title && <h3 className={styles.title}>{title}</h3>}

      {showControls && (
        <div className={styles.controls}>
          <button
            className={styles.toggleButton}
            onClick={() => setShowRawText(!showRawText)}
          >
            {showRawText ? 'View Rendered' : 'View Raw Text'}
          </button>
          <button
            className={styles.copyButton}
            onClick={handleCopy}
            disabled={copySuccess}
          >
            {copySuccess ? '✓ Copied!' : 'Copy Text'}
          </button>
        </div>
      )}

      <div className={styles.content}>
        {showRawText ? (
          <pre className={styles.rawText}>{content}</pre>
        ) : (
          <div className={styles.renderedMessage}>
            {content.split('\n').map(renderMessageLine)}
          </div>
        )}
      </div>
    </div>
  );
}
