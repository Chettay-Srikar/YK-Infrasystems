-- ==============================================================================
-- Migration: Install Missing `public.approve_quotation_with_stock` RPC & Flags
-- ==============================================================================
--
-- Target: YK-Infra-AMC-staging (bxznxfdfaqzjjnrpisio) FIRST.
-- Do NOT apply to Production without explicit approval.
--
-- Root cause: `public.quotations` was missing `stock_deducted` / `stock_deducted_at`,
-- and `public.approve_quotation_with_stock(p_quotation_id uuid)` had not been applied
-- to Staging, causing PostgREST schema-cache error PGRST202 on Approve.

ALTER TABLE public.quotations
  ADD COLUMN IF NOT EXISTS stock_deducted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS stock_deducted_at timestamptz;

CREATE OR REPLACE FUNCTION public.approve_quotation_with_stock(p_quotation_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_quotation      public.quotations%rowtype;
  v_is_normal      boolean := false;
  v_req            record;
  v_mat            public.materials%rowtype;
  v_deducted_count integer := 0;
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Admin only';
  end if;

  -- Lock the quotation row exclusively to serialize concurrent approval attempts
  select *
  into v_quotation
  from public.quotations
  where id = p_quotation_id
  for update;

  if not found then
    raise exception 'Quotation not found.';
  end if;

  -- Idempotency guard: never deduct stock twice or re-approve an already approved quotation
  if v_quotation.status = 'approved' or v_quotation.stock_deducted then
    return jsonb_build_object(
      'already_approved', true,
      'deducted_count', 0
    );
  end if;

  v_is_normal := (
    coalesce(v_quotation.quotation_type, '') = 'normal'
    or coalesce(v_quotation.snapshot->>'quotation_type', '') = 'normal'
  );

  if v_is_normal
     and v_quotation.snapshot is not null
     and jsonb_typeof(v_quotation.snapshot->'items') = 'array' then
    for v_req in
      select
        (elem->>'material_id')::uuid as material_id,
        sum(coalesce((elem->>'qty')::numeric, 0)) as total_qty
      from jsonb_array_elements(v_quotation.snapshot->'items') as elem
      where nullif(btrim(coalesce(elem->>'material_id', '')), '') is not null
        and coalesce((elem->>'qty')::numeric, 0) > 0
      group by (elem->>'material_id')::uuid
      order by (elem->>'material_id')::uuid
    loop
      select *
      into v_mat
      from public.materials
      where id = v_req.material_id
      for update;

      if not found then
        raise exception 'Linked material (%) no longer exists in inventory.', v_req.material_id;
      end if;

      if coalesce(v_mat.stock_quantity, 0) < v_req.total_qty then
        raise exception 'Insufficient stock for "%": requested %, available %.',
          v_mat.name,
          trim(to_char(v_req.total_qty, 'FM999999990.##')),
          trim(to_char(coalesce(v_mat.stock_quantity, 0), 'FM999999990.##'));
      end if;

      update public.materials
      set stock_quantity = stock_quantity - v_req.total_qty
      where id = v_mat.id;

      v_deducted_count := v_deducted_count + 1;
    end loop;
  end if;

  -- Atomically mark quotation approved and record stock_deducted = true
  update public.quotations
  set
    status = 'approved',
    stock_deducted = true,
    stock_deducted_at = now()
  where id = p_quotation_id;

  return jsonb_build_object(
    'already_approved', false,
    'deducted_count', v_deducted_count
  );
end $function$;

REVOKE EXECUTE ON FUNCTION public.approve_quotation_with_stock(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_quotation_with_stock(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
