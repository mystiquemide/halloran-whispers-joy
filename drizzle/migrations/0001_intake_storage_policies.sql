create policy "Owners read intake" on storage.objects for select to authenticated using (bucket_id = 'intake' and public.is_owner());
create policy "Owners write intake" on storage.objects for insert to authenticated with check (bucket_id = 'intake' and public.is_owner());
create policy "Owners update intake" on storage.objects for update to authenticated using (bucket_id = 'intake' and public.is_owner());
create policy "Owners delete intake" on storage.objects for delete to authenticated using (bucket_id = 'intake' and public.is_owner());