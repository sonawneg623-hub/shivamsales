alter table items add column if not exists company text not null default '';
alter table items add column if not exists grade text not null default '';
alter table items add column if not exists hp text not null default '';
alter table items add column if not exists stage text not null default '';
alter table bills add column if not exists discount numeric(12,2) not null default 0;

create or replace function item_label(i items) returns text language sql stable as $$
  select concat_ws(' ', i.name, nullif(i.company,''), nullif(i.size,''), nullif(i.length,''), nullif(i.grade,''),
    nullif(i.hp,'') || ' HP', nullif(i.stage,'') || ' स्टेज') $$;

drop function if exists create_bill(bigint,numeric,jsonb);
create or replace function create_bill(p_customer bigint, p_paid numeric, p_items jsonb,
  p_discount numeric default 0, p_percent boolean default false) returns bigint language plpgsql as $$
declare b bigint; s numeric; raw numeric; d numeric; g numeric; t numeric; r record;
begin
  insert into bills(customer_id) select id from customers where id=p_customer and active returning id into b;
  if b is null then raise exception 'invalid bill'; end if;
  for r in select item_id, sum(qty) q from jsonb_to_recordset(p_items) x(item_id bigint, qty numeric) group by item_id order by item_id loop
    update items set stock=stock-r.q where id=r.item_id and active and stock>=r.q and r.q>0;
    if not found then raise exception 'STOCK:%', coalesce((select item_label(i) from items i where i.id=r.item_id),'साहित्य'); end if;
  end loop;
  insert into bill_items(bill_id,item_id,name,unit,price,qty,hsn,gst)
    select b,i.id,item_label(i),i.unit,i.price,x.qty,i.hsn,i.gst
    from jsonb_to_recordset(p_items) x(item_id bigint, qty numeric) join items i on i.id=x.item_id;
  select sum(round(price*qty,2)), sum(round(price*qty,2)*gst/200) into s,raw from bill_items where bill_id=b;
  d := case when p_percent then round(s*p_discount/100,2) else round(p_discount,2) end;
  if d<0 or d>s then raise exception 'invalid bill'; end if;
  g := case when s=0 then 0 else round(raw*(s-d)/s,2) end;
  t := s-d+2*g;
  if p_paid<0 or p_paid>t then raise exception 'invalid bill'; end if;
  update bills set total=t, sgst=g, cgst=g, discount=d, paid=p_paid where id=b;
  return b;
end $$;
grant execute on function create_bill, item_label to service_role;
notify pgrst, 'reload schema';
