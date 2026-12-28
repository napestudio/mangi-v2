-- Generado por apps/api/scripts/generate-sync-triggers.mjs a partir de schema.prisma. NO EDITAR A MANO:
-- para cambiar algo, cambiar el script y generar una migración nueva. Ver la skill mangiar-offline.
--
-- Tablas registradas (52):
--   User: restaurantId
--   UserPermissionGrant: restaurantId
--   Restaurant: es el restaurante
--   Subscription: restaurantId
--   BusinessHours: restaurantId
--   Category: restaurantId
--   Product: restaurantId
--   ProductPrice: productId → Product
--   ProductComponent: comboId → Product
--   StockMovement: restaurantId
--   Ingredient: restaurantId
--   ProductIngredient: productId → Product
--   ModifierGroup: restaurantId
--   ModifierOption: groupId → ModifierGroup
--   ModifierOptionIngredient: ingredientId → Ingredient
--   ProductModifierGroup: productId → Product
--   Menu: restaurantId
--   MenuSection: menuId → Menu
--   MenuItem: sectionId → MenuSection → menuId → Menu
--   Sector: restaurantId
--   Table: restaurantId
--   TimeSlot: restaurantId
--   TimeSlotTable: timeSlotId → TimeSlot
--   Reservation: restaurantId
--   ReservationTable: reservationId → Reservation
--   Order: restaurantId
--   OrderNumberCounter: restaurantId
--   OrderItem: orderId → Order
--   OrderItemModifier: orderItemId → OrderItem → orderId → Order
--   Client: restaurantId
--   CashRegister: restaurantId
--   CashRegisterOnSector: cashRegisterId → CashRegister
--   CashRegisterSession: cashRegisterId → CashRegister
--   CashSessionMethodCount: sessionId → CashRegisterSession → cashRegisterId → CashRegister
--   CashMovement: sessionId → CashRegisterSession → cashRegisterId → CashRegister
--   Expense: restaurantId
--   AuditLog: restaurantId
--   DeliveryConfig: restaurantId
--   DeliveryZone: deliveryConfigId → DeliveryConfig
--   DeliveryWindow: deliveryConfigId → DeliveryConfig
--   FiscalConfiguration: restaurantId
--   Invoice: restaurantId
--   Station: restaurantId
--   StationCategory: stationId → Station
--   Printer: restaurantId
--   PrintJob: printerId → Printer
--   Supplier: restaurantId
--   IngredientSupplier: ingredientId → Ingredient
--   SupplierLedgerEntry: supplierId → Supplier
--   PurchaseOrder: supplierId → Supplier
--   PurchaseOrderItem: purchaseOrderId → PurchaseOrder → supplierId → Supplier
--   HomePageLink: restaurantId
-- Excluidas:
--   PasswordResetToken (tokens de seguridad: nunca salen de la nube)
--   RegistrationInvite (invitaciones: solo existen en la nube)
--   ReservedSlug (global, no es de un restaurante)
--   SyncChange (es el propio registro)
--   SyncLog (modelo viejo sin uso)

-- Aviso agrupado por restaurante (la API escucha este canal en la nube).
CREATE OR REPLACE FUNCTION "sync_notify_changes"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('mangiar_sync', r."restaurantId") FROM (SELECT DISTINCT "restaurantId" FROM inserted_changes) r;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_notify" ON "SyncChange";
CREATE TRIGGER "sync_notify" AFTER INSERT ON "SyncChange" REFERENCING NEW TABLE AS inserted_changes FOR EACH STATEMENT EXECUTE FUNCTION "sync_notify_changes"();

