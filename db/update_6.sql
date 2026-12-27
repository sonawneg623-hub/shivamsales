alter table items add column if not exists subcategory text not null default '';
update items set category='पंप व मोटार' where category='बोअरवेल पंप';
notify pgrst, 'reload schema';
