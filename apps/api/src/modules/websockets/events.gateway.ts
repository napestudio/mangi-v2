import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import { SkipThrottle } from "@nestjs/throttler";
import { TableStatus } from "@mangiar/shared";
import type { Server, Socket } from "socket.io";
import { PrismaService } from "../../prisma/prisma.service";
import type { AccessTokenPayload } from "../auth/types";
import { TablesService } from "../salon/tables.service";

interface SubscribeRestaurantPayload {
  restaurantId: string;
  deviceId?: string;
}

interface UpdateTableStatusPayload {
  restaurantId: string;
  tableId: string;
  status: TableStatus;
}

// CORS del socket: lo configura `ConfiguredIoAdapter` (main.ts) con la misma lista que HTTP.
@SkipThrottle()
@WebSocketGateway()
export class EventsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(EventsGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly tablesService: TablesService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    const restaurantId = await this.authenticatedRestaurantId(client);
    if (!restaurantId) {
      this.logger.warn(`Rejected unauthenticated socket ${client.id}`);
      client.disconnect(true);
    }
  }

  /**
   * Resuelve (una sola vez por socket) el restaurant del usuario autenticado. Los handlers de
   * mensajes lo esperan con `await`: el cliente emite `subscribe:restaurant` apenas conecta, y ese
   * mensaje llega antes de que termine la consulta a la base de `handleConnection`.
   * El tenant sale siempre del usuario autenticado, nunca del payload que manda el cliente.
   */
  private authenticatedRestaurantId(client: Socket): Promise<string | null> {
    const cached = client.data["restaurantId"] as Promise<string | null> | undefined;
    if (cached) return cached;
    const pending = this.resolveRestaurantId(client);
    client.data["restaurantId"] = pending;
    return pending;
  }

  private async resolveRestaurantId(client: Socket): Promise<string | null> {
    let token: string;
    try {
      token = this.extractToken(client);
    } catch {
      return null;
    }
    return (await this.resolveUser(client, token)) ?? (await this.resolveSyncDevice(client, token));
  }

  private async resolveUser(client: Socket, token: string): Promise<string | null> {
    try {
      const payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token, {
        secret: this.configService.getOrThrow<string>("app.jwt.accessSecret"),
      });
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { restaurantId: true, isActive: true, restaurant: { select: { offlineDeviceId: true } } },
      });
      if (!user?.isActive || !user.restaurantId) return null;
      // Modo offline: en la nube, un restaurante cuya PC del local tiene el control no recibe tiempo
      // real (igual que el 423 de HTTP). En el servidor local sí, ahí el restaurante es el de la PC.
      if (user.restaurant?.offlineDeviceId && !this.configService.get<boolean>("app.isLocal", false)) return null;
      client.data["userId"] = payload.sub;
      client.data["kind"] = "user";
      return user.restaurantId;
    } catch {
      return null;
    }
  }

  /**
   * Token de dispositivo de la PC con la copia local (ver SyncDeviceService: mismo secreto derivado).
   * Esa conexión SOLO puede escuchar `sync:changes` (sala mirror), nunca la sala del restaurante.
   */
  private async resolveSyncDevice(client: Socket, token: string): Promise<string | null> {
    try {
      const secret = `${this.configService.getOrThrow<string>("app.jwt.accessSecret")}:sync-device`;
      const payload = await this.jwtService.verifyAsync<{ sub: string; rid: string; type: string }>(token, { secret });
      if (payload.type !== "device") return null;
      const restaurant = await this.prisma.restaurant.findUnique({
        where: { id: payload.rid },
        select: { mirrorDeviceId: true },
      });
      if (restaurant?.mirrorDeviceId !== payload.sub) return null;
      client.data["kind"] = "device";
      return payload.rid;
    } catch {
      return null;
    }
  }

  handleDisconnect(client: Socket): void {
    this.logger.debug(`Socket disconnected: ${client.id}`);
  }

  @SubscribeMessage("subscribe:restaurant")
  async handleSubscribeRestaurant(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: SubscribeRestaurantPayload,
  ): Promise<void> {
    const restaurantId = await this.authenticatedRestaurantId(client);
    if (!restaurantId || client.data["kind"] !== "user") return;
    if (body.restaurantId !== restaurantId) {
      this.logger.warn(`Socket ${client.id} tried to join foreign restaurant ${body.restaurantId}`);
      return;
    }
    await client.join(this.restaurantRoom(restaurantId));
  }

  /**
   * Modo offline: la PC que mantiene la copia local de su restaurante se suscribe acá para recibir
   * `sync:changes` (ver SyncNotifierService). Sala aparte para no mandarle esos avisos a cada tablet.
   */
  @SubscribeMessage("subscribe:mirror")
  async handleSubscribeMirror(@ConnectedSocket() client: Socket): Promise<void> {
    const restaurantId = await this.authenticatedRestaurantId(client);
    if (!restaurantId || client.data["kind"] !== "device") return;
    await client.join(this.mirrorRoom(restaurantId));
  }

  @SubscribeMessage("table:update_status")
  async handleTableUpdateStatus(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: UpdateTableStatusPayload,
  ): Promise<void> {
    const restaurantId = await this.authenticatedRestaurantId(client);
    if (!restaurantId || client.data["kind"] !== "user" || body.restaurantId !== restaurantId) {
      this.logger.warn(`Socket ${client.id} tried to update a table outside its restaurant`);
      return;
    }
    if (!Object.values(TableStatus).includes(body.status)) {
      this.logger.warn(`Rejected invalid table status "${body.status}" for table ${body.tableId}`);
      return;
    }

    try {
      const table = await this.tablesService.updateStatus(body.restaurantId, body.tableId, { status: body.status });
      this.emitTableStatusChanged(body.restaurantId, table.id, table.status as unknown as TableStatus);
    } catch {
      this.logger.warn(
        `Rejected table status update for unknown table ${body.tableId} in restaurant ${body.restaurantId}`,
      );
    }
  }

  emitTableStatusChanged(restaurantId: string, tableId: string, status: TableStatus): void {
    this.server.to(this.restaurantRoom(restaurantId)).emit("table:status_changed", { id: tableId, status });
  }

  emitOrderCreated(restaurantId: string, order: unknown): void {
    this.server.to(this.restaurantRoom(restaurantId)).emit("order:created", { order });
  }

  emitOrderUpdated(restaurantId: string, id: string, status: string): void {
    this.server.to(this.restaurantRoom(restaurantId)).emit("order:updated", { id, status });
  }

  emitOrderDeleted(restaurantId: string, id: string): void {
    this.server.to(this.restaurantRoom(restaurantId)).emit("order:deleted", { id });
  }

  emitReservationCreated(restaurantId: string, reservation: unknown): void {
    this.server.to(this.restaurantRoom(restaurantId)).emit("reservation:created", { reservation });
  }

  emitReservationUpdated(restaurantId: string, id: string, status: string): void {
    this.server.to(this.restaurantRoom(restaurantId)).emit("reservation:updated", { id, status });
  }

  emitPrintJob(restaurantId: string, printJob: unknown): void {
    this.server.to(this.restaurantRoom(restaurantId)).emit("print:job", { printJob });
  }

  emitPrintJobFailed(restaurantId: string, info: { message: string }): void {
    this.server.to(this.restaurantRoom(restaurantId)).emit("print:job_failed", info);
  }

  emitKitchenNewItems(restaurantId: string, items: unknown): void {
    this.server.to(this.restaurantRoom(restaurantId)).emit("kitchen:new_items", { items });
  }

  /** Hay cambios nuevos en el registro (`SyncChange`) de este restaurante: la PC con la copia baja el delta. */
  emitSyncChanges(restaurantId: string): void {
    this.server.to(this.mirrorRoom(restaurantId)).emit("sync:changes", { restaurantId });
  }

  emitSyncInvalidate(restaurantId: string, collections: string[]): void {
    this.server.to(this.restaurantRoom(restaurantId)).emit("sync:invalidate", { collections });
  }

  private mirrorRoom(restaurantId: string): string {
    return `mirror:${restaurantId}`;
  }

  private restaurantRoom(restaurantId: string): string {
    return `restaurant:${restaurantId}`;
  }

  private extractToken(client: Socket): string {
    const authToken = client.handshake.auth["token"] as string | undefined;
    const headerToken = client.handshake.headers.authorization?.replace("Bearer ", "");
    const token = authToken ?? headerToken;
    if (!token) {
      throw new Error("Missing auth token");
    }
    return token;
  }
}
