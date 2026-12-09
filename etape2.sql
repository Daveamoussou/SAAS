-- ============================================================
-- Étape 2 : enregistrement d'une vente en UNE seule opération
-- À coller dans Supabase > SQL Editor > New query > Run
-- (sans rien sélectionner dans l'éditeur)
-- ============================================================
-- Pourquoi : une vente = 1 ligne "ventes" + plusieurs lignes "lignes_vente".
-- Cette fonction les enregistre ensemble : tout réussit ou rien n'est
-- enregistré. Si le téléphone renvoie la même vente après une coupure
-- réseau, elle est ignorée (pas de doublon).

create or replace function public.enregistrer_vente(p jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid := (p->>'id')::uuid;
begin
  -- Déjà reçue lors d'un envoi précédent : on ne fait rien
  if exists (select 1 from public.ventes where id = v_id) then
    return;
  end if;

  insert into public.ventes (id, boutique_id, client_id, total, montant_paye, mode, date_vente)
  values (
    v_id,
    (p->>'boutique_id')::uuid,
    nullif(p->>'client_id', '')::uuid,
    (p->>'total')::integer,
    (p->>'montant_paye')::integer,
    p->>'mode',
    coalesce((p->>'date_vente')::timestamptz, now())
  );

  insert into public.lignes_vente (id, boutique_id, vente_id, produit_id, quantite, prix_unitaire)
  select
    (l->>'id')::uuid,
    (p->>'boutique_id')::uuid,
    v_id,
    (l->>'produit_id')::uuid,
    (l->>'quantite')::integer,
    (l->>'prix_unitaire')::integer
  from jsonb_array_elements(p->'lignes') as l;
end
$$;

grant execute on function public.enregistrer_vente(jsonb) to authenticated;
