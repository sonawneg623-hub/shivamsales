drop view if exists customer_balances;
create view customer_balances with (security_invoker=true) as
select c.*, coalesce((select sum(total-paid) from bills where customer_id=c.id),0)
 - coalesce((select sum(amount) from payments where customer_id=c.id),0) as balance
from customers c;

create or replace function item_label(i items) returns text language sql stable as $$
  select concat_ws(' ', i.name, nullif(i.company,''), nullif(i.size,''), nullif(i.length,''), nullif(i.grade,''),
    nullif(i.hp,'') || ' HP', nullif(i.stage,'') || ' स्टेज') $$;

create or replace function add_stock(p_item bigint, p_qty numeric) returns void language plpgsql as $$
begin
  update items set stock=stock+p_qty where id=p_item and active;
  insert into stock_entries(item_id,qty) values(p_item,p_qty);
end $$;

drop function if exists create_bill(bigint,numeric,jsonb);
create or replace function create_bill(p_customer bigint, p_paid numeric, p_items jsonb,
  p_discount numeric default 0, p_percent boolean default false) returns bigint language plpgsql as $$
declare b bigint; s numeric; raw numeric; d numeric; g numeric; t numeric; r record;
begin
  insert into bills(customer_id) select id from customers where id=p_customer and active returning id into b;
  if b is null then raise exception 'invalid bill'; end if;
  create temp table l on commit drop as
    select i.id, x.qty, coalesce(nullif(x.mode,''),i.unit) mode, i.hsn, i.gst, item_label(i) label,
      case when coalesce(nullif(x.mode,''),i.unit)=i.unit then 1
           when x.mode='बंडल' then nullif(i.bundle_length,0)
           when x.mode='मीटर' and i.unit='फूट' then 3.28084
           when x.mode='फूट' and i.unit='मीटर' then 0.3048 end f,
      coalesce(x.rate, case when coalesce(nullif(x.mode,''),i.unit)=i.unit then i.price
           when x.mode='बंडल' then i.bundle_price else i.alt_price end) rate
    from jsonb_to_recordset(p_items) x(item_id bigint, qty numeric, mode text, rate numeric)
    join items i on i.id=x.item_id and i.active;
  if (select count(*) from l)<>jsonb_array_length(p_items)
     or exists(select 1 from l where qty<=0 or f is null or rate<=0) then raise exception 'invalid bill'; end if;
  for r in select id, round(sum(qty*f),2) q, min(label) label from l group by id order by id loop
    update items set stock=stock-r.q where id=r.id and stock>=r.q;
    if not found then raise exception 'STOCK:%', r.label; end if;
  end loop;
  insert into bill_items(bill_id,item_id,name,unit,price,qty,base_qty,hsn,gst)
    select b,id,label,mode,rate,qty,round(qty*f,2),hsn,gst from l;
  select sum(round(price*qty,2)), sum(round(price*qty,2)*gst/200) into s,raw from bill_items where bill_id=b;
  d := case when p_percent then round(s*p_discount/100,2) else round(p_discount,2) end;
  if d<0 or d>s then raise exception 'invalid bill'; end if;
  g := case when s=0 then 0 else round(raw*(s-d)/s,2) end;
  t := s-d+2*g;
  if p_paid<0 or p_paid>t then raise exception 'invalid bill'; end if;
  update bills set total=t, sgst=g, cgst=g, discount=d, paid=p_paid where id=b;
  return b;
end $$;

grant select on customer_balances to service_role;
grant execute on function create_bill, item_label, add_stock to service_role;
notify pgrst, 'reload schema';

-- deleting a bill puts its stock back, in one transaction
create or replace function delete_bill(p_bill bigint) returns void language plpgsql as $$
begin
  perform 1 from bills where id=p_bill for update;
  if not found then raise exception 'bill not found'; end if;
  update items i set stock=i.stock+x.q from (
    select item_id, sum(coalesce(base_qty,qty)) q from bill_items where bill_id=p_bill group by item_id) x
  where i.id=x.item_id;
  delete from bills where id=p_bill;
end $$;
grant execute on function delete_bill to service_role;
notify pgrst, 'reload schema';