-- Tablas que se sincronizan, en orden de dependencias (padres primero). syncable=false: tiene trigger pero no viaja.
CREATE OR REPLACE FUNCTION "sync_tables"() RETURNS TABLE("position" int, "tableName" text, "syncable" boolean) LANGUAGE sql IMMUTABLE AS $$
  VALUES (1, 'Restaurant', true),
         (2, 'BusinessHours', true),
         (3, 'CashRegister', true),
         (4, 'Category', true),
         (5, 'Client', true),
         (6, 'FiscalConfiguration', false),
         (7, 'HomePageLink', true),
         (8, 'Ingredient', true),
         (9, 'Menu', true),
         (10, 'ModifierGroup', true),
         (11, 'OrderNumberCounter', true),
         (12, 'Sector', true),
         (13, 'Station', true),
         (14, 'Subscription', true),
         (15, 'Supplier', true),
         (16, 'TimeSlot', true),
         (17, 'User', true),
         (18, 'AuditLog', true),
         (19, 'CashRegisterOnSector', true),
         (20, 'CashRegisterSession', true),
         (21, 'DeliveryConfig', true),
         (22, 'Expense', true),
         (23, 'IngredientSupplier', true),
         (24, 'MenuSection', true),
         (25, 'ModifierOption', true),
         (26, 'Printer', true),
         (27, 'Product', true),
         (28, 'PurchaseOrder', true),
         (29, 'Reservation', true),
         (30, 'StationCategory', true),
         (31, 'Table', true),
         (32, 'UserPermissionGrant', true),
         (33, 'CashMovement', true),
         (34, 'CashSessionMethodCount', true),
         (35, 'DeliveryWindow', true),
         (36, 'DeliveryZone', true),
         (37, 'MenuItem', true),
         (38, 'ModifierOptionIngredient', true),
         (39, 'PrintJob', true),
         (40, 'ProductComponent', true),
         (41, 'ProductIngredient', true),
         (42, 'ProductModifierGroup', true),
         (43, 'ProductPrice', true),
         (44, 'PurchaseOrderItem', true),
         (45, 'ReservationTable', true),
         (46, 'StockMovement', true),
         (47, 'TimeSlotTable', true),
         (48, 'Order', true),
         (49, 'SupplierLedgerEntry', true),
         (50, 'Invoice', true),
         (51, 'OrderItem', true),
         (52, 'OrderItemModifier', true)
$$;

CREATE OR REPLACE FUNCTION "sync_scope_User"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "User" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_UserPermissionGrant"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "UserPermissionGrant" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_Restaurant"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "Restaurant" t WHERE t."id" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_Subscription"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "Subscription" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_BusinessHours"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "BusinessHours" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_Category"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "Category" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_Product"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "Product" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_ProductPrice"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "ProductPrice" t JOIN "Product" p0 ON p0."id" = t."productId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_ProductComponent"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "ProductComponent" t JOIN "Product" p0 ON p0."id" = t."comboId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_StockMovement"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "StockMovement" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_Ingredient"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "Ingredient" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_ProductIngredient"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "ProductIngredient" t JOIN "Product" p0 ON p0."id" = t."productId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_ModifierGroup"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "ModifierGroup" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_ModifierOption"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "ModifierOption" t JOIN "ModifierGroup" p0 ON p0."id" = t."groupId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_ModifierOptionIngredient"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "ModifierOptionIngredient" t JOIN "Ingredient" p0 ON p0."id" = t."ingredientId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_ProductModifierGroup"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "ProductModifierGroup" t JOIN "Product" p0 ON p0."id" = t."productId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_Menu"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "Menu" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_MenuSection"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "MenuSection" t JOIN "Menu" p0 ON p0."id" = t."menuId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_MenuItem"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "MenuItem" t JOIN "MenuSection" p0 ON p0."id" = t."sectionId" JOIN "Menu" p1 ON p1."id" = p0."menuId" WHERE p1."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_Sector"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "Sector" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_Table"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "Table" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_TimeSlot"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "TimeSlot" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_TimeSlotTable"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "TimeSlotTable" t JOIN "TimeSlot" p0 ON p0."id" = t."timeSlotId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_Reservation"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "Reservation" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_ReservationTable"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "ReservationTable" t JOIN "Reservation" p0 ON p0."id" = t."reservationId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_Order"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "Order" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_OrderNumberCounter"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "OrderNumberCounter" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_OrderItem"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "OrderItem" t JOIN "Order" p0 ON p0."id" = t."orderId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_OrderItemModifier"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "OrderItemModifier" t JOIN "OrderItem" p0 ON p0."id" = t."orderItemId" JOIN "Order" p1 ON p1."id" = p0."orderId" WHERE p1."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_Client"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "Client" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_CashRegister"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "CashRegister" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_CashRegisterOnSector"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "CashRegisterOnSector" t JOIN "CashRegister" p0 ON p0."id" = t."cashRegisterId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_CashRegisterSession"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "CashRegisterSession" t JOIN "CashRegister" p0 ON p0."id" = t."cashRegisterId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_CashSessionMethodCount"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "CashSessionMethodCount" t JOIN "CashRegisterSession" p0 ON p0."id" = t."sessionId" JOIN "CashRegister" p1 ON p1."id" = p0."cashRegisterId" WHERE p1."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_CashMovement"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "CashMovement" t JOIN "CashRegisterSession" p0 ON p0."id" = t."sessionId" JOIN "CashRegister" p1 ON p1."id" = p0."cashRegisterId" WHERE p1."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_Expense"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "Expense" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_AuditLog"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "AuditLog" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_DeliveryConfig"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "DeliveryConfig" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_DeliveryZone"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "DeliveryZone" t JOIN "DeliveryConfig" p0 ON p0."id" = t."deliveryConfigId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_DeliveryWindow"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "DeliveryWindow" t JOIN "DeliveryConfig" p0 ON p0."id" = t."deliveryConfigId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_FiscalConfiguration"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "FiscalConfiguration" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_Invoice"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "Invoice" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_Station"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "Station" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_StationCategory"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "StationCategory" t JOIN "Station" p0 ON p0."id" = t."stationId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_Printer"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "Printer" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_PrintJob"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "PrintJob" t JOIN "Printer" p0 ON p0."id" = t."printerId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_Supplier"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "Supplier" t WHERE t."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_IngredientSupplier"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "IngredientSupplier" t JOIN "Ingredient" p0 ON p0."id" = t."ingredientId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_SupplierLedgerEntry"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "SupplierLedgerEntry" t JOIN "Supplier" p0 ON p0."id" = t."supplierId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_PurchaseOrder"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "PurchaseOrder" t JOIN "Supplier" p0 ON p0."id" = t."supplierId" WHERE p0."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_PurchaseOrderItem"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "PurchaseOrderItem" t JOIN "PurchaseOrder" p0 ON p0."id" = t."purchaseOrderId" JOIN "Supplier" p1 ON p1."id" = p0."supplierId" WHERE p1."restaurantId" = rid $$;
CREATE OR REPLACE FUNCTION "sync_scope_HomePageLink"(rid text) RETURNS TABLE("id" text) LANGUAGE sql STABLE AS $$ SELECT t."id" FROM "HomePageLink" t WHERE t."restaurantId" = rid $$;

