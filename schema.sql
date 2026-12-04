-- Summenverwaltung MVP: Supabase SQL Editor ausführen.
-- Danach in Authentication > Users einen Admin-Benutzer anlegen und dessen UUID
-- in profiles mit role='admin' eintragen (siehe README).
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'guest' check (role in ('admin','guest')),
  display_name text not null default 'Gast',
  created_at timestamptz not null default now()
);
create table if not exists public.number_settings (
  system text not null check(system in ('2','3')),
  number_id text not null,
  max_total numeric(12,2),
  is_locked boolean not null default false,
  is_half_active boolean not null default false,
  half_started_at timestamptz,
  created_at timestamptz not null default now(),
  primary key(system,number_id)
);
create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id),
  actor_name text not null,
  system text not null check(system in ('2','3')),
  number_id text not null,
  mode text not null,
  amount numeric(12,2) not null check(amount>0),
  source_number text,
  flip boolean not null default false,
  half_bucket boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id),
  actor_name text not null,
  event_type text not null,
  details text not null,
  created_at timestamptz not null default now()
);

-- Vordefinierte Zahlensysteme: 000–999 und 00–99
insert into public.number_settings(system,number_id)
select '3', lpad(g::text,3,'0') from generate_series(0,999) g
on conflict do nothing;
insert into public.number_settings(system,number_id)
select '2', lpad(g::text,2,'0') from generate_series(0,99) g
on conflict do nothing;

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from profiles where id=auth.uid() and role='admin');
$$;

alter table profiles enable row level security;
alter table number_settings enable row level security;
alter table bookings enable row level security;
alter table audit_log enable row level security;

drop policy if exists "read own profile" on profiles;
create policy "read own profile" on profiles for select to authenticated using(id=auth.uid() or public.is_admin());
drop policy if exists "admin profiles" on profiles;
create policy "admin profiles" on profiles for all to authenticated using(public.is_admin()) with check(public.is_admin());
drop policy if exists "admin numbers" on number_settings;
create policy "admin numbers" on number_settings for all to authenticated using(public.is_admin()) with check(public.is_admin());
drop policy if exists "admin bookings" on bookings;
create policy "admin bookings" on bookings for select to authenticated using(public.is_admin());
drop policy if exists "admin logs" on audit_log;
create policy "admin logs" on audit_log for select to authenticated using(public.is_admin());

create or replace function public.write_log(p_type text,p_details text) returns void language plpgsql security definer set search_path=public as $$
declare n text;
begin
 select coalesce(display_name,'Nutzer') into n from profiles where id=auth.uid();
 insert into audit_log(actor_id,actor_name,event_type,details) values(auth.uid(),coalesce(n,'Nutzer'),p_type,p_details);
end $$;

create or replace function public.guest_number_status()
returns table(system text,number_id text,is_locked boolean,is_half_active boolean)
language sql stable security definer set search_path=public as $$
 select ns.system,ns.number_id,ns.is_locked,ns.is_half_active
 from number_settings ns
 where auth.uid() is not null
 order by ns.system,ns.number_id;
$$;

create or replace function public.submit_bookings(p_items jsonb)
returns void language plpgsql security definer set search_path=public as $$
declare item jsonb; s text; n text; a numeric; m text; f boolean; mirror text; nname text; locked boolean; lim numeric; running numeric; h boolean;
begin
 if auth.uid() is null then raise exception 'Bitte anmelden.'; end if;
 if public.is_admin() then null; end if;
 select coalesce(display_name,'Gast') into nname from profiles where id=auth.uid();
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Keine Eingaben vorhanden.'; end if;
 for item in select * from jsonb_array_elements(p_items) loop
   s:=item->>'system'; n:=item->>'number_id'; a:=(item->>'amount')::numeric; m:=item->>'mode'; f:=coalesce((item->>'flip')::boolean,false);
   if s not in ('2','3') or a<=0 then raise exception 'Ungültige Eingabe.'; end if;
   if (s='3' and (n !~ '^[0-9]{3}$' or m not in ('Gerade','Flex','6er-Kombi'))) or (s='2' and (n !~ '^[0-9]{2}$' or m not in ('Oben','Unten','O/U'))) then raise exception 'Ungültige Zahl oder Kategorie.'; end if;
   mirror:=reverse(n);
   if s='2' and m='O/U' then
     perform public.insert_one(s,n,'Oben',a,n,f,nname);
     perform public.insert_one(s,n,'Unten',a,n,f,nname);
   else
     perform public.insert_one(s,n,m,a,n,f,nname);
   end if;
   if f and mirror<>n then
     if s='2' and m='O/U' then
       perform public.insert_one(s,mirror,'Oben',a,n,f,nname);
       perform public.insert_one(s,mirror,'Unten',a,n,f,nname);
     else
       perform public.insert_one(s,mirror,m,a,n,f,nname);
     end if;
   end if;
   perform public.write_log('Buchung',s||'-stellig · '||n||' · '||m||' · '||a||' €'||case when f then ' · Flip '||mirror else '' end);
 end loop;
