alter table customers add column if not exists active boolean not null default true;
alter table bill_items add column if not exists item_id bigint references items;
update bill_items b set item_id=(select id from items i where i.name=b.name and i.unit=b.unit order by id limit 1) where item_id is null;

drop view if exists customer_balances;
create view customer_balances with (security_invoker=true) as
select c.*, coalesce((select sum(total-paid) from bills where customer_id=c.id),0)
 - coalesce((select sum(amount) from payments where customer_id=c.id),0) as balance
from customers c;
grant select on customer_balances to service_role;

create or replace function create_bill(p_customer bigint, p_paid numeric, p_items jsonb) returns bigint language plpgsql as $$
declare b bigint; t numeric;
begin
  insert into bills(customer_id) select id from customers where id=p_customer and active returning id into b;
  insert into bill_items(bill_id,item_id,name,unit,price,qty)
    select b,i.id,i.name,i.unit,i.price,x.qty from jsonb_to_recordset(p_items) x(item_id bigint, qty numeric)
    join items i on i.id=x.item_id and i.active;
  select sum(round(price*qty,2)) into t from bill_items where bill_id=b;
  if b is null or t is null or (select count(*) from bill_items where bill_id=b)<>jsonb_array_length(p_items)
     or p_paid<0 or p_paid>t then raise exception 'invalid bill'; end if;
  update bills set total=t, paid=p_paid where id=b;
  return b;
end $$;
notify pgrst, 'reload schema';