-- User: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_User"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'User', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'User', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "User";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "User" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_User"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "User";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "User" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_User"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "User";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "User" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_User"();

-- UserPermissionGrant: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_UserPermissionGrant"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'UserPermissionGrant', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'UserPermissionGrant', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "UserPermissionGrant";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "UserPermissionGrant" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_UserPermissionGrant"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "UserPermissionGrant";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "UserPermissionGrant" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_UserPermissionGrant"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "UserPermissionGrant";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "UserPermissionGrant" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_UserPermissionGrant"();

-- Restaurant: es el restaurante
CREATE OR REPLACE FUNCTION "sync_log_Restaurant"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."id", 'Restaurant', t."id", 'D' FROM old_rows t;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."id", 'Restaurant', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "Restaurant";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "Restaurant" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Restaurant"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "Restaurant";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "Restaurant" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Restaurant"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "Restaurant";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "Restaurant" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Restaurant"();

-- Subscription: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_Subscription"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Subscription', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Subscription', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "Subscription";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "Subscription" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Subscription"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "Subscription";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "Subscription" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Subscription"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "Subscription";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "Subscription" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Subscription"();

-- BusinessHours: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_BusinessHours"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'BusinessHours', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'BusinessHours', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "BusinessHours";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "BusinessHours" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_BusinessHours"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "BusinessHours";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "BusinessHours" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_BusinessHours"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "BusinessHours";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "BusinessHours" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_BusinessHours"();

-- Category: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_Category"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Category', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Category', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "Category";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "Category" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Category"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "Category";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "Category" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Category"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "Category";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "Category" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Category"();

-- Product: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_Product"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Product', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Product', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "Product";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "Product" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Product"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "Product";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "Product" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Product"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "Product";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "Product" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Product"();

-- ProductPrice: productId → Product
CREATE OR REPLACE FUNCTION "sync_log_ProductPrice"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'ProductPrice', t."id", 'D' FROM old_rows t
    JOIN "Product" p0 ON p0."id" = t."productId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'ProductPrice', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "Product" p0 ON p0."id" = t."productId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "ProductPrice";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "ProductPrice" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ProductPrice"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "ProductPrice";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "ProductPrice" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ProductPrice"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "ProductPrice";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "ProductPrice" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ProductPrice"();

