-- 008: Admin-managed AI credentials, audit trail and versioned assistant config.
-- Secrets themselves are AES-256-GCM encrypted with a master key that lives
-- OUTSIDE the database (AI_CREDENTIAL_KEY env or data/ai-credentials.key).

CREATE TABLE IF NOT EXISTS `ai_provider_credentials` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `provider_id` VARCHAR(64) NOT NULL,
  `label` VARCHAR(120) NOT NULL DEFAULT 'default',
  `encrypted_key` MEDIUMTEXT NOT NULL,
  `key_fingerprint` CHAR(64) NOT NULL,
  `key_suffix` VARCHAR(8) NOT NULL DEFAULT '',
  `status` ENUM('active','disabled') NOT NULL DEFAULT 'active',
  `last_validated_at` TIMESTAMP NULL DEFAULT NULL,
  `last_validation_status` VARCHAR(24) NULL DEFAULT NULL,
  `last_validation_error` TEXT NULL DEFAULT NULL,
  `last_used_at` TIMESTAMP NULL DEFAULT NULL,
  `created_by` VARCHAR(160) NULL DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_credential_provider_fingerprint` (`provider_id`, `key_fingerprint`),
  KEY `idx_credential_provider` (`provider_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ai_audit_logs` (
  `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
  `actor_email` VARCHAR(160) NULL,
  `action` VARCHAR(80) NOT NULL,
  `resource_type` VARCHAR(60) NOT NULL,
  `resource_id` VARCHAR(80) NULL,
  `detail` JSON NULL,
  `ip_address` VARCHAR(60) NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_audit_created` (`created_at`),
  KEY `idx_audit_action` (`action`),
  KEY `idx_audit_resource` (`resource_type`, `resource_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ai_config_versions` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `assistant` ENUM('user','admin') NOT NULL,
  `config_key` VARCHAR(80) NOT NULL DEFAULT 'assistant',
  `version` INT NOT NULL,
  `status` ENUM('draft','published','archived') NOT NULL DEFAULT 'draft',
  `config` JSON NOT NULL,
  `created_by` VARCHAR(160) NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `published_at` TIMESTAMP NULL DEFAULT NULL,
  UNIQUE KEY `uq_config_version` (`assistant`, `config_key`, `version`),
  KEY `idx_config_status` (`assistant`, `config_key`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