end $$;

create or replace function public.insert_one(s text,n text,m text,a numeric,src text,f boolean,nname text)
returns void language plpgsql security definer set search_path=public as $$
declare st number_settings%rowtype; cur numeric; effective numeric; bucket boolean;
begin
 insert into number_settings(system,number_id) values(s,n) on conflict do nothing;
 select * into st from number_settings where system=s and number_id=n for update;
 if st.is_locked then raise exception 'Die Zahl % ist gesperrt.',n; end if;
 select coalesce(sum(amount),0) into cur from bookings where system=s and number_id=n;
 effective:=case when s='3' and m='6er-Kombi' then a*6 else a end;
 if st.max_total is not null and cur+effective>st.max_total then raise exception 'Limit für Zahl % würde überschritten.',n; end if;
 bucket:=st.is_half_active and st.half_started_at is not null and now()>=st.half_started_at;
 insert into bookings(actor_id,actor_name,system,number_id,mode,amount,source_number,flip,half_bucket)
 values(auth.uid(),nname,s,n,m,effective,src,f,bucket);
 if st.max_total is not null and cur+effective>=st.max_total then
   update number_settings set is_locked=true where system=s and number_id=n;
   perform public.write_log('Automatische Sperre','Zahl '||n||' hat ihr Limit erreicht.');
 end if;
end $$;

create or replace function public.admin_upsert_number(p_system text,p_number_id text,p_limit numeric default null)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.is_admin() then raise exception 'Nur Admin.'; end if;
 insert into number_settings(system,number_id,max_total) values(p_system,p_number_id,p_limit)
 on conflict(system,number_id) do update set max_total=excluded.max_total;
 perform public.write_log('Zahl/Limit geändert',p_system||' · '||p_number_id||' · Limit: '||coalesce(p_limit::text,'kein Limit'));
end $$;

create or replace function public.admin_set_lock(p_system text,p_number_id text,p_locked boolean)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.is_admin() then raise exception 'Nur Admin.'; end if;
 update number_settings set is_locked=p_locked where system=p_system and number_id=p_number_id;
 perform public.write_log(case when p_locked then 'Manuell gesperrt' else 'Entsperrt' end,p_system||' · '||p_number_id);
end $$;

-- Admin-only RLS, RPCs und Append-only-Protokoll. Kein Gastzugriff auf Buchungen/Summen.
create or replace function public.admin_set_half(p_system text,p_number_id text,p_active boolean)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.is_admin() then raise exception 'Nur Admin.'; end if;
 update number_settings set is_half_active=p_active,half_started_at=case when p_active then now() else half_started_at end
 where system=p_system and number_id=p_number_id;
 perform public.write_log(case when p_active then '50%-Markierung aktiviert' else '50%-Markierung deaktiviert' end,p_system||' · '||p_number_id);
end $$;

revoke all on function public.insert_one(text,text,text,numeric,text,boolean,text) from public,anon,authenticated;\nrevoke all on function public.write_log(text,text) from public,anon,authenticated;
grant execute on function public.guest_number_status() to authenticated;
grant execute on function public.submit_bookings(jsonb) to authenticated;
grant execute on function public.admin_upsert_number(text,text,numeric) to authenticated;
grant execute on function public.admin_set_lock(text,text,boolean) to authenticated;
grant execute on function public.admin_set_half(text,text,boolean) to authenticated;