-- ProductComponent: comboId → Product
CREATE OR REPLACE FUNCTION "sync_log_ProductComponent"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'ProductComponent', t."id", 'D' FROM old_rows t
    JOIN "Product" p0 ON p0."id" = t."comboId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'ProductComponent', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "Product" p0 ON p0."id" = t."comboId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "ProductComponent";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "ProductComponent" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ProductComponent"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "ProductComponent";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "ProductComponent" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ProductComponent"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "ProductComponent";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "ProductComponent" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ProductComponent"();

-- StockMovement: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_StockMovement"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'StockMovement', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'StockMovement', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "StockMovement";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "StockMovement" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_StockMovement"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "StockMovement";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "StockMovement" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_StockMovement"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "StockMovement";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "StockMovement" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_StockMovement"();

-- Ingredient: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_Ingredient"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Ingredient', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Ingredient', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "Ingredient";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "Ingredient" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Ingredient"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "Ingredient";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "Ingredient" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Ingredient"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "Ingredient";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "Ingredient" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Ingredient"();

-- ProductIngredient: productId → Product
CREATE OR REPLACE FUNCTION "sync_log_ProductIngredient"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'ProductIngredient', t."id", 'D' FROM old_rows t
    JOIN "Product" p0 ON p0."id" = t."productId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'ProductIngredient', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "Product" p0 ON p0."id" = t."productId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "ProductIngredient";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "ProductIngredient" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ProductIngredient"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "ProductIngredient";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "ProductIngredient" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ProductIngredient"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "ProductIngredient";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "ProductIngredient" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ProductIngredient"();

-- ModifierGroup: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_ModifierGroup"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'ModifierGroup', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'ModifierGroup', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "ModifierGroup";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "ModifierGroup" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ModifierGroup"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "ModifierGroup";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "ModifierGroup" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ModifierGroup"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "ModifierGroup";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "ModifierGroup" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ModifierGroup"();

-- ModifierOption: groupId → ModifierGroup
CREATE OR REPLACE FUNCTION "sync_log_ModifierOption"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'ModifierOption', t."id", 'D' FROM old_rows t
    JOIN "ModifierGroup" p0 ON p0."id" = t."groupId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'ModifierOption', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "ModifierGroup" p0 ON p0."id" = t."groupId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "ModifierOption";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "ModifierOption" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ModifierOption"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "ModifierOption";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "ModifierOption" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ModifierOption"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "ModifierOption";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "ModifierOption" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ModifierOption"();

-- ModifierOptionIngredient: ingredientId → Ingredient
CREATE OR REPLACE FUNCTION "sync_log_ModifierOptionIngredient"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'ModifierOptionIngredient', t."id", 'D' FROM old_rows t
    JOIN "Ingredient" p0 ON p0."id" = t."ingredientId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'ModifierOptionIngredient', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "Ingredient" p0 ON p0."id" = t."ingredientId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "ModifierOptionIngredient";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "ModifierOptionIngredient" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ModifierOptionIngredient"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "ModifierOptionIngredient";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "ModifierOptionIngredient" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ModifierOptionIngredient"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "ModifierOptionIngredient";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "ModifierOptionIngredient" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ModifierOptionIngredient"();

-- ProductModifierGroup: productId → Product
CREATE OR REPLACE FUNCTION "sync_log_ProductModifierGroup"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'ProductModifierGroup', t."id", 'D' FROM old_rows t
    JOIN "Product" p0 ON p0."id" = t."productId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'ProductModifierGroup', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "Product" p0 ON p0."id" = t."productId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "ProductModifierGroup";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "ProductModifierGroup" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ProductModifierGroup"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "ProductModifierGroup";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "ProductModifierGroup" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ProductModifierGroup"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "ProductModifierGroup";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "ProductModifierGroup" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ProductModifierGroup"();

-- Menu: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_Menu"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Menu', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Menu', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "Menu";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "Menu" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Menu"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "Menu";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "Menu" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Menu"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "Menu";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "Menu" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Menu"();

