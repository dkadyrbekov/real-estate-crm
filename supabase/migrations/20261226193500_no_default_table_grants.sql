-- Новая таблица закрыта для API, пока миграция явно не выдаст права: в CRM есть колонки, которые видны не всем.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
