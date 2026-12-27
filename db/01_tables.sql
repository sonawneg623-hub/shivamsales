-- safe to run on a new or existing database
create table if not exists items(id bigint generated always as identity primary key, name text not null, category text not null,
 unit text not null default 'नग', price numeric(12,2) not null check(price>=0), active boolean not null default true);
alter table items
 add column if not exists stock numeric(12,2) not null default 0 check(stock>=0),
 add column if not exists gst numeric(5,2) not null default 0 check(gst between 0 and 40),
 add column if not exists size text not null default '', add column if not exists length text not null default '',
 add column if not exists hsn text not null default '', add column if not exists company text not null default '',
 add column if not exists grade text not null default '', add column if not exists hp text not null default '',
 add column if not exists stage text not null default '', add column if not exists subcategory text not null default '',
 add column if not exists bundle_length numeric(10,2) not null default 0,
 add column if not exists bundle_price numeric(12,2) not null default 0,
 add column if not exists alt_price numeric(12,2) not null default 0,
 add column if not exists parent_id bigint references items;
create table if not exists customers(id bigint generated always as identity primary key, name text not null, mobile text, village text);
alter table customers add column if not exists active boolean not null default true;
create table if not exists bills(id bigint generated always as identity primary key, customer_id bigint not null references customers,
 created_at timestamptz not null default now(), total numeric(12,2) not null default 0, paid numeric(12,2) not null default 0);
alter table bills add column if not exists sgst numeric(12,2) not null default 0,
 add column if not exists cgst numeric(12,2) not null default 0, add column if not exists discount numeric(12,2) not null default 0;
create table if not exists bill_items(id bigint generated always as identity primary key, bill_id bigint not null references bills on delete cascade,
 name text not null, unit text not null, price numeric(12,2) not null, qty numeric(10,2) not null check(qty>0));
alter table bill_items add column if not exists item_id bigint references items,
 add column if not exists hsn text not null default '', add column if not exists gst numeric(5,2) not null default 0,
 add column if not exists base_qty numeric(12,2);
create table if not exists payments(id bigint generated always as identity primary key, customer_id bigint not null references customers,
 amount numeric(12,2) not null check(amount>0), created_at timestamptz not null default now());
create table if not exists stock_entries(id bigint generated always as identity primary key, item_id bigint not null references items,
 qty numeric(12,2) not null, created_at timestamptz not null default now());
-- carry old data forward
update items set category='पंप व मोटार' where category='बोअरवेल पंप';
update bill_items b set item_id=(select id from items i where i.name=b.name and i.unit=b.unit order by id limit 1) where item_id is null;
update bill_items set base_qty=qty where base_qty is null;
