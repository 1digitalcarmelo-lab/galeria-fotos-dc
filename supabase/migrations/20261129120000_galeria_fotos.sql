-- =========================================================================
-- Galería de Fotos (producto: galeria-fotos) · Digital Carmelo Apps Core
--
-- Qué guarda:
--   galeria_estudios  → todo lo del fotógrafo (marca, precios, páginas, álbumes).
--                       Solo lo ve y lo cambia el dueño.
--   galeria_publicas  → la copia publicada que lee la página de las familias.
--                       Lectura pública; escribe solo el dueño con acceso vigente.
--   galeria_pedidos   → pedidos y selecciones que mandan las familias (sin cuenta).
--                       Solo el fotógrafo los ve y les cambia el estado.
--   bucket galeria-fotos → vistas previas con marca de agua (lectura pública).
--                       Cada fotógrafo escribe solo en su carpeta: {user_id}/...
--
-- No se guardan originales: el navegador del fotógrafo achica las fotos y les
-- pone la marca de agua antes de subirlas.
-- =========================================================================

-- ---------- Producto en la Suite ----------
-- Revisar app_url antes de aplicar (subdominio final de la galería).
insert into public.products
  (product_slug, public_name, short_description, app_url, category, is_active,
   display_order, allows_trial, default_free_usage, allows_free)
values
  ('galeria-fotos', 'Galería de Fotos',
   'Tu página para vender fotos de actos, comuniones, partidos y eventos, con tu marca.',
   'https://galeria.digitalcarmelo.com/', 'creadores', true, 200, true, 1, false)
on conflict (product_slug) do nothing;

-- ---------- Acceso vigente (Suite, bundle, producto o prueba) ----------
create or replace function public.galeria_tiene_acceso()
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    return false;
  end if;
  return exists (
    select 1
    from public.get_my_product_access_v2('galeria-fotos') a
    where a.can_access
      and a.access_state in ('product_full', 'bundle_full', 'suite_full', 'trial_active')
  );
exception when others then
  return false;
end;
$$;

revoke all on function public.galeria_tiene_acceso() from public;
-- Supabase da EXECUTE a anon por defecto en funciones nuevas de public: se lo sacamos.
revoke execute on function public.galeria_tiene_acceso() from anon;
grant execute on function public.galeria_tiene_acceso() to authenticated;

-- ---------- Tablas ----------
create table if not exists public.galeria_estudios (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  slug       text not null unique
             check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 60),
  datos      jsonb not null default '{}'::jsonb
             check (jsonb_typeof(datos) = 'object' and pg_column_size(datos) < 2000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.galeria_estudios is
  'Galería de Fotos: datos completos del fotógrafo (marca, precios, páginas y álbumes). Solo el dueño.';

create table if not exists public.galeria_publicas (
  user_id    uuid primary key references public.galeria_estudios(user_id) on delete cascade,
  slug       text not null unique references public.galeria_estudios(slug) on update cascade on delete cascade,
  datos      jsonb not null default '{}'::jsonb
             check (jsonb_typeof(datos) = 'object' and pg_column_size(datos) < 2000000),
  updated_at timestamptz not null default now()
);

comment on table public.galeria_publicas is
  'Galería de Fotos: copia publicada que lee la página de las familias (lectura pública).';

create table if not exists public.galeria_pedidos (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.galeria_estudios(user_id) on delete cascade,
  codigo     text not null check (char_length(codigo) between 3 and 20),
  tipo       text not null default 'pedido' check (tipo in ('pedido', 'seleccion')),
  estado     text not null default 'nuevo' check (estado in ('nuevo', 'pagado', 'entregado', 'seleccion')),
  datos      jsonb not null default '{}'::jsonb
             check (jsonb_typeof(datos) = 'object' and pg_column_size(datos) < 32768),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.galeria_pedidos is
  'Galería de Fotos: pedidos y selecciones de las familias. Crean sin cuenta; ve y edita solo el fotógrafo.';

create index if not exists galeria_pedidos_user_fecha_idx
  on public.galeria_pedidos (user_id, created_at desc);

-- ---------- updated_at ----------
create or replace function public.galeria_touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists galeria_estudios_touch on public.galeria_estudios;
create trigger galeria_estudios_touch before update on public.galeria_estudios
  for each row execute function public.galeria_touch_updated_at();

drop trigger if exists galeria_publicas_touch on public.galeria_publicas;
create trigger galeria_publicas_touch before update on public.galeria_publicas
  for each row execute function public.galeria_touch_updated_at();

drop trigger if exists galeria_pedidos_touch on public.galeria_pedidos;
create trigger galeria_pedidos_touch before update on public.galeria_pedidos
  for each row execute function public.galeria_touch_updated_at();

-- Las familias solo pueden crear pedidos nuevos o selecciones; el resto lo decide el fotógrafo.
create or replace function public.galeria_pedido_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists galeria_pedidos_guard on public.galeria_pedidos;
create trigger galeria_pedidos_guard before update on public.galeria_pedidos
  for each row execute function public.galeria_pedido_guard();

-- ---------- RLS ----------
alter table public.galeria_estudios enable row level security;
alter table public.galeria_publicas enable row level security;
alter table public.galeria_pedidos  enable row level security;

-- Estudios: solo el dueño. Crear y cambiar exige acceso vigente.
drop policy if exists galeria_estudios_select on public.galeria_estudios;
create policy galeria_estudios_select on public.galeria_estudios
  for select to authenticated using (user_id = auth.uid());

drop policy if exists galeria_estudios_insert on public.galeria_estudios;
create policy galeria_estudios_insert on public.galeria_estudios
  for insert to authenticated with check (user_id = auth.uid() and public.galeria_tiene_acceso());

drop policy if exists galeria_estudios_update on public.galeria_estudios;
create policy galeria_estudios_update on public.galeria_estudios
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.galeria_tiene_acceso());

drop policy if exists galeria_estudios_delete on public.galeria_estudios;
create policy galeria_estudios_delete on public.galeria_estudios
  for delete to authenticated using (user_id = auth.uid());

-- Públicas: cualquiera lee; el dueño con acceso vigente escribe.
drop policy if exists galeria_publicas_select on public.galeria_publicas;
create policy galeria_publicas_select on public.galeria_publicas
  for select to anon, authenticated using (true);

drop policy if exists galeria_publicas_insert on public.galeria_publicas;
create policy galeria_publicas_insert on public.galeria_publicas
  for insert to authenticated with check (user_id = auth.uid() and public.galeria_tiene_acceso());

drop policy if exists galeria_publicas_update on public.galeria_publicas;
create policy galeria_publicas_update on public.galeria_publicas
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.galeria_tiene_acceso());

