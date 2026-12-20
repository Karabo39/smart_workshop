begin;

create schema if not exists workshop_private;
revoke all on schema workshop_private from public, anon, authenticated;
grant usage on schema workshop_private to authenticated;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 240),
  created_at timestamptz not null default now()
);

create table public.organization_members (
  organization_id uuid not null references public.organizations(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','manager','receptionist','technician','quality_inspector')),
  primary key (organization_id,user_id)
);
create index organization_members_user on public.organization_members(user_id,organization_id);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null check (length(btrim(name)) between 1 and 240),
  type text not null check (type in ('Individual','Business','Fleet')),
  email text,
  phone text,
  company text,
  address text,
  unique (organization_id,id)
);

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  customer_id uuid not null,
  registration text not null check (length(btrim(registration)) between 1 and 240),
  vin text,
  make text not null check (length(btrim(make)) between 1 and 240),
  model text not null check (length(btrim(model)) between 1 and 240),
  year integer check (year between 1886 and 2100),
  colour text,
  unique (organization_id,id),
  foreign key (organization_id,customer_id) references public.customers(organization_id,id)
);
create unique index vehicles_registration on public.vehicles(organization_id,upper(regexp_replace(registration,'\s+','','g')));
create index vehicles_customer on public.vehicles(organization_id,customer_id);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  vehicle_id uuid not null,
  reference text not null,
  intake_at timestamptz not null default now(),
  due_date date,
  technician text,
  mileage integer check (mileage between 0 and 9999999),
  fuel text check (fuel in ('','Empty','¼','½','¾','Full')),
  damage text not null check (length(btrim(damage)) between 1 and 3000),
  condition text check (length(condition) <= 3000),
  accessories text check (length(accessories) <= 3000),
  unique (organization_id,id),
  unique (organization_id,reference),
  foreign key (organization_id,vehicle_id) references public.vehicles(organization_id,id)
);
create index bookings_vehicle on public.bookings(organization_id,vehicle_id);

create type public.workshop_job_status as enum (
  'Booked','Checked In','Awaiting Inspection','Inspection in Progress',
  'Awaiting Customer Approval','Approved','Work in Progress','Awaiting Parts',
  'Quality Check','Ready for Collection','Collected','Cancelled','On Hold'
);

create table public.job_cards (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  booking_id uuid not null,
  number text not null,
  status public.workshop_job_status not null default 'Checked In',
  confirmed boolean not null default false,
  notes text not null default '' check (length(notes) <= 3000),
  cancellation_reason text check (length(cancellation_reason) <= 3000),
  unique (organization_id,id),
  unique (organization_id,number),
  unique (organization_id,booking_id),
  foreign key (organization_id,booking_id) references public.bookings(organization_id,id),
  check (status <> 'Cancelled' or length(btrim(coalesce(cancellation_reason,''))) > 0)
);

create table public.job_status_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  job_id uuid not null,
  actor_id uuid references auth.users(id) on delete set null,
  status public.workshop_job_status not null,
  cancellation_reason text,
  occurred_at timestamptz not null default now(),
  foreign key (organization_id,job_id) references public.job_cards(organization_id,id)
);
create index job_status_events_job on public.job_status_events(organization_id,job_id,occurred_at);

create table workshop_private.reference_counters (
  organization_id uuid not null references public.organizations(id),
  reference_year integer not null,
  last_number bigint not null,
  primary key (organization_id,reference_year)
);
alter table workshop_private.reference_counters enable row level security;

create function workshop_private.can_access(workshop uuid, allowed_roles text[] default null)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members member
    where member.organization_id = workshop and member.user_id = (select auth.uid())
      and (allowed_roles is null or member.role = any(allowed_roles))
  );
$$;

revoke execute on function workshop_private.can_access(uuid,text[]) from public, anon, authenticated;
grant execute on function workshop_private.can_access(uuid,text[]) to authenticated;

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;

revoke all on public.organizations, public.organization_members, public.customers, public.vehicles,
  public.bookings, public.job_cards, public.job_status_events from public, anon, authenticated;
grant select on public.organizations, public.organization_members, public.customers, public.vehicles,
  public.bookings, public.job_cards, public.job_status_events to authenticated;
grant insert on public.customers, public.vehicles to authenticated;

create policy organizations_read on public.organizations for select to authenticated
  using (workshop_private.can_access(id));
create policy memberships_read on public.organization_members for select to authenticated
  using (user_id = (select auth.uid()) or workshop_private.can_access(organization_id,array['owner','manager']));

do $$
declare relation text;
begin
  foreach relation in array array['customers','vehicles','bookings','job_cards','job_status_events']
  loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('create policy workshop_read on public.%I for select to authenticated using (workshop_private.can_access(organization_id))', relation);
  end loop;
  foreach relation in array array['customers','vehicles']
  loop
    execute format('create policy workshop_intake on public.%I for insert to authenticated with check (workshop_private.can_access(organization_id,array[''owner'',''manager'',''receptionist'']))', relation);
  end loop;
