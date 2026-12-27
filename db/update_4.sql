alter table items add column if not exists stock numeric(12,2) not null default 0 check(stock>=0);
alter table items add column if not exists gst numeric(5,2) not null default 0 check(gst between 0 and 40);
alter table bill_items add column if not exists gst numeric(5,2) not null default 0;
alter table bills add column if not exists sgst numeric(12,2) not null default 0;
alter table bills add column if not exists cgst numeric(12,2) not null default 0;
create table if not exists stock_entries(id bigint generated always as identity primary key, item_id bigint not null references items,
 qty numeric(12,2) not null, created_at timestamptz not null default now());
alter table stock_entries enable row level security;
grant select, insert on stock_entries to service_role;

create or replace function add_stock(p_item bigint, p_qty numeric) returns void language plpgsql as $$
begin
  update items set stock=stock+p_qty where id=p_item and active;
  insert into stock_entries(item_id,qty) values(p_item,p_qty);
end $$;

create or replace function create_bill(p_customer bigint, p_paid numeric, p_items jsonb) returns bigint language plpgsql as $$
declare b bigint; t numeric; g numeric; r record;
begin
  insert into bills(customer_id) select id from customers where id=p_customer and active returning id into b;
  if b is null then raise exception 'invalid bill'; end if;
  for r in select item_id, sum(qty) q from jsonb_to_recordset(p_items) x(item_id bigint, qty numeric) group by item_id order by item_id loop
    update items set stock=stock-r.q where id=r.item_id and active and stock>=r.q and r.q>0;
    if not found then raise exception 'STOCK:%', coalesce((select concat_ws(' ',name,nullif(size,''),nullif(length,'')) from items where id=r.item_id),'साहित्य'); end if;
  end loop;
  insert into bill_items(bill_id,item_id,name,unit,price,qty,hsn,gst)
    select b,i.id,concat_ws(' ',i.name,nullif(i.size,''),nullif(i.length,'')),i.unit,i.price,x.qty,i.hsn,i.gst
    from jsonb_to_recordset(p_items) x(item_id bigint, qty numeric) join items i on i.id=x.item_id;
  select sum(round(price*qty,2)), round(sum(round(price*qty,2)*gst/200),2) into t,g from bill_items where bill_id=b;
  t := t+2*g;
  if p_paid<0 or p_paid>t then raise exception 'invalid bill'; end if;
  update bills set total=t, sgst=g, cgst=g, paid=p_paid where id=b;
  return b;
end $$;
notify pgrst, 'reload schema';