-- MenuSection: menuId → Menu
CREATE OR REPLACE FUNCTION "sync_log_MenuSection"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'MenuSection', t."id", 'D' FROM old_rows t
    JOIN "Menu" p0 ON p0."id" = t."menuId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'MenuSection', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "Menu" p0 ON p0."id" = t."menuId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "MenuSection";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "MenuSection" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_MenuSection"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "MenuSection";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "MenuSection" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_MenuSection"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "MenuSection";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "MenuSection" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_MenuSection"();

-- MenuItem: sectionId → MenuSection → menuId → Menu
CREATE OR REPLACE FUNCTION "sync_log_MenuItem"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p1."restaurantId", 'MenuItem', t."id", 'D' FROM old_rows t
    JOIN "MenuSection" p0 ON p0."id" = t."sectionId"
    JOIN "Menu" p1 ON p1."id" = p0."menuId"
    WHERE p1."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p1."restaurantId", 'MenuItem', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "MenuSection" p0 ON p0."id" = t."sectionId"
    JOIN "Menu" p1 ON p1."id" = p0."menuId"
    WHERE p1."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "MenuItem";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "MenuItem" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_MenuItem"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "MenuItem";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "MenuItem" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_MenuItem"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "MenuItem";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "MenuItem" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_MenuItem"();

-- Sector: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_Sector"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Sector', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Sector', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "Sector";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "Sector" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Sector"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "Sector";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "Sector" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Sector"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "Sector";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "Sector" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Sector"();

-- Table: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_Table"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Table', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Table', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "Table";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "Table" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Table"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "Table";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "Table" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Table"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "Table";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "Table" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Table"();

-- TimeSlot: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_TimeSlot"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'TimeSlot', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'TimeSlot', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "TimeSlot";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "TimeSlot" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_TimeSlot"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "TimeSlot";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "TimeSlot" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_TimeSlot"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "TimeSlot";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "TimeSlot" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_TimeSlot"();

-- TimeSlotTable: timeSlotId → TimeSlot
CREATE OR REPLACE FUNCTION "sync_log_TimeSlotTable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'TimeSlotTable', t."id", 'D' FROM old_rows t
    JOIN "TimeSlot" p0 ON p0."id" = t."timeSlotId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'TimeSlotTable', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "TimeSlot" p0 ON p0."id" = t."timeSlotId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "TimeSlotTable";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "TimeSlotTable" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_TimeSlotTable"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "TimeSlotTable";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "TimeSlotTable" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_TimeSlotTable"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "TimeSlotTable";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "TimeSlotTable" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_TimeSlotTable"();

-- Reservation: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_Reservation"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Reservation', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Reservation', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "Reservation";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "Reservation" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Reservation"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "Reservation";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "Reservation" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Reservation"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "Reservation";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "Reservation" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Reservation"();

-- ReservationTable: reservationId → Reservation
CREATE OR REPLACE FUNCTION "sync_log_ReservationTable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'ReservationTable', t."id", 'D' FROM old_rows t
    JOIN "Reservation" p0 ON p0."id" = t."reservationId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'ReservationTable', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "Reservation" p0 ON p0."id" = t."reservationId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "ReservationTable";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "ReservationTable" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ReservationTable"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "ReservationTable";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "ReservationTable" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ReservationTable"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "ReservationTable";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "ReservationTable" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_ReservationTable"();

-- Order: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_Order"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Order', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Order', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "Order";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "Order" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Order"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "Order";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "Order" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Order"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "Order";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "Order" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Order"();

-- OrderNumberCounter: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_OrderNumberCounter"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'OrderNumberCounter', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'OrderNumberCounter', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "OrderNumberCounter";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "OrderNumberCounter" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_OrderNumberCounter"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "OrderNumberCounter";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "OrderNumberCounter" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_OrderNumberCounter"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "OrderNumberCounter";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "OrderNumberCounter" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_OrderNumberCounter"();

-- OrderItem: orderId → Order
CREATE OR REPLACE FUNCTION "sync_log_OrderItem"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'OrderItem', t."id", 'D' FROM old_rows t
    JOIN "Order" p0 ON p0."id" = t."orderId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'OrderItem', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "Order" p0 ON p0."id" = t."orderId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "OrderItem";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "OrderItem" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_OrderItem"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "OrderItem";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "OrderItem" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_OrderItem"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "OrderItem";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "OrderItem" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_OrderItem"();

