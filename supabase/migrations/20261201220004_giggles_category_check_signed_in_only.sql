CREATE OR REPLACE FUNCTION app_private.check_giggles_category()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.category IS DISTINCT FROM OLD.category)
     AND NEW.category NOT IN ('Newborn', 'Small', 'Medium', 'Large', 'XL', 'Pants', 'Wipes') THEN
    RAISE EXCEPTION 'Choose a category: Newborn, Small, Medium, Large, XL, Pants or Wipes' USING ERRCODE = 'P0001', HINT = 'category';
  END IF;
  RETURN NEW;
END;
$$;