end
$$;

-- Privileged routines live outside the Data API schema and check the caller explicitly.
create function workshop_private.create_workshop(workshop_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare workshop uuid;
declare actor uuid := auth.uid();
begin
  if actor is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception 'Sign in to register a workshop' using errcode = '42501';
  end if;
  insert into public.organizations(name) values (btrim(workshop_name)) returning id into workshop;
  insert into public.organization_members(organization_id,user_id,role) values (workshop,actor,'owner');
  return workshop;
end
$$;

create function workshop_private.book_vehicle(workshop_id uuid, intake jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  booking uuid;
  job uuid;
  serial bigint;
  booking_year integer := extract(year from now() at time zone 'Africa/Johannesburg');
  suffix text;
begin
  if not workshop_private.can_access(workshop_id,array['owner','manager','receptionist']) then
    raise exception 'Workshop intake permission required' using errcode = '42501';
  end if;
  insert into workshop_private.reference_counters as counter values (workshop_id,booking_year,1)
    on conflict (organization_id,reference_year) do update set last_number = counter.last_number + 1
    returning last_number into serial;
  suffix := booking_year || '-' || lpad(serial::text,greatest(5,length(serial::text)),'0');
  insert into public.bookings(organization_id,vehicle_id,reference,due_date,technician,mileage,fuel,damage,condition,accessories)
    values (workshop_id,(intake->>'vehicle_id')::uuid,'BK-'||suffix,(intake->>'due_date')::date,
      intake->>'technician',(intake->>'mileage')::integer,intake->>'fuel',intake->>'damage',
      intake->>'condition',intake->>'accessories')
    returning id into booking;
  insert into public.job_cards(organization_id,booking_id,number)
    values (workshop_id,booking,'JC-'||suffix) returning id into job;
  insert into public.job_status_events(organization_id,job_id,actor_id,status)
    values (workshop_id,job,auth.uid(),'Checked In');
  return job;
end
$$;

create function workshop_private.update_workshop_job(workshop_id uuid, job_id uuid, changes jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare current_job public.job_cards;
declare next_status public.workshop_job_status;
declare reason text;
begin
  if not workshop_private.can_access(workshop_id,array['owner','manager','receptionist','technician','quality_inspector']) then
    raise exception 'Workshop job permission required' using errcode = '42501';
  end if;
  select * into current_job from public.job_cards where id = job_id and organization_id = workshop_id for update;
  if not found then raise exception 'Job card not found'; end if;
  next_status := coalesce((changes->>'status')::public.workshop_job_status,current_job.status);
  reason := current_job.cancellation_reason;
  if next_status is distinct from current_job.status then
    if current_job.status in ('Collected','Cancelled') then raise exception 'This job is closed'; end if;
    if not current_job.confirmed and next_status not in ('Booked','Checked In','Awaiting Inspection','Inspection in Progress','Awaiting Customer Approval','On Hold','Cancelled') then
      raise exception 'The job requires quotation approval before repair';
    end if;
    if next_status in ('Ready for Collection','Collected') then raise exception 'Quality control and handover are required'; end if;
    if next_status = 'Cancelled' then
      if not workshop_private.can_access(workshop_id,array['owner','manager']) then
        raise exception 'Owner or manager permission required to cancel' using errcode = '42501';
      end if;
      reason := nullif(btrim(changes->>'cancellation_reason'),'');
      if reason is null then raise exception 'Enter a reason to cancel this job'; end if;
    end if;
    insert into public.job_status_events(organization_id,job_id,actor_id,status,cancellation_reason)
      values (workshop_id,job_id,auth.uid(),next_status,reason);
  end if;
  update public.job_cards set status = next_status, notes = coalesce(changes->>'notes',notes),
    cancellation_reason = reason where id = job_id and organization_id = workshop_id;
  return job_id;
end
$$;

create function public.create_workshop(workshop_name text)
returns uuid language sql security invoker set search_path = ''
as $$ select workshop_private.create_workshop(workshop_name); $$;
create function public.book_vehicle(workshop_id uuid, intake jsonb)
returns uuid language sql security invoker set search_path = ''
as $$ select workshop_private.book_vehicle(workshop_id,intake); $$;
create function public.update_workshop_job(workshop_id uuid, job_id uuid, changes jsonb)
returns uuid language sql security invoker set search_path = ''
as $$ select workshop_private.update_workshop_job(workshop_id,job_id,changes); $$;

revoke execute on function workshop_private.create_workshop(text), workshop_private.book_vehicle(uuid,jsonb),
  workshop_private.update_workshop_job(uuid,uuid,jsonb), public.create_workshop(text),
  public.book_vehicle(uuid,jsonb), public.update_workshop_job(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function workshop_private.create_workshop(text), workshop_private.book_vehicle(uuid,jsonb),
  workshop_private.update_workshop_job(uuid,uuid,jsonb), public.create_workshop(text),
  public.book_vehicle(uuid,jsonb), public.update_workshop_job(uuid,uuid,jsonb) to authenticated;

commit;
