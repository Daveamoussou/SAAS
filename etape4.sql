-- ============================================================
-- ÉTAPE 4 : abonnements + correction d'une faille
-- À coller dans Supabase > SQL Editor > New query > Run
-- (peut être relancé sans danger)
-- ============================================================

-- 1. Date de fin d'abonnement
alter table public.boutiques add column if not exists plan_expire_le timestamptz;

-- 2. FAILLE CORRIGÉE : un commerçant ne doit pas pouvoir se mettre
--    lui-même en plan "pro". On retire les droits larges et on ne
--    laisse modifier que le nom et le téléphone.
revoke insert, update, delete on public.boutiques from authenticated;
grant insert (proprietaire_id, nom, telephone) on public.boutiques to authenticated;
grant update (nom, telephone) on public.boutiques to authenticated;

-- 3. Plan réellement valable : gratuit si l'abonnement est expiré
create or replace function public.plan_effectif(p_boutique uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when plan <> 'gratuit' and plan_expire_le is not null and plan_expire_le > now()
    then plan else 'gratuit' end
  from public.boutiques where id = p_boutique
$$;
revoke all on function public.plan_effectif(uuid) from public, anon;
grant execute on function public.plan_effectif(uuid) to authenticated;

-- 4. Les limites utilisent le plan valable
create or replace function public.limite_produits()
returns trigger language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  select count(*) into n from public.produits where boutique_id = new.boutique_id;
  if public.plan_effectif(new.boutique_id) = 'gratuit' and n >= 30 then
    raise exception 'Limite du plan gratuit atteinte : 30 produits';
  end if;
  return new;
end $$;

create or replace function public.limite_clients()
returns trigger language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  select count(*) into n from public.clients where boutique_id = new.boutique_id;
  if public.plan_effectif(new.boutique_id) = 'gratuit' and n >= 20 then
    raise exception 'Limite du plan gratuit atteinte : 20 clients';
  end if;
  return new;
end $$;

-- 5. Activation d'un abonnement (réservée à toi, via le SQL Editor)
--    Exemple : select * from activer_abonnement('0197123456', 'pro', 1);
create or replace function public.activer_abonnement(p_telephone text, p_plan text, p_mois integer)
returns table (nom_boutique text, plan_actif text, expire timestamptz)
language plpgsql security definer set search_path = public as $$
declare tel text := regexp_replace(coalesce(p_telephone,''), '\D', '', 'g'); n integer; bid uuid;
begin
  if p_plan not in ('pro', 'business') then raise exception 'Plan inconnu : %', p_plan; end if;
  if p_mois is null or p_mois < 1 or p_mois > 36 then raise exception 'Nombre de mois invalide'; end if;
  if length(tel) < 8 then raise exception 'Numéro trop court'; end if;
  select count(*), min(id::text)::uuid into n, bid from public.boutiques
    where length(regexp_replace(coalesce(telephone,''), '\D', '', 'g')) >= 8
      and right(regexp_replace(coalesce(telephone,''), '\D', '', 'g'), 8) = right(tel, 8);
  if n = 0 then raise exception 'Aucune boutique avec ce numéro : %', tel; end if;
  if n > 1 then raise exception '% boutiques ont ce numéro, précise-le', n; end if;
  update public.boutiques b
     set plan = p_plan,
         plan_expire_le = greatest(now(), coalesce(b.plan_expire_le, now())) + make_interval(months => p_mois)
   where b.id = bid;
  return query select b.nom, b.plan, b.plan_expire_le from public.boutiques b where b.id = bid;
end $$;
revoke all on function public.activer_abonnement(text, text, integer) from public, anon, authenticated;
