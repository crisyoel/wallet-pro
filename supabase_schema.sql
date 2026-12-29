-- Ejecuta este script en el SQL Editor de tu proyecto en Supabase

create table if not exists wallets (
  id text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  type text not null,
  initial_balance numeric not null default 0,
  color text not null default '#2563eb',
  icon text not null default 'wallet',
  created_at timestamptz default now()
);

create table if not exists categories (
  id text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  type text not null check (type in ('income', 'expense')),
  icon text not null default 'tag',
  color text not null default '#64748b',
  created_at timestamptz default now()
);

create table if not exists transactions (
  id text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  type text not null check (type in ('income', 'expense')),
  amount numeric not null,
  wallet_id text references wallets(id) on delete cascade,
  category_id text references categories(id) on delete set null,
  date date not null,
  note text,
  created_at timestamptz default now()
);

create table if not exists goals (
  id text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  saved numeric not null default 0,
  target numeric not null default 100,
  color text not null default '#10b981',
  created_at timestamptz default now()
);

create table if not exists budgets (
  id text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  category_id text references categories(id) on delete cascade,
  monthly_limit numeric not null default 0,
  created_at timestamptz default now()
);

alter table wallets enable row level security;
alter table categories enable row level security;
alter table transactions enable row level security;
alter table goals enable row level security;
alter table budgets enable row level security;

create policy "Usuario gestiona sus carteras" on wallets
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Usuario gestiona sus categorias" on categories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Usuario gestiona sus movimientos" on transactions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Usuario gestiona sus metas" on goals
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Usuario gestiona sus presupuestos" on budgets
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