-- OrderItemModifier: orderItemId → OrderItem → orderId → Order
CREATE OR REPLACE FUNCTION "sync_log_OrderItemModifier"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p1."restaurantId", 'OrderItemModifier', t."id", 'D' FROM old_rows t
    JOIN "OrderItem" p0 ON p0."id" = t."orderItemId"
    JOIN "Order" p1 ON p1."id" = p0."orderId"
    WHERE p1."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p1."restaurantId", 'OrderItemModifier', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "OrderItem" p0 ON p0."id" = t."orderItemId"
    JOIN "Order" p1 ON p1."id" = p0."orderId"
    WHERE p1."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "OrderItemModifier";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "OrderItemModifier" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_OrderItemModifier"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "OrderItemModifier";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "OrderItemModifier" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_OrderItemModifier"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "OrderItemModifier";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "OrderItemModifier" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_OrderItemModifier"();

-- Client: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_Client"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Client', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Client', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "Client";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "Client" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Client"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "Client";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "Client" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Client"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "Client";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "Client" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Client"();

-- CashRegister: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_CashRegister"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'CashRegister', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'CashRegister', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "CashRegister";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "CashRegister" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_CashRegister"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "CashRegister";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "CashRegister" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_CashRegister"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "CashRegister";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "CashRegister" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_CashRegister"();

-- CashRegisterOnSector: cashRegisterId → CashRegister
CREATE OR REPLACE FUNCTION "sync_log_CashRegisterOnSector"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'CashRegisterOnSector', t."id", 'D' FROM old_rows t
    JOIN "CashRegister" p0 ON p0."id" = t."cashRegisterId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'CashRegisterOnSector', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "CashRegister" p0 ON p0."id" = t."cashRegisterId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "CashRegisterOnSector";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "CashRegisterOnSector" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_CashRegisterOnSector"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "CashRegisterOnSector";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "CashRegisterOnSector" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_CashRegisterOnSector"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "CashRegisterOnSector";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "CashRegisterOnSector" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_CashRegisterOnSector"();

-- CashRegisterSession: cashRegisterId → CashRegister
CREATE OR REPLACE FUNCTION "sync_log_CashRegisterSession"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'CashRegisterSession', t."id", 'D' FROM old_rows t
    JOIN "CashRegister" p0 ON p0."id" = t."cashRegisterId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'CashRegisterSession', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "CashRegister" p0 ON p0."id" = t."cashRegisterId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "CashRegisterSession";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "CashRegisterSession" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_CashRegisterSession"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "CashRegisterSession";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "CashRegisterSession" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_CashRegisterSession"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "CashRegisterSession";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "CashRegisterSession" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_CashRegisterSession"();

-- CashSessionMethodCount: sessionId → CashRegisterSession → cashRegisterId → CashRegister
CREATE OR REPLACE FUNCTION "sync_log_CashSessionMethodCount"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p1."restaurantId", 'CashSessionMethodCount', t."id", 'D' FROM old_rows t
    JOIN "CashRegisterSession" p0 ON p0."id" = t."sessionId"
    JOIN "CashRegister" p1 ON p1."id" = p0."cashRegisterId"
    WHERE p1."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p1."restaurantId", 'CashSessionMethodCount', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "CashRegisterSession" p0 ON p0."id" = t."sessionId"
    JOIN "CashRegister" p1 ON p1."id" = p0."cashRegisterId"
    WHERE p1."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "CashSessionMethodCount";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "CashSessionMethodCount" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_CashSessionMethodCount"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "CashSessionMethodCount";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "CashSessionMethodCount" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_CashSessionMethodCount"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "CashSessionMethodCount";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "CashSessionMethodCount" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_CashSessionMethodCount"();

-- CashMovement: sessionId → CashRegisterSession → cashRegisterId → CashRegister
CREATE OR REPLACE FUNCTION "sync_log_CashMovement"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p1."restaurantId", 'CashMovement', t."id", 'D' FROM old_rows t
    JOIN "CashRegisterSession" p0 ON p0."id" = t."sessionId"
    JOIN "CashRegister" p1 ON p1."id" = p0."cashRegisterId"
    WHERE p1."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p1."restaurantId", 'CashMovement', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "CashRegisterSession" p0 ON p0."id" = t."sessionId"
    JOIN "CashRegister" p1 ON p1."id" = p0."cashRegisterId"
    WHERE p1."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "CashMovement";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "CashMovement" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_CashMovement"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "CashMovement";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "CashMovement" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_CashMovement"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "CashMovement";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "CashMovement" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_CashMovement"();

