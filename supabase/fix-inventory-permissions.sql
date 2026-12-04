-- WELLCOME TRANS inventory permission repair.
-- Run once in the existing Supabase project's SQL Editor.
-- This grants table privileges to authenticated users; existing RLS policies
-- continue to enforce business/workspace membership.

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.products TO authenticated;
GRANT SELECT ON TABLE public.stock_movements TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock(uuid, integer, text, numeric, text, timestamptz) TO authenticated;

-- Verify the authenticated role has the expected table privileges.
SELECT
  has_table_privilege('authenticated', 'public.products', 'SELECT') AS products_select,
  has_table_privilege('authenticated', 'public.products', 'INSERT') AS products_insert,
  has_table_privilege('authenticated', 'public.products', 'UPDATE') AS products_update,
  has_table_privilege('authenticated', 'public.products', 'DELETE') AS products_delete,
  has_table_privilege('authenticated', 'public.stock_movements', 'SELECT') AS stock_movements_select;
