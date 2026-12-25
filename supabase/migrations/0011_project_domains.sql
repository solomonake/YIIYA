-- Who attached which custom domain. The status route reads it to answer only
-- the owner. Only the server writes it: a caller who could write here could
-- claim a domain that belongs to someone else.
create table public.project_domains (
  domain text primary key check (domain = lower(domain)),
  slug text not null references public.published_projects(slug) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.project_domains enable row level security;
revoke all on public.project_domains from public, anon, authenticated;
grant select on public.project_domains to authenticated;
grant select, insert, delete on public.project_domains to service_role;

create policy "users read their own domains"
  on public.project_domains
  for select
  to authenticated
  using (auth.uid() = user_id);
