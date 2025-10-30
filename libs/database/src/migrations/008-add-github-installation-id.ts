/**
 * Migration: Add GitHub App installation ID to users table
 *
 * Adds github_installation_id field to track per-user GitHub App installations.
 * Each user who installs the GitHub App gets a unique installation ID.
 */

import { MigrationContext } from '../lib/migrator.js';

export async function up({ queryInterface, DataTypes }: MigrationContext): Promise<void> {
  await queryInterface.addColumn('User', 'github_installation_id', {
    type: DataTypes.STRING(50),
    allowNull: true,
    comment: 'GitHub App installation ID for this user',
  });

  // Add index for efficient lookups
  await queryInterface.addIndex('User', ['github_installation_id'], {
    name: 'idx_user_github_installation_id',
  });
}

export async function down({ queryInterface }: MigrationContext): Promise<void> {
  await queryInterface.removeIndex('User', 'idx_user_github_installation_id');
  await queryInterface.removeColumn('User', 'github_installation_id');
}