-- Expense: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_Expense"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Expense', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Expense', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "Expense";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "Expense" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Expense"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "Expense";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "Expense" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Expense"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "Expense";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "Expense" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Expense"();

-- AuditLog: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_AuditLog"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'AuditLog', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'AuditLog', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "AuditLog";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "AuditLog" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_AuditLog"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "AuditLog";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "AuditLog" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_AuditLog"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "AuditLog";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "AuditLog" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_AuditLog"();

-- DeliveryConfig: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_DeliveryConfig"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'DeliveryConfig', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'DeliveryConfig', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "DeliveryConfig";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "DeliveryConfig" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_DeliveryConfig"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "DeliveryConfig";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "DeliveryConfig" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_DeliveryConfig"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "DeliveryConfig";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "DeliveryConfig" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_DeliveryConfig"();

-- DeliveryZone: deliveryConfigId → DeliveryConfig
CREATE OR REPLACE FUNCTION "sync_log_DeliveryZone"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'DeliveryZone', t."id", 'D' FROM old_rows t
    JOIN "DeliveryConfig" p0 ON p0."id" = t."deliveryConfigId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'DeliveryZone', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "DeliveryConfig" p0 ON p0."id" = t."deliveryConfigId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "DeliveryZone";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "DeliveryZone" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_DeliveryZone"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "DeliveryZone";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "DeliveryZone" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_DeliveryZone"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "DeliveryZone";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "DeliveryZone" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_DeliveryZone"();

-- DeliveryWindow: deliveryConfigId → DeliveryConfig
CREATE OR REPLACE FUNCTION "sync_log_DeliveryWindow"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'DeliveryWindow', t."id", 'D' FROM old_rows t
    JOIN "DeliveryConfig" p0 ON p0."id" = t."deliveryConfigId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'DeliveryWindow', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "DeliveryConfig" p0 ON p0."id" = t."deliveryConfigId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "DeliveryWindow";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "DeliveryWindow" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_DeliveryWindow"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "DeliveryWindow";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "DeliveryWindow" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_DeliveryWindow"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "DeliveryWindow";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "DeliveryWindow" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_DeliveryWindow"();

-- FiscalConfiguration: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_FiscalConfiguration"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'FiscalConfiguration', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'FiscalConfiguration', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "FiscalConfiguration";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "FiscalConfiguration" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_FiscalConfiguration"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "FiscalConfiguration";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "FiscalConfiguration" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_FiscalConfiguration"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "FiscalConfiguration";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "FiscalConfiguration" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_FiscalConfiguration"();

-- Invoice: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_Invoice"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Invoice', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Invoice', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "Invoice";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "Invoice" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Invoice"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "Invoice";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "Invoice" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Invoice"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "Invoice";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "Invoice" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Invoice"();

-- Station: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_Station"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Station', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Station', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "Station";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "Station" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Station"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "Station";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "Station" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Station"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "Station";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "Station" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Station"();

-- StationCategory: stationId → Station
CREATE OR REPLACE FUNCTION "sync_log_StationCategory"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'StationCategory', t."id", 'D' FROM old_rows t
    JOIN "Station" p0 ON p0."id" = t."stationId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'StationCategory', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "Station" p0 ON p0."id" = t."stationId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "StationCategory";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "StationCategory" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_StationCategory"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "StationCategory";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "StationCategory" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_StationCategory"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "StationCategory";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "StationCategory" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_StationCategory"();

-- Printer: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_Printer"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Printer', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Printer', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "Printer";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "Printer" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Printer"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "Printer";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "Printer" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Printer"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "Printer";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "Printer" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Printer"();

-- PrintJob: printerId → Printer
CREATE OR REPLACE FUNCTION "sync_log_PrintJob"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'PrintJob', t."id", 'D' FROM old_rows t
    JOIN "Printer" p0 ON p0."id" = t."printerId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'PrintJob', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "Printer" p0 ON p0."id" = t."printerId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "PrintJob";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "PrintJob" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_PrintJob"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "PrintJob";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "PrintJob" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_PrintJob"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "PrintJob";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "PrintJob" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_PrintJob"();

-- Supplier: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_Supplier"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Supplier', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'Supplier', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "Supplier";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "Supplier" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Supplier"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "Supplier";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "Supplier" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Supplier"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "Supplier";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "Supplier" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_Supplier"();

