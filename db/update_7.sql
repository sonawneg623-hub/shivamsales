alter table items add column if not exists bundle_length numeric(10,2) not null default 0;
alter table items add column if not exists bundle_price numeric(12,2) not null default 0;
alter table bill_items add column if not exists base_qty numeric(12,2);
update bill_items set base_qty=qty where base_qty is null;

-- ready-made products (rate 0 and stock 0 until you enter them)
insert into items(name,category,subcategory,unit,price,size)
select v.s,v.c,v.s,v.u,0,v.z from (
  select s,'पाईप फिटिंग्ज' c,'नग' u,z from unnest(array['एल्बो','टी','कपलर','रिड्युसर','एंडकॅप','सॅडल']) s,
    unnest(array['१ इंच (२५ मिमी)','२ इंच (५० मिमी)']) z
  union all select s,'पंप ॲक्सेसरीज',case when s='केबल' then 'फूट' else 'नग' end,''
    from unnest(array['कंट्रोल पॅनल','स्टार्टर','केबल','एनआरव्ही व्हॉल्व्ह','रोप सेन्सर']) s
  union all select s,'ठिबक सिंचन','नग','' from unnest(array['ऑनलाइन ड्रिपर','इनलाइन ड्रिपर']) s
) v where not exists(select 1 from items i where i.subcategory=v.s and i.size=v.z);

create or replace function create_bill(p_customer bigint, p_paid numeric, p_items jsonb,
  p_discount numeric default 0, p_percent boolean default false) returns bigint language plpgsql as $$
declare b bigint; s numeric; raw numeric; d numeric; g numeric; t numeric; r record;
begin
  insert into bills(customer_id) select id from customers where id=p_customer and active returning id into b;
  if b is null then raise exception 'invalid bill'; end if;
  if exists(select 1 from jsonb_to_recordset(p_items) x(item_id bigint, qty numeric, bundle boolean)
    left join items i on i.id=x.item_id and i.active
    where i.id is null or x.qty<=0 or case when x.bundle then i.bundle_length<=0 or i.bundle_price<=0 else i.price<=0 end)
    then raise exception 'invalid bill'; end if;
  for r in select i.id, sum(x.qty * case when x.bundle then i.bundle_length else 1 end) q
    from jsonb_to_recordset(p_items) x(item_id bigint, qty numeric, bundle boolean) join items i on i.id=x.item_id
    group by i.id order by i.id loop
    update items set stock=stock-r.q where id=r.id and stock>=r.q;
    if not found then raise exception 'STOCK:%', (select item_label(i) from items i where i.id=r.id); end if;
  end loop;
  insert into bill_items(bill_id,item_id,name,unit,price,qty,base_qty,hsn,gst)
    select b,i.id,item_label(i), case when x.bundle then 'बंडल' else i.unit end,
      case when x.bundle then i.bundle_price else i.price end, x.qty,
      x.qty * case when x.bundle then i.bundle_length else 1 end, i.hsn, i.gst
    from jsonb_to_recordset(p_items) x(item_id bigint, qty numeric, bundle boolean) join items i on i.id=x.item_id;
  select sum(round(price*qty,2)), sum(round(price*qty,2)*gst/200) into s,raw from bill_items where bill_id=b;
  d := case when p_percent then round(s*p_discount/100,2) else round(p_discount,2) end;
  if d<0 or d>s then raise exception 'invalid bill'; end if;
  g := case when s=0 then 0 else round(raw*(s-d)/s,2) end;
  t := s-d+2*g;
  if p_paid<0 or p_paid>t then raise exception 'invalid bill'; end if;
  update bills set total=t, sgst=g, cgst=g, discount=d, paid=p_paid where id=b;
  return b;
end $$;
notify pgrst, 'reload schema';
