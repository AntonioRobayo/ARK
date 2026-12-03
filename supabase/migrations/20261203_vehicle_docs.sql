-- Add SOAT and tecnomecánica expiry dates to vehicle table
ALTER TABLE vehicle
  ADD COLUMN IF NOT EXISTS soat_expiry_date date,
  ADD COLUMN IF NOT EXISTS tecnomecanica_expiry_date date;
