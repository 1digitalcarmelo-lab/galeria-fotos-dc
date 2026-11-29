-- Pruebas de permisos de la Galería de Fotos (Postgres local con stubs_supabase_local.sql).
-- Cada bloque espera un resultado; si algo no da lo esperado, corta con error.
\set ON_ERROR_STOP on
set client_min_messages = warning;

insert into auth.users values
  ('11111111-1111-1111-1111-111111111111', 'aurora@test'),
  ('22222222-2222-2222-2222-222222222222', 'otro@test'),
  ('33333333-3333-3333-3333-333333333333', 'vencido@test');
insert into public.test_acceso values
  ('11111111-1111-1111-1111-111111111111', 'trial_active'),
  ('22222222-2222-2222-2222-222222222222', 'suite_full'),
  ('33333333-3333-3333-3333-333333333333', 'trial_expired');

create or replace function pg_temp.como(uid text, rol text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), false);
  execute format('set role %I', rol);
end $$;

-- 1. Aurora (prueba activa) crea su estudio y publica.
select pg_temp.como('11111111-1111-1111-1111-111111111111', 'authenticated');
insert into public.galeria_estudios (user_id, slug, datos)
  values ('11111111-1111-1111-1111-111111111111', 'estudio-aurora', '{"studio":"Estudio Aurora"}');
insert into public.galeria_publicas (user_id, slug, datos)
  values ('11111111-1111-1111-1111-111111111111', 'estudio-aurora', '{"studio":"Estudio Aurora","pages":[]}');
insert into storage.objects (bucket_id, name) values ('galeria-fotos', '11111111-1111-1111-1111-111111111111/a1/1.jpg');
reset role;

-- 2. Aurora no puede crear un estudio a nombre de otro ni subir a otra carpeta.
select pg_temp.como('11111111-1111-1111-1111-111111111111', 'authenticated');
do $$ begin
  begin
    insert into public.galeria_estudios (user_id, slug) values ('22222222-2222-2222-2222-222222222222', 'robado');
    raise exception 'FALLA: creó un estudio ajeno';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects (bucket_id, name) values ('galeria-fotos', '22222222-2222-2222-2222-222222222222/x/1.jpg');
    raise exception 'FALLA: subió a carpeta ajena';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 3. Usuario con prueba vencida no puede crear estudio ni subir fotos.
select pg_temp.como('33333333-3333-3333-3333-333333333333', 'authenticated');
do $$ begin
  begin
    insert into public.galeria_estudios (user_id, slug) values ('33333333-3333-3333-3333-333333333333', 'vencido');
    raise exception 'FALLA: vencido creó estudio';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects (bucket_id, name) values ('galeria-fotos', '33333333-3333-3333-3333-333333333333/x/1.jpg');
    raise exception 'FALLA: vencido subió fotos';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 4. Una familia (anon) lee la página publicada y manda un pedido, pero no ve pedidos ni datos privados.
select pg_temp.como(null, 'anon');
do $$ declare n int; begin
  select count(*) into n from public.galeria_publicas where slug = 'estudio-aurora';
  if n <> 1 then raise exception 'FALLA: anon no lee la página publicada'; end if;
  insert into public.galeria_pedidos (user_id, codigo, tipo, estado, datos)
    values ('11111111-1111-1111-1111-111111111111', 'P-TEST1', 'pedido', 'nuevo', '{"kid":"Mateo"}');
  begin
    insert into public.galeria_pedidos (user_id, codigo, tipo, estado)
      values ('11111111-1111-1111-1111-111111111111', 'P-TEST2', 'pedido', 'pagado');
    raise exception 'FALLA: anon creó un pedido ya pagado';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.galeria_pedidos;
    raise exception 'FALLA: anon puede leer pedidos';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.galeria_estudios;
    raise exception 'FALLA: anon puede leer estudios';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 5. No se puede mandar pedidos a un estudio que no publicó.
insert into public.galeria_estudios (user_id, slug) values ('22222222-2222-2222-2222-222222222222', 'otro-estudio');
select pg_temp.como(null, 'anon');
do $$ begin
  begin
    insert into public.galeria_pedidos (user_id, codigo) values ('22222222-2222-2222-2222-222222222222', 'P-X');
    raise exception 'FALLA: pedido a estudio sin publicar';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 6. El dueño ve su pedido y lo marca pagado; otro fotógrafo no lo ve ni lo toca.
select pg_temp.como('11111111-1111-1111-1111-111111111111', 'authenticated');
do $$ declare n int; begin
  select count(*) into n from public.galeria_pedidos;
  if n <> 1 then raise exception 'FALLA: el dueño ve % pedidos', n; end if;
  update public.galeria_pedidos set estado = 'pagado' where codigo = 'P-TEST1';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FALLA: el dueño no pudo marcar pagado'; end if;
end $$;
reset role;
select pg_temp.como('22222222-2222-2222-2222-222222222222', 'authenticated');
do $$ declare n int; begin
  select count(*) into n from public.galeria_pedidos;
  if n <> 0 then raise exception 'FALLA: otro fotógrafo ve pedidos ajenos'; end if;
  update public.galeria_pedidos set estado = 'entregado';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA: otro fotógrafo cambió un pedido ajeno'; end if;
  select count(*) into n from public.galeria_estudios;
  if n <> 1 then raise exception 'FALLA: otro fotógrafo ve % estudios', n; end if;
end $$;
reset role;

-- 7. Cambiar la dirección del estudio actualiza la copia publicada.
select pg_temp.como('11111111-1111-1111-1111-111111111111', 'authenticated');
update public.galeria_estudios set slug = 'aurora-fotos' where user_id = '11111111-1111-1111-1111-111111111111';
reset role;
do $$ declare s text; begin
  select slug into s from public.galeria_publicas where user_id = '11111111-1111-1111-1111-111111111111';
  if s <> 'aurora-fotos' then raise exception 'FALLA: la copia publicada quedó con %', s; end if;
end $$;

-- 8. El producto quedó cargado.
do $$ begin
  if not exists (select 1 from public.products where product_slug = 'galeria-fotos' and allows_trial) then
    raise exception 'FALLA: falta el producto galeria-fotos';
  end if;
end $$;

select 'TODAS LAS PRUEBAS DE PERMISOS PASARON' as resultado;