-- IngredientSupplier: ingredientId → Ingredient
CREATE OR REPLACE FUNCTION "sync_log_IngredientSupplier"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'IngredientSupplier', t."id", 'D' FROM old_rows t
    JOIN "Ingredient" p0 ON p0."id" = t."ingredientId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'IngredientSupplier', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "Ingredient" p0 ON p0."id" = t."ingredientId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "IngredientSupplier";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "IngredientSupplier" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_IngredientSupplier"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "IngredientSupplier";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "IngredientSupplier" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_IngredientSupplier"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "IngredientSupplier";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "IngredientSupplier" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_IngredientSupplier"();

-- SupplierLedgerEntry: supplierId → Supplier
CREATE OR REPLACE FUNCTION "sync_log_SupplierLedgerEntry"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'SupplierLedgerEntry', t."id", 'D' FROM old_rows t
    JOIN "Supplier" p0 ON p0."id" = t."supplierId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'SupplierLedgerEntry', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "Supplier" p0 ON p0."id" = t."supplierId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "SupplierLedgerEntry";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "SupplierLedgerEntry" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_SupplierLedgerEntry"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "SupplierLedgerEntry";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "SupplierLedgerEntry" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_SupplierLedgerEntry"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "SupplierLedgerEntry";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "SupplierLedgerEntry" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_SupplierLedgerEntry"();

-- PurchaseOrder: supplierId → Supplier
CREATE OR REPLACE FUNCTION "sync_log_PurchaseOrder"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'PurchaseOrder', t."id", 'D' FROM old_rows t
    JOIN "Supplier" p0 ON p0."id" = t."supplierId"
    WHERE p0."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p0."restaurantId", 'PurchaseOrder', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "Supplier" p0 ON p0."id" = t."supplierId"
    WHERE p0."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "PurchaseOrder";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "PurchaseOrder" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_PurchaseOrder"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "PurchaseOrder";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "PurchaseOrder" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_PurchaseOrder"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "PurchaseOrder";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "PurchaseOrder" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_PurchaseOrder"();

-- PurchaseOrderItem: purchaseOrderId → PurchaseOrder → supplierId → Supplier
CREATE OR REPLACE FUNCTION "sync_log_PurchaseOrderItem"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p1."restaurantId", 'PurchaseOrderItem', t."id", 'D' FROM old_rows t
    JOIN "PurchaseOrder" p0 ON p0."id" = t."purchaseOrderId"
    JOIN "Supplier" p1 ON p1."id" = p0."supplierId"
    WHERE p1."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT p1."restaurantId", 'PurchaseOrderItem', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t
    JOIN "PurchaseOrder" p0 ON p0."id" = t."purchaseOrderId"
    JOIN "Supplier" p1 ON p1."id" = p0."supplierId"
    WHERE p1."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "PurchaseOrderItem";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "PurchaseOrderItem" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_PurchaseOrderItem"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "PurchaseOrderItem";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "PurchaseOrderItem" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_PurchaseOrderItem"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "PurchaseOrderItem";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "PurchaseOrderItem" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_PurchaseOrderItem"();

-- HomePageLink: restaurantId
CREATE OR REPLACE FUNCTION "sync_log_HomePageLink"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'HomePageLink', t."id", 'D' FROM old_rows t WHERE t."restaurantId" IS NOT NULL;
  ELSE
    INSERT INTO "SyncChange" ("restaurantId", "tableName", "rowId", "op")
    SELECT t."restaurantId", 'HomePageLink', t."id", CASE TG_OP WHEN 'INSERT' THEN 'I' ELSE 'U' END FROM new_rows t WHERE t."restaurantId" IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS "sync_log_ins" ON "HomePageLink";
CREATE TRIGGER "sync_log_ins" AFTER INSERT ON "HomePageLink" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_HomePageLink"();
DROP TRIGGER IF EXISTS "sync_log_upd" ON "HomePageLink";
CREATE TRIGGER "sync_log_upd" AFTER UPDATE ON "HomePageLink" REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_HomePageLink"();
DROP TRIGGER IF EXISTS "sync_log_del" ON "HomePageLink";
CREATE TRIGGER "sync_log_del" AFTER DELETE ON "HomePageLink" REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "sync_log_HomePageLink"();
