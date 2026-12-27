alter table items add column if not exists parent_id bigint references items;
-- group rows already saved as separate variants
update items i set parent_id=g.first from (
  select id, min(id) over (partition by name,category,subcategory,company) first from items where active) g
where i.id=g.id and i.parent_id is null and g.first<>i.id;
notify pgrst, 'reload schema';
