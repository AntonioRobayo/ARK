ALTER TABLE quotation_item  ADD COLUMN IF NOT EXISTS brand text, ADD COLUMN IF NOT EXISTS reference text;
ALTER TABLE ot_part_request ADD COLUMN IF NOT EXISTS brand text, ADD COLUMN IF NOT EXISTS reference text;
ALTER TABLE inventory_item  ADD COLUMN IF NOT EXISTS brand text;
