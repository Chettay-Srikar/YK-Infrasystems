ALTER TABLE public.delivery_challans
  ADD COLUMN IF NOT EXISTS signature_data_url text NULL;
