/**
 * Report Progress Service
 *
 * Manages Server-Sent Events (SSE) for real-time report generation progress updates
 */

import { Response } from 'express';
import { EventEmitter } from 'events';

export interface ProgressUpdate {
  step: string;
  message: string;
  progress: number; // 0-100
  metadata?: Record<string, any>;
}

class ReportProgressManager extends EventEmitter {
  private activeConnections: Map<number, Response[]> = new Map();

  /**
   * Register a new SSE connection for a user's report generation
   */
  registerConnection(userId: number, res: Response): void {
    if (!this.activeConnections.has(userId)) {
      this.activeConnections.set(userId, []);
    }
    this.activeConnections.get(userId)!.push(res);

    // Setup SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no'); // Disable nginx buffering

    // Send initial connection message
    this.sendEvent(res, 'connected', { userId });

    // Clean up on connection close
    res.on('close', () => {
      this.unregisterConnection(userId, res);
    });
  }

  /**
   * Unregister an SSE connection
   */
  private unregisterConnection(userId: number, res: Response): void {
    const connections = this.activeConnections.get(userId);
    if (connections) {
      const index = connections.indexOf(res);
      if (index !== -1) {
        connections.splice(index, 1);
      }
      if (connections.length === 0) {
        this.activeConnections.delete(userId);
      }
    }
  }

  /**
   * Send a progress update to all connections for a user
   */
  sendProgress(userId: number, update: ProgressUpdate): void {
    const connections = this.activeConnections.get(userId);
    if (connections && connections.length > 0) {
      for (const res of connections) {
        this.sendEvent(res, 'progress', update);
      }
    }
  }

  /**
   * Send completion event to all connections for a user
   */
  sendComplete(userId: number, result: { success: boolean; error?: string }): void {
    const connections = this.activeConnections.get(userId);
    if (connections && connections.length > 0) {
      for (const res of connections) {
        this.sendEvent(res, 'complete', result);
        res.end();
      }
      this.activeConnections.delete(userId);
    }
  }

  /**
   * Send an SSE event
   */
  private sendEvent(res: Response, event: string, data: any): void {
    try {
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    } catch (error) {
      // Connection likely closed, ignore
    }
  }

  /**
   * Check if there are active connections for a user
   */
  hasActiveConnections(userId: number): boolean {
    const connections = this.activeConnections.get(userId);
    return connections !== undefined && connections.length > 0;
  }
}

// Singleton instance
export const reportProgressManager = new ReportProgressManager();

/**
 * Helper to emit progress updates during report generation
 */
export class ProgressEmitter {
  private userId: number;
  private totalSteps: number;
  private currentStep: number = 0;

  constructor(userId: number, totalSteps: number) {
    this.userId = userId;
    this.totalSteps = totalSteps;
  }

  /**
   * Emit a progress update
   */
  emit(step: string, message: string, metadata?: Record<string, any>): void {
    this.currentStep++;
    // Cap progress at 100% to handle cases where emit is called more times than expected
    const progress = Math.min(100, Math.round((this.currentStep / this.totalSteps) * 100));

    reportProgressManager.sendProgress(this.userId, {
      step,
      message,
      progress,
      metadata,
    });
  }

  /**
   * Emit completion
   */
  complete(success: boolean, error?: string): void {
    reportProgressManager.sendComplete(this.userId, { success, error });
  }

  /**
   * Check if progress tracking is enabled for this user
   */
  isEnabled(): boolean {
    return reportProgressManager.hasActiveConnections(this.userId);
  }
}
