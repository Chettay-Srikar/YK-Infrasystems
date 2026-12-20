-- Optional Staging Migration: Allow workers to UPDATE their own draft visit reports
-- while the parent visit is still in_progress (not yet completed).
--
-- Target: Staging (`YK-Infra-AMC-staging`) ONLY. Do NOT apply to Production without approval.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'visit_reports'
      AND policyname = 'Workers can update own draft visit reports'
  ) THEN
    CREATE POLICY "Workers can update own draft visit reports"
      ON public.visit_reports
      FOR UPDATE
      TO authenticated
      USING (
        worker_id = auth.uid()
        AND EXISTS (
          SELECT 1
          FROM public.visits v
          WHERE v.id = visit_reports.visit_id
            AND v.worker_id = auth.uid()
            AND v.status <> 'completed'
        )
      )
      WITH CHECK (
        worker_id = auth.uid()
      );
  END IF;
END $$;
