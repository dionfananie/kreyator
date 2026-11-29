// Typed view of the tables in migrations/. The SQL files stay the source of
// truth for the database; this file only types the queries.
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const channels = sqliteTable("channels", {
	id: text("id").primaryKey(),
	workspaceId: text("workspace_id").notNull(),
	name: text("name").notNull(),
	description: text("description").notNull(),
	platform: text("platform").notNull(),
	contentStyle: text("content_style").notNull(),
	/** JSON: the creator's notes for the AI (see server/ai/knowledge.ts). */
	knowledge: text("knowledge").notNull().default("{}"),
	createdAt: integer("created_at").notNull(),
	updatedAt: integer("updated_at").notNull(),
});

export const contentBatches = sqliteTable("content_batches", {
	id: text("id").primaryKey(),
	workspaceId: text("workspace_id").notNull(),
	channelId: text("channel_id").notNull(),
	name: text("name").notNull(),
	totalItems: integer("total_items").notNull(),
	status: text("status").notNull(),
	createdAt: integer("created_at").notNull(),
	updatedAt: integer("updated_at").notNull(),
});

// One content item (video). `projects` is the table the Projects list reads.
export const contents = sqliteTable("projects", {
	id: text("id").primaryKey(),
	workspaceId: text("workspace_id").notNull(),
	channelId: text("channel_id"),
	batchId: text("batch_id"),
	title: text("title").notNull(),
	topic: text("topic").notNull(),
	status: text("status").notNull(),
	stage: text("stage").notNull(),
	failedStage: text("failed_stage"),
	/** JSON object of studio settings; see migrations/0006_content_meta.sql. */
	meta: text("meta").notNull(),
	revision: integer("revision").notNull(),
	createdAt: integer("created_at").notNull(),
	updatedAt: integer("updated_at").notNull(),
});

export const scripts = sqliteTable("scripts", {
	id: text("id").primaryKey(),
	contentId: text("content_id").notNull(),
	version: integer("version").notNull(),
	hook: text("hook").notNull(),
	body: text("body").notNull(),
	cta: text("cta").notNull(),
	status: text("status").notNull(),
	createdAt: integer("created_at").notNull(),
});

export type AssetRow = typeof assets.$inferSelect;

export const assets = sqliteTable("assets", {
	id: text("id").primaryKey(),
	contentId: text("content_id").notNull(),
	type: text("type").notNull(),
	storageKey: text("storage_key"),
	provider: text("provider"),
	metadata: text("metadata").notNull(),
	createdAt: integer("created_at").notNull(),
});

export const productionJobs = sqliteTable("production_jobs", {
	id: text("id").primaryKey(),
	workspaceId: text("workspace_id").notNull(),
	contentId: text("content_id"),
	batchId: text("batch_id"),
	kind: text("kind").notNull(),
	workflowId: text("workflow_id"),
	status: text("status").notNull(),
	errorCode: text("error_code"),
	errorMessage: text("error_message"),
	startedAt: integer("started_at"),
	completedAt: integer("completed_at"),
	createdAt: integer("created_at").notNull(),
});
