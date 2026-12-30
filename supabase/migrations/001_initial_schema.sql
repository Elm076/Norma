-- Forma · Esquema inicial de sincronización Local-First (Supabase / PostgreSQL)
-- Ejecuta este archivo en el SQL Editor de tu proyecto Supabase o mediante `supabase db push`.

-- 1. Perfil y preferencias del usuario
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  active_routine_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Rutinas (atómicas por fila para evitar conflictos al reordenar offline)
create table if not exists public.routines (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0),
  -- items: [{ exercise, goal, sets, kg, bodyKg, ratio, notes?, restSeconds?, plan? }]
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz -- null = activa, fecha = borrada (soft delete anti-zombi)
);

create index if not exists routines_user_sync_idx
  on public.routines (user_id, updated_at desc);

-- 3. Historial de series de análisis por cámara (campos consultables tipados + métricas en jsonb)
create table if not exists public.series_history (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id text not null,
  goal smallint not null check (goal in (0, 1)),
  pulley_ratio numeric(3,2) not null default 0 check (pulley_ratio in (0, 0.5, 1)),
  performed_at timestamptz not null,
  kg numeric(6,2) not null check (kg between 0 and 999),
  body_kg numeric(6,2) not null default 0 check (body_kg between 0 and 999),
  reps_count integer not null default 0 check (reps_count >= 0),
  matches_count integer not null default 0 check (matches_count >= 0),
  rir smallint check (rir is null or rir between 0 and 10),
  estimated_1rm numeric(6,2),
  held_seconds numeric(7,2) not null default 0,
  best_hold_seconds numeric(7,2) not null default 0,
  metrics jsonb not null default '{}'::jsonb,
  -- metrics: { duration, tempo, pause, concentric, eccentric, repetitions }
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists series_history_lookup_idx
  on public.series_history (user_id, exercise_id, goal, pulley_ratio, performed_at desc)
  where deleted_at is null;

create index if not exists series_history_sync_idx
  on public.series_history (user_id, updated_at desc);

-- 4. Historial de entrenamientos completos (JSON ligero sin vídeos locales)
create table if not exists public.workout_logs (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  routine_id uuid not null,
  name text not null check (char_length(trim(name)) between 1 and 80),
  started_at timestamptz,
  saved_at timestamptz not null,
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  sets_count integer not null default 0 check (sets_count >= 0),
  volume numeric(10,2) not null default 0 check (volume >= 0),
  record_count integer not null default 0 check (record_count >= 0),
  payload jsonb not null default '{}'::jsonb,
  -- payload: { setsBySlot, notes, records, total } (nunca incluye blobs de vídeo)
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists workout_logs_user_sync_idx
  on public.workout_logs (user_id, updated_at desc);

-- Reloj de servidor monotónico para pulls incrementales (evita desajustes de reloj móvil)
create or replace function public.set_server_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_server_updated_at on public.profiles;
create trigger profiles_server_updated_at
  before insert or update on public.profiles
  for each row execute function public.set_server_updated_at();

drop trigger if exists routines_server_updated_at on public.routines;
create trigger routines_server_updated_at
  before insert or update on public.routines
  for each row execute function public.set_server_updated_at();

drop trigger if exists series_history_server_updated_at on public.series_history;
create trigger series_history_server_updated_at
  before insert or update on public.series_history
  for each row execute function public.set_server_updated_at();

drop trigger if exists workout_logs_server_updated_at on public.workout_logs;
create trigger workout_logs_server_updated_at
  before insert or update on public.workout_logs
  for each row execute function public.set_server_updated_at();

-- Creación automática del perfil al registrarse por correo, Google o Apple
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (user_id, display_name)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'display_name',
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    )
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Seguridad por fila (Row-Level Security)
alter table public.profiles enable row level security;
alter table public.routines enable row level security;
alter table public.series_history enable row level security;
alter table public.workout_logs enable row level security;

drop policy if exists "own_profile" on public.profiles;
create policy "own_profile" on public.profiles
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own_routines" on public.routines;
create policy "own_routines" on public.routines
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own_series" on public.series_history;
create policy "own_series" on public.series_history
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own_workout_logs" on public.workout_logs;
create policy "own_workout_logs" on public.workout_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
