create table items(id bigint generated always as identity primary key, name text not null, category text not null,
 unit text not null default 'नग', price numeric(12,2) not null check(price>=0), active boolean not null default true);
create table customers(id bigint generated always as identity primary key, name text not null, mobile text, village text);
create table bills(id bigint generated always as identity primary key, customer_id bigint not null references customers,
 created_at timestamptz not null default now(), total numeric(12,2) not null default 0, paid numeric(12,2) not null default 0);
create table bill_items(id bigint generated always as identity primary key, bill_id bigint not null references bills on delete cascade,
 name text not null, unit text not null, price numeric(12,2) not null, qty numeric(10,2) not null check(qty>0));
create table payments(id bigint generated always as identity primary key, customer_id bigint not null references customers,
 amount numeric(12,2) not null check(amount>0), created_at timestamptz not null default now());

-- RLS on, no policies: only the backend (service key) can read or write
alter table items enable row level security;
alter table customers enable row level security;
alter table bills enable row level security;
alter table bill_items enable row level security;
alter table payments enable row level security;

create view customer_balances with (security_invoker=true) as
select c.*, coalesce((select sum(total-paid) from bills where customer_id=c.id),0)
 - coalesce((select sum(amount) from payments where customer_id=c.id),0) as balance
from customers c;

-- one transaction; prices come from the database and are copied into the bill
create function create_bill(p_customer bigint, p_paid numeric, p_items jsonb) returns bigint language plpgsql as $$
declare b bigint; t numeric;
begin
  insert into bills(customer_id) values(p_customer) returning id into b;
  insert into bill_items(bill_id,name,unit,price,qty)
    select b,i.name,i.unit,i.price,x.qty from jsonb_to_recordset(p_items) x(item_id bigint, qty numeric)
    join items i on i.id=x.item_id and i.active;
  select sum(round(price*qty,2)) into t from bill_items where bill_id=b;
  if t is null or (select count(*) from bill_items where bill_id=b)<>jsonb_array_length(p_items)
     or p_paid<0 or p_paid>t then raise exception 'invalid bill'; end if;
  update bills set total=t, paid=p_paid where id=b;
  return b;
end $$;
