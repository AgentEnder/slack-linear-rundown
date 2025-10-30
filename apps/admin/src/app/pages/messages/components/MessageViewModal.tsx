import type { Message } from '@slack-linear-rundown/shared-types';
import { Modal, MessageDisplay } from '@slack-linear-rundown/ui-components';
import { getMessageUserDisplay } from '@slack-linear-rundown/utils';
import styles from './MessageViewModal.module.css';

interface MessageViewModalProps {
  message: Message | null;
  showRawText: boolean;
  onClose: () => void;
  onToggleRawText: () => void;
}

export function MessageViewModal({
  message,
  showRawText,
  onClose,
  onToggleRawText,
}: MessageViewModalProps) {
  if (!message) return null;

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      title={`Message to ${getMessageUserDisplay(message)}`}
      size="lg"
      footer={
        <button className={styles.closeButton} onClick={onClose}>
          Close
        </button>
      }
    >
      <MessageDisplay
        content={message.message_content || ''}
        showControls={true}
      />
    </Modal>
  );
}
