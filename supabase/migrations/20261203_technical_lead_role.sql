-- Migration: Rol technical_lead ("Jefe de Taller / Supervisor Técnico")
--
-- Permisos: gestión completa de OTs + rutas + técnicos, ver clientes e inventario.
-- Sin acceso a: facturación, reportes, configuración de plataforma, gestión de usuarios.

-- ─── 1. Actualizar create_tenant_default_roles para incluir technical_lead ────
CREATE OR REPLACE FUNCTION create_tenant_default_roles(p_tenant_id UUID)
RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  v_owner_id         UUID;
  v_manager_id       UUID;
  v_tech_lead_id     UUID;
  v_mechanic_id      UUID;
  v_receptionist_id  UUID;
  v_parts_id         UUID;
  v_accountant_id    UUID;
BEGIN
  INSERT INTO role (tenant_id, name, description, is_system)
    VALUES (p_tenant_id, 'owner', 'Dueño del taller', true)
    ON CONFLICT (tenant_id, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO v_owner_id;

  INSERT INTO role (tenant_id, name, description, is_system)
    VALUES (p_tenant_id, 'shop_manager', 'Gerente del taller', true)
    ON CONFLICT (tenant_id, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO v_manager_id;

  INSERT INTO role (tenant_id, name, description, is_system)
    VALUES (p_tenant_id, 'technical_lead', 'Jefe de Taller', true)
    ON CONFLICT (tenant_id, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO v_tech_lead_id;

  INSERT INTO role (tenant_id, name, description, is_system)
    VALUES (p_tenant_id, 'mechanic', 'Mecánico', true)
    ON CONFLICT (tenant_id, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO v_mechanic_id;

  INSERT INTO role (tenant_id, name, description, is_system)
    VALUES (p_tenant_id, 'receptionist', 'Recepcionista', true)
    ON CONFLICT (tenant_id, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO v_receptionist_id;

  INSERT INTO role (tenant_id, name, description, is_system)
    VALUES (p_tenant_id, 'parts_manager', 'Líder de Repuestos', true)
    ON CONFLICT (tenant_id, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO v_parts_id;

  INSERT INTO role (tenant_id, name, description, is_system)
    VALUES (p_tenant_id, 'accountant', 'Contador', true)
    ON CONFLICT (tenant_id, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO v_accountant_id;

  -- owner: all permissions
  INSERT INTO role_permission (role_id, permission_id)
    SELECT v_owner_id, id FROM permission ON CONFLICT DO NOTHING;

  -- shop_manager: all except users.manage_roles and config.manage
  INSERT INTO role_permission (role_id, permission_id)
    SELECT v_manager_id, id FROM permission
    WHERE code NOT IN ('users.manage_roles', 'config.manage')
    ON CONFLICT DO NOTHING;

  -- technical_lead: OTs completas + rutas + inventario (ver) + clientes (ver)
  INSERT INTO role_permission (role_id, permission_id)
    SELECT v_tech_lead_id, id FROM permission
    WHERE code IN (
      'ot.view','ot.create','ot.edit','ot.change_status','ot.cancel',
      'inventory.view',
      'customers.view'
    )
    ON CONFLICT DO NOTHING;

  -- mechanic
  INSERT INTO role_permission (role_id, permission_id)
    SELECT v_mechanic_id, id FROM permission
    WHERE code IN ('ot.view','ot.create','ot.edit','ot.change_status',
                   'inventory.view','customers.view')
    ON CONFLICT DO NOTHING;

  -- receptionist
  INSERT INTO role_permission (role_id, permission_id)
    SELECT v_receptionist_id, id FROM permission
    WHERE code IN ('ot.view','ot.create','ot.edit','ot.change_status',
                   'customers.view','customers.create','customers.edit',
                   'billing.view','billing.receive_payment')
    ON CONFLICT DO NOTHING;

  -- parts_manager
  INSERT INTO role_permission (role_id, permission_id)
    SELECT v_parts_id, id FROM permission
    WHERE code IN ('inventory.view','inventory.view_costs','inventory.receive',
                   'inventory.approve_purchases','inventory.adjust','inventory.transfer',
                   'inventory.manage_suppliers','ot.view','ot.change_status','customers.view')
    ON CONFLICT DO NOTHING;

  -- accountant
  INSERT INTO role_permission (role_id, permission_id)
    SELECT v_accountant_id, id FROM permission
    WHERE code IN ('billing.view','billing.create_invoice','billing.receive_payment',
                   'billing.close_register','billing.approve_register_close',
                   'billing.approve_credit','billing.approve_delivery_with_balance',
                   'customers.view','customers.create','customers.edit','customers.manage_credit',
                   'reports.view','reports.export')
    ON CONFLICT DO NOTHING;
END;
$$;

-- ─── 2. Backfill: crear technical_lead para todos los tenants existentes ──────
DO $$
DECLARE
  t RECORD;
  v_role_id UUID;
BEGIN
  FOR t IN SELECT id FROM tenants LOOP
    -- Crear el rol si no existe
    INSERT INTO role (tenant_id, name, description, is_system)
      VALUES (t.id, 'technical_lead', 'Jefe de Taller', true)
      ON CONFLICT (tenant_id, name) DO NOTHING
      RETURNING id INTO v_role_id;

    -- Si ya existía, obtener su id
    IF v_role_id IS NULL THEN
      SELECT id INTO v_role_id FROM role
      WHERE tenant_id = t.id AND name = 'technical_lead';
    END IF;

    -- Asignar permisos
    INSERT INTO role_permission (role_id, permission_id)
      SELECT v_role_id, id FROM permission
      WHERE code IN (
        'ot.view','ot.create','ot.edit','ot.change_status','ot.cancel',
        'inventory.view',
        'customers.view'
      )
      ON CONFLICT DO NOTHING;
  END LOOP;
END;
$$;
