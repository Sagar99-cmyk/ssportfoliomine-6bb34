-- Migration 009: scoped conversation memory, server-side sessions knowledge chunks
-- Public and admin memory are separated by the scope column retrieval filters on scope

ALTER TABLE `ai_memories`
  ADD COLUMN `scope` ENUM('public','admin') NOT NULL DEFAULT 'admin' AFTER `memory_type`,
  ADD INDEX `idx_aimemory_scope` (`scope`);

CREATE TABLE IF NOT EXISTS `ai_conversation_sessions` (
  `id` VARCHAR(64) NOT NULL PRIMARY KEY,
  `scope` ENUM('public','admin') NOT NULL DEFAULT 'public',
  `admin_email` VARCHAR(160) NULL,
  `title` VARCHAR(220) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `expires_at` DATETIME NULL,
  INDEX `idx_aisession_scope` (`scope`, `updated_at`),
  INDEX `idx_aisession_expiry` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ai_conversation_messages` (
  `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
  `session_id` VARCHAR(64) NOT NULL,
  `role` ENUM('system','user','assistant') NOT NULL,
  `content` MEDIUMTEXT NOT NULL,
  `provider_id` VARCHAR(64) NULL,
  `model_id` VARCHAR(200) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_aiconvmsg_session` (`session_id`, `id`),
  CONSTRAINT `fk_aiconvmsg_session` FOREIGN KEY (`session_id`)
    REFERENCES `ai_conversation_sessions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ai_knowledge_sources` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `title` VARCHAR(220) NOT NULL,
  `source_type` VARCHAR(40) NOT NULL DEFAULT 'text',
  `source_ref` VARCHAR(255) NULL,
  `version` INT NOT NULL DEFAULT 1,
  `content` MEDIUMTEXT NOT NULL,
  `content_hash` CHAR(64) NOT NULL,
  `chunk_count` INT NOT NULL DEFAULT 0,
  `status` ENUM('active','archived') NOT NULL DEFAULT 'active',
  `created_by` VARCHAR(160) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_knowledge_ref_version` (`source_ref`, `version`),
  KEY `idx_knowledge_status` (`status`),
  KEY `idx_knowledge_hash` (`content_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ai_knowledge_chunks` (
  `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
  `source_id` INT NOT NULL,
  `chunk_index` INT NOT NULL,
  `content` TEXT NOT NULL,
  `content_hash` CHAR(64) NOT NULL,
  `token_estimate` INT NOT NULL DEFAULT 0,
  `embedding` JSON NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_chunk_source_index` (`source_id`, `chunk_index`),
  KEY `idx_chunk_hash` (`content_hash`),
  CONSTRAINT `fk_chunk_source` FOREIGN KEY (`source_id`)
    REFERENCES `ai_knowledge_sources` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
