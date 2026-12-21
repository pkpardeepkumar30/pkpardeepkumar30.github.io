-- Run once in Supabase: SQL Editor → New query → paste → Run.
-- Change the email below if your Admin email is different.

-- 1. A private bucket for admin pages. Private means files are never served without a login.
insert into storage.buckets (id, name, public)
values ('admin', 'admin', false)
on conflict (id) do update set public = false;

-- 2. Only the Admin account may list and read files in it.
--    Uploads come from scripts/admin.mjs with the secret key, so the browser can never write here.
drop policy if exists "Admin can read admin pages" on storage.objects;
create policy "Admin can read admin pages"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'admin'
    and lower(auth.jwt() ->> 'email') = 'pardeep.iitb@gmail.com'
  );
