-- Migration: Inventory Stock Tracking & Atomic Approval Stock Deduction
--
-- Adds:
--   1. `part_no`, `hsn`, and `stock_quantity` (CHECK >= 0) to `public.materials`.
--   2. `stock_deducted` / `stock_deducted_at` idempotency flags on `public.repair_invoices`
--      and `public.quotations` so stock can NEVER be deducted twice for the same document.
--   3. Atomic `SECURITY DEFINER` RPCs:
--      - `public.approve_repair_invoice_with_stock(p_invoice_id uuid)`
--      - `public.approve_quotation_with_stock(p_quotation_id uuid)`
--      Both use `FOR UPDATE` row locks on the document and on `public.materials` (ordered by `id`
--      to prevent deadlocks), validate sufficient stock before deducting, block approval with a
--      clear error if stock is insufficient, deduct stock ONLY for catalog-linked items
--      (`material_id IS NOT NULL`), ignore custom/manual items, and atomically mark the document
--      approved + `stock_deducted = true`.
--
-- Safety Rules:
--   - Does NOT create duplicate tables or modify historical/approved records.
--   - Does NOT touch customers, generators, AMC contracts, visits, or payments.
--   - Target Staging (`YK-Infra-AMC-staging`) FIRST; do NOT apply to Production without approval.

-- 1. Extend `public.materials` with Part No., HSN, and Available Stock Quantity
ALTER TABLE public.materials
  ADD COLUMN IF NOT EXISTS part_no text,
  ADD COLUMN IF NOT EXISTS hsn text,
  ADD COLUMN IF NOT EXISTS stock_quantity numeric(12,2) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'materials_stock_quantity_non_negative'
      AND conrelid = 'public.materials'::regclass
  ) THEN
    ALTER TABLE public.materials
      ADD CONSTRAINT materials_stock_quantity_non_negative
      CHECK (stock_quantity >= 0);
  END IF;
END $$;

-- 2. Add idempotency flags to prevent duplicate stock deductions
ALTER TABLE public.repair_invoices
  ADD COLUMN IF NOT EXISTS stock_deducted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS stock_deducted_at timestamptz;

ALTER TABLE public.quotations
  ADD COLUMN IF NOT EXISTS stock_deducted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS stock_deducted_at timestamptz;

-- 3. Atomic RPC: Approve Repair Invoice + Deduct Linked Material Stock
CREATE OR REPLACE FUNCTION public.approve_repair_invoice_with_stock(p_invoice_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_invoice        public.repair_invoices%rowtype;
  v_req            record;
  v_mat            public.materials%rowtype;
  v_deducted_count integer := 0;
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Admin only';
  end if;

  -- Lock the invoice row exclusively to serialize concurrent approval attempts
  select *
  into v_invoice
  from public.repair_invoices
  where id = p_invoice_id
  for update;

  if not found then
    raise exception 'Repair invoice not found.';
  end if;

  -- Idempotency guard: never deduct stock twice or re-approve an already approved invoice
  if v_invoice.status = 'approved' or v_invoice.stock_deducted then
    return jsonb_build_object(
      'already_approved', true,
      'deducted_count', 0
    );
  end if;

  -- Aggregate requested quantities per linked catalog material (custom items with NULL material_id are ignored)
  -- Lock materials in deterministic id order to avoid deadlocks under concurrent approvals
  for v_req in
    select
      ii.material_id,
      sum(ii.quantity) as total_qty
    from public.invoice_items ii
    where ii.invoice_id = p_invoice_id
      and ii.material_id is not null
    group by ii.material_id
    order by ii.material_id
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

  -- Atomically mark invoice approved and record stock_deducted = true
  update public.repair_invoices
  set
    status = 'approved',
    rejection_reason = null,
    stock_deducted = true,
    stock_deducted_at = now()
  where id = p_invoice_id;

  return jsonb_build_object(
    'already_approved', false,
    'deducted_count', v_deducted_count
  );
end $function$;

GRANT EXECUTE ON FUNCTION public.approve_repair_invoice_with_stock(uuid) TO authenticated;

-- 4. Atomic RPC: Approve Quotation + Deduct Linked Material Stock (for Normal Quotations)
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

GRANT EXECUTE ON FUNCTION public.approve_quotation_with_stock(uuid) TO authenticated;
