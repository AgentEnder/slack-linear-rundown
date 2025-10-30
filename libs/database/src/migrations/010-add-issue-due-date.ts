/**
 * Migration: Add due_date field to Issue table
 *
 * Linear issues can have due dates, so we need to store them in our database.
 */

import type { MigrationContext } from '../lib/migrator';

export async function up({ queryInterface, DataTypes }: MigrationContext): Promise<void> {
  await queryInterface.addColumn('Issue', 'due_date', {
    type: DataTypes.DATE,
    allowNull: true,
    comment: 'Due date for the issue from Linear',
  });

  // Add an index for due date queries
  await queryInterface.addIndex('Issue', ['due_date'], {
    name: 'idx_issue_due_date',
  });
}

export async function down({ queryInterface }: MigrationContext): Promise<void> {
  await queryInterface.removeIndex('Issue', 'idx_issue_due_date');
  await queryInterface.removeColumn('Issue', 'due_date');
}
