-- Solo para probar la migración en un Postgres local (no aplicar en Supabase).
-- Imita lo mínimo que Supabase y la Suite ya traen: roles, auth.uid(), storage y acceso por producto.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;

create extension if not exists pgcrypto;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;

create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create or replace function storage.foldername(name text) returns text[] language sql immutable as
$$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema storage to anon, authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
grant execute on function storage.foldername(text) to anon, authenticated;

create table if not exists public.products (
  product_slug text primary key, public_name text, short_description text, app_url text, category text,
  is_active boolean, display_order integer, allows_trial boolean, default_free_usage integer,
  allows_free boolean, created_at timestamptz default now(), updated_at timestamptz default now());

-- Acceso simulado: una tabla dice qué usuario tiene acceso.
create table if not exists public.test_acceso (user_id uuid primary key, estado text);
grant select on public.test_acceso to anon, authenticated;
create or replace function public.get_my_product_access_v2(p_product_slug text)
returns table(access_state text, can_access boolean, access_source text, usage_count integer, usage_limit integer)
language plpgsql stable as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  return query select coalesce(t.estado, 'locked'),
    coalesce(t.estado in ('product_full','bundle_full','suite_full','trial_active'), false),
    'test'::text, 0, 0
  from (select 1) x left join public.test_acceso t on t.user_id = auth.uid();
end $$;
grant usage on schema public to anon, authenticated;
