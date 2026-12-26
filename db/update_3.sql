alter table items add column if not exists size text not null default '';
alter table items add column if not exists length text not null default '';
alter table items add column if not exists hsn text not null default '';
alter table bill_items add column if not exists hsn text not null default '';

create or replace function create_bill(p_customer bigint, p_paid numeric, p_items jsonb) returns bigint language plpgsql as $$
declare b bigint; t numeric;
begin
  insert into bills(customer_id) select id from customers where id=p_customer and active returning id into b;
  insert into bill_items(bill_id,item_id,name,unit,price,qty,hsn)
    select b,i.id,concat_ws(' ',i.name,nullif(i.size,''),nullif(i.length,'')),i.unit,i.price,x.qty,i.hsn
    from jsonb_to_recordset(p_items) x(item_id bigint, qty numeric) join items i on i.id=x.item_id and i.active;
  select sum(round(price*qty,2)) into t from bill_items where bill_id=b;
  if b is null or t is null or (select count(*) from bill_items where bill_id=b)<>jsonb_array_length(p_items)
     or p_paid<0 or p_paid>t then raise exception 'invalid bill'; end if;
  update bills set total=t, paid=p_paid where id=b;
  return b;
end $$;
notify pgrst, 'reload schema';
