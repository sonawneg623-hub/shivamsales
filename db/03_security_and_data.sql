alter table items enable row level security;
alter table customers enable row level security;
alter table bills enable row level security;
alter table bill_items enable row level security;
alter table payments enable row level security;
alter table stock_entries enable row level security;
grant select,insert,update,delete on items,customers,bills,bill_items,payments,stock_entries to service_role;
grant select on customer_balances to service_role;
grant execute on function create_bill, item_label, add_stock to service_role;

-- ready-made products (rate and stock are entered in the app)
insert into items(name,category,subcategory,unit,price,size)
select v.s,v.c,v.s,v.u,0,v.z from (
  select s,'पाईप फिटिंग्ज' c,'नग' u,z from unnest(array['एल्बो','टी','कपलर','रिड्युसर','एंडकॅप','सॅडल']) s,
    unnest(array['१ इंच (२५ मिमी)','२ इंच (५० मिमी)']) z
  union all select s,'पंप ॲक्सेसरीज',case when s='केबल' then 'फूट' else 'नग' end,''
    from unnest(array['कंट्रोल पॅनल','स्टार्टर','केबल','एनआरव्ही व्हॉल्व्ह','रोप सेन्सर']) s
  union all select s,'ठिबक सिंचन','नग','' from unnest(array['ऑनलाइन ड्रिपर','इनलाइन ड्रिपर']) s
) v where not exists(select 1 from items i where i.subcategory=v.s and i.size=v.z);

-- variants of the same product are grouped together
update items i set parent_id=g.first from (
  select id, min(id) over (partition by name,category,subcategory,company) first from items where active) g
where i.id=g.id and i.parent_id is null and g.first<>i.id;
notify pgrst, 'reload schema';
