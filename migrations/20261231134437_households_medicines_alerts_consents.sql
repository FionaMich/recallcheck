-- Households, the medicines they watch, their alerts, and who may help.
-- Privacy layer one: the pipeline only ever sees opaque IDs. A household label is a nickname, never required.
--
-- Who can do what:
--   the owner       everything on their household and medicines; reads, marks as seen and deletes alerts
--   a caregiver     with a consent that is not revoked: reads the household and its alerts, corrects its medicines
--   the agents      as service_role, signed with IAM: read medicines, write alerts
--   anyone else     nothing. Recall notices and receipts are public and are not stored here.

create table public.households (
  id           uuid primary key default gen_random_uuid(),
  owner_id     text not null default auth.uid() references auth."user"(id) on delete cascade,
  label        text check (char_length(label) <= 40),
  market       text not null check (market in ('US', 'CA', 'AU', 'IE', 'EU')),
  email_alerts boolean not null default true,
  created_at   timestamptz not null default now(),
  -- What the tables below point at, so a row can never name another owner's household or another market.
  unique (id, owner_id, market)
);
create index households_owner_idx on public.households (owner_id);

create table public.caregiver_consents (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  owner_id     text not null default auth.uid(),
  market       text not null,
  caregiver_id text not null references auth."user"(id) on delete cascade,
  granted_at   timestamptz not null default now(),
  revoked_at   timestamptz,
  unique (household_id, caregiver_id),
  foreign key (household_id, owner_id, market) references public.households (id, owner_id, market) on delete cascade
);
create index caregiver_consents_caregiver_idx on public.caregiver_consents (caregiver_id);
create index caregiver_consents_household_idx on public.caregiver_consents (household_id, owner_id, market);

create table public.medicines (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  owner_id     text not null default auth.uid(),
  market       text not null,
  code_system  text check (code_system in ('NDC', 'DIN', 'ARTG', 'GTIN')),
  product_code text check (char_length(product_code) <= 40),
  -- Comparable form of the code (an 11-digit NDC's first 9 digits), computed by the client.
  product_key  text check (char_length(product_key) <= 40),
  lot          text check (char_length(lot) <= 30),
  name         text check (char_length(name) <= 80),
  created_at   timestamptz not null default now(),
  check (product_code is not null or name is not null),
  foreign key (household_id, owner_id, market) references public.households (id, owner_id, market) on delete cascade
);
create index medicines_household_idx on public.medicines (household_id, owner_id, market);
create index medicines_owner_idx on public.medicines (owner_id);
create index medicines_product_key_idx on public.medicines (product_key);
create index medicines_uncoded_idx on public.medicines (market) where product_code is null;

create table public.alerts (
  -- Derived by the Signer from the notice and the medicine, so a retry can never alert twice.
  id             uuid primary key,
  household_id   uuid not null,
  owner_id       text not null,
  market         text not null,
  medicine_id    uuid not null, -- no foreign key: the alert outlives the medicine being removed
  notice_hash    text not null,
  receipt_hash   text not null,
  notice_title   text,
  notice_url     text,
  verdict        text not null check (verdict in ('match', 'check_lot', 'name_candidate')),
  checker_stance text not null check (checker_stance in ('agree', 'disagree', 'unsure', 'not_run')),
  checker_reason text,
  message        text,
  message_status text not null check (message_status in ('drafting', 'published', 'held_for_review')),
  seen_at        timestamptz,
  created_at     timestamptz not null default now(),
  foreign key (household_id, owner_id, market) references public.households (id, owner_id, market) on delete cascade
);
create index alerts_household_idx on public.alerts (household_id, owner_id, market);
create index alerts_owner_idx on public.alerts (owner_id);

alter table public.households enable row level security;
alter table public.caregiver_consents enable row level security;
alter table public.medicines enable row level security;
alter table public.alerts enable row level security;

-- Consents: the owner grants and revokes; the caregiver sees theirs and can walk away by deleting it.
create policy "read_own_or_named" on public.caregiver_consents for select to authenticated
  using ((select auth.uid()) in (owner_id, caregiver_id));
create policy "owner_insert" on public.caregiver_consents for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "owner_update" on public.caregiver_consents for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "delete_own_or_named" on public.caregiver_consents for delete to authenticated
  using ((select auth.uid()) in (owner_id, caregiver_id));

create policy "read_own_or_cared_for" on public.households for select to authenticated
  using ((select auth.uid()) = owner_id
    or id in (select c.household_id from public.caregiver_consents c where c.caregiver_id = (select auth.uid()) and c.revoked_at is null));
create policy "owner_insert" on public.households for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "owner_update" on public.households for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "owner_delete" on public.households for delete to authenticated
  using ((select auth.uid()) = owner_id);

create policy "read_own_or_cared_for" on public.medicines for select to authenticated
  using ((select auth.uid()) = owner_id
    or household_id in (select c.household_id from public.caregiver_consents c where c.caregiver_id = (select auth.uid()) and c.revoked_at is null));
create policy "owner_insert" on public.medicines for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "update_own_or_cared_for" on public.medicines for update to authenticated
  using ((select auth.uid()) = owner_id
    or household_id in (select c.household_id from public.caregiver_consents c where c.caregiver_id = (select auth.uid()) and c.revoked_at is null))
  with check ((select auth.uid()) = owner_id
    or household_id in (select c.household_id from public.caregiver_consents c where c.caregiver_id = (select auth.uid()) and c.revoked_at is null));
create policy "owner_delete" on public.medicines for delete to authenticated
  using ((select auth.uid()) = owner_id);

create policy "read_own_or_cared_for" on public.alerts for select to authenticated
  using ((select auth.uid()) = owner_id
    or household_id in (select c.household_id from public.caregiver_consents c where c.caregiver_id = (select auth.uid()) and c.revoked_at is null));
create policy "owner_update" on public.alerts for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "owner_delete" on public.alerts for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- Column grants: nobody can move a row to another household or owner, or rewrite what an alert says.
grant select, delete on public.households, public.caregiver_consents, public.medicines, public.alerts to authenticated;
grant insert (label, market, email_alerts), update (label, email_alerts) on public.households to authenticated;
grant insert (household_id, market, caregiver_id), update (revoked_at) on public.caregiver_consents to authenticated;
grant insert (household_id, market, code_system, product_code, product_key, lot, name),
  update (code_system, product_code, product_key, lot, name) on public.medicines to authenticated;
grant update (seen_at) on public.alerts to authenticated;

-- The agents.
grant select, insert, update on public.households, public.medicines, public.alerts to service_role;
