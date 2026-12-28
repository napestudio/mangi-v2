import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import configuration from "./config/configuration";
import { validate } from "./config/env.validation";
import { AuditModule } from "./common/audit/audit.module";
import { CryptoModule } from "./common/crypto/crypto.module";
import { MailModule } from "./common/mail/mail.module";
import { KeyValueModule } from "./common/kv/kv.module";
import { PrismaModule } from "./prisma/prisma.module";
import { AuthModule } from "./modules/auth/auth.module";
import { BusinessHoursModule } from "./modules/business-hours/business-hours.module";
import { CashModule } from "./modules/cash/cash.module";
import { CategoriesModule } from "./modules/categories/categories.module";
import { DeliveryModule } from "./modules/delivery/delivery.module";
import { ExpensesModule } from "./modules/expenses/expenses.module";
import { FiscalModule } from "./modules/fiscal/fiscal.module";
import { HealthModule } from "./modules/health/health.module";
import { PrintingModule } from "./modules/printing/printing.module";
import { InventoryModule } from "./modules/inventory/inventory.module";
import { MenusModule } from "./modules/menus/menus.module";
import { OfflineModule } from "./modules/offline/offline.module";
import { SyncModule } from "./modules/sync/sync.module";
import { OrdersModule } from "./modules/orders/orders.module";
import { ProductsModule } from "./modules/products/products.module";
import { ReservationsModule } from "./modules/reservations/reservations.module";
import { RestaurantsModule } from "./modules/restaurants/restaurants.module";
import { SalonModule } from "./modules/salon/salon.module";
import { SubscriptionsModule } from "./modules/subscriptions/subscriptions.module";
import { SuppliersModule } from "./modules/suppliers/suppliers.module";
import { UsersModule } from "./modules/users/users.module";
import { WebsocketsModule } from "./modules/websockets/websockets.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // El servidor local (modo offline) recibe toda su configuración de la app de escritorio:
      // nunca leer un .env de la carpeta desde donde se lo lance.
      ignoreEnvFile: process.env["DEPLOYMENT_MODE"] === "local",
      load: [configuration],
      validate,
    }),
    ThrottlerModule.forRoot([{ name: "default", ttl: 60000, limit: 100 }]),
    KeyValueModule,
    PrismaModule,
    AuditModule,
    CryptoModule,
    MailModule,
    AuthModule,
    UsersModule,
    RestaurantsModule,
    BusinessHoursModule,
    CategoriesModule,
    ProductsModule,
    MenusModule,
    OfflineModule,
    SyncModule,
    InventoryModule,
    OrdersModule,
    SalonModule,
    CashModule,
    ReservationsModule,
    SuppliersModule,
    ExpensesModule,
    DeliveryModule,
    FiscalModule,
    PrintingModule,
    SubscriptionsModule,
    WebsocketsModule,
    HealthModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
