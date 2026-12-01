-- Migration: 20261201_add_comment_reply.sql
-- Adiciona colunas de resposta da equipe (admin_reply, replied_by, replied_at) na tabela lesson_comment.

ALTER TABLE lesson_comment ADD COLUMN IF NOT EXISTS admin_reply TEXT;
ALTER TABLE lesson_comment ADD COLUMN IF NOT EXISTS replied_by INTEGER REFERENCES admin(id) ON DELETE SET NULL;
ALTER TABLE lesson_comment ADD COLUMN IF NOT EXISTS replied_at TIMESTAMP;
