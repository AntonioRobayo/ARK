-- El mecánico ya no ve Clientes, Vehículos ni Agenda (customers.view).
-- Mantiene OTs y consulta de inventario (inventory.view).

-- 1) Talleres existentes
DELETE FROM role_permission rp
USING role r, permission p
WHERE rp.role_id = r.id
  AND rp.permission_id = p.id
  AND r.name = 'mechanic'
  AND p.code = 'customers.view';

-- 2) Talleres nuevos: misma función de roles por defecto, sin customers.view para mecánico
CREATE OR REPLACE FUNCTION public.create_tenant_default_roles(p_tenant_id uuid)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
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

  -- mechanic: OTs + consulta de inventario (sin clientes/vehículos/agenda)
  INSERT INTO role_permission (role_id, permission_id)
    SELECT v_mechanic_id, id FROM permission
    WHERE code IN ('ot.view','ot.create','ot.edit','ot.change_status',
                   'inventory.view')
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
$function$;