drop policy if exists galeria_publicas_delete on public.galeria_publicas;
create policy galeria_publicas_delete on public.galeria_publicas
  for delete to authenticated using (user_id = auth.uid());

-- Pedidos: las familias crean (solo para estudios publicados); el dueño ve, cambia y borra.
drop policy if exists galeria_pedidos_insert_familia on public.galeria_pedidos;
create policy galeria_pedidos_insert_familia on public.galeria_pedidos
  for insert to anon, authenticated
  with check (
    (estado = 'nuevo' and tipo = 'pedido' or estado = 'seleccion' and tipo = 'seleccion')
    and exists (select 1 from public.galeria_publicas p where p.user_id = galeria_pedidos.user_id)
  );

drop policy if exists galeria_pedidos_insert_dueno on public.galeria_pedidos;
create policy galeria_pedidos_insert_dueno on public.galeria_pedidos
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists galeria_pedidos_select on public.galeria_pedidos;
create policy galeria_pedidos_select on public.galeria_pedidos
  for select to authenticated using (user_id = auth.uid());

drop policy if exists galeria_pedidos_update on public.galeria_pedidos;
create policy galeria_pedidos_update on public.galeria_pedidos
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists galeria_pedidos_delete on public.galeria_pedidos;
create policy galeria_pedidos_delete on public.galeria_pedidos
  for delete to authenticated using (user_id = auth.uid());

-- Supabase da todos los permisos (incluido TRUNCATE) a anon y authenticated por
-- defecto en tablas nuevas de public. Los sacamos y damos solo lo necesario.
revoke all on public.galeria_estudios, public.galeria_publicas, public.galeria_pedidos from anon, authenticated;
revoke execute on function public.galeria_touch_updated_at() from public, anon, authenticated;
revoke execute on function public.galeria_pedido_guard() from public, anon, authenticated;

grant select on public.galeria_publicas to anon, authenticated;
grant select, insert, update, delete on public.galeria_estudios to authenticated;
grant insert, update, delete on public.galeria_publicas to authenticated;
grant insert on public.galeria_pedidos to anon;
grant select, insert, update, delete on public.galeria_pedidos to authenticated;

-- ---------- Fotos (Storage) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('galeria-fotos', 'galeria-fotos', true, 3145728,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists galeria_fotos_select on storage.objects;
create policy galeria_fotos_select on storage.objects
  for select to authenticated
  using (bucket_id = 'galeria-fotos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists galeria_fotos_insert on storage.objects;
create policy galeria_fotos_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'galeria-fotos'
              and (storage.foldername(name))[1] = auth.uid()::text
              and public.galeria_tiene_acceso());

drop policy if exists galeria_fotos_update on storage.objects;
create policy galeria_fotos_update on storage.objects
  for update to authenticated
  using (bucket_id = 'galeria-fotos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'galeria-fotos'
              and (storage.foldername(name))[1] = auth.uid()::text
              and public.galeria_tiene_acceso());

drop policy if exists galeria_fotos_delete on storage.objects;
create policy galeria_fotos_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'galeria-fotos' and (storage.foldername(name))[1] = auth.uid()::text);
