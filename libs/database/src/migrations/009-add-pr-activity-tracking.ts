/**
 * Migration: Add PR activity tracking
 * Created: 2025-10-29
 *
 * Adds last_activity_at and activity_count columns to GitHubPullRequest table
 * This enables filtering "active" PRs (activity within last 14 days) for reports
 */

import { MigrationContext } from '../lib/migrator.js';

export async function up({ queryInterface, DataTypes }: MigrationContext): Promise<void> {
  // Add last_activity_at column to track when PR last had activity
  await queryInterface.addColumn('GitHubPullRequest', 'last_activity_at', {
    type: DataTypes.DATE,
    allowNull: true,
    comment: 'Timestamp of last PR activity (commits, comments, reviews, etc.)',
  });

  // Add activity_count column to track total activities
  await queryInterface.addColumn('GitHubPullRequest', 'activity_count', {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
    comment: 'Total number of activities on this PR',
  });

  // Add index on last_activity_at for efficient filtering of active PRs
  await queryInterface.addIndex('GitHubPullRequest', ['last_activity_at'], {
    name: 'idx_gh_pr_last_activity',
  });

  // Initialize last_activity_at to updated_at for existing PRs
  // This ensures we have a baseline for existing data
  await queryInterface.sequelize.query(`
    UPDATE "GitHubPullRequest"
    SET last_activity_at = updated_at
    WHERE last_activity_at IS NULL;
  `);
}

export async function down({ queryInterface }: MigrationContext): Promise<void> {
  // Remove index
  await queryInterface.removeIndex('GitHubPullRequest', 'idx_gh_pr_last_activity');

  // Remove columns
  await queryInterface.removeColumn('GitHubPullRequest', 'activity_count');
  await queryInterface.removeColumn('GitHubPullRequest', 'last_activity_at');
}
