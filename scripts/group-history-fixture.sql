-- Empty disposable PostgreSQL 17 only.
do $$ begin
 if current_database() <> 'history_ci' then raise exception 'Disposable database required'; end if;
 create role anon nologin;
 create role authenticated nologin;
 create role service_role nologin;
end $$;
create schema auth;
grant usage on schema auth to authenticated,anon;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb,invited_at timestamptz,email_confirmed_at timestamptz);
insert into auth.users(id) select gen_random_uuid() from generate_series(1,3);
