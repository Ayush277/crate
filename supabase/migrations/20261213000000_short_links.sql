-- Short share links (decision 0073). Each link's file is encrypted in the browser before upload;
-- the key lives only in the link's #fragment, so this bucket holds bytes nobody here can read.
-- The bucket is public (anyone with a link downloads its encrypted bytes by id); only signed-in
-- people can add a file, each name is a 16-character random id, and only its maker can delete it.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shares', 'shares', true, 10485760, array['application/octet-stream'])
on conflict (id) do nothing;

create policy "Signed-in people add short-link files" on storage.objects for insert to authenticated
  with check (bucket_id = 'shares' and name ~ '^[A-Za-z0-9_-]{16}$');

create policy "People see their own short-link files" on storage.objects for select to authenticated
  using (bucket_id = 'shares' and owner_id = (select auth.uid())::text);

create policy "People delete their own short-link files" on storage.objects for delete to authenticated
  using (bucket_id = 'shares' and owner_id = (select auth.uid())::text);
