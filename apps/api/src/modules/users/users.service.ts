import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { ASSIGNABLE_USER_ROLES, AuditAction, UserRole } from "@mangiar/shared";
import * as bcrypt from "bcryptjs";
import type { UserRole as PrismaUserRole } from "../../../generated/prisma/client";
import { AuditLogService } from "../../common/audit/audit-log.service";
import { PrismaService } from "../../prisma/prisma.service";
import type { CreateUserDto } from "./dto/create-user.dto";
import type { UpdateUserDto } from "./dto/update-user.dto";

const USER_SELECT = {
  id: true,
  name: true,
  username: true,
  email: true,
  image: true,
  role: true,
  isActive: true,
  restaurantId: true,
  createdAt: true,
  updatedAt: true,
} as const;

type SafeUser = {
  id: string;
  name: string | null;
  username: string;
  email: string;
  image: string | null;
  role: string;
  isActive: boolean;
  restaurantId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const STAFF_ROSTER_SELECT = {
  id: true,
  name: true,
  username: true,
  role: true,
} as const;

type StaffRosterItem = {
  id: string;
  name: string | null;
  username: string;
  role: string;
};

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  findAll(restaurantId: string): Promise<SafeUser[]> {
    return this.prisma.user.findMany({ where: { restaurantId }, select: USER_SELECT });
  }

  findRoster(restaurantId: string): Promise<StaffRosterItem[]> {
    return this.prisma.user.findMany({
      where: { restaurantId, isActive: true },
      select: STAFF_ROSTER_SELECT,
    });
  }

  async findOne(restaurantId: string, id: string): Promise<SafeUser> {
    const user = await this.prisma.user.findFirst({ where: { id, restaurantId }, select: USER_SELECT });
    if (!user) {
      throw new NotFoundException("User not found");
    }
    return user;
  }

  async create(restaurantId: string, actorId: string, dto: CreateUserDto): Promise<SafeUser> {
    this.assertAssignableRole(dto.role);

    const [restaurant, existingEmail] = await Promise.all([
      this.prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { slug: true } }),
      this.prisma.user.findUnique({ where: { email: dto.email } }),
    ]);
    if (!restaurant) throw new NotFoundException("Restaurant not found");
    if (existingEmail) throw new ConflictException("Email already in use");

    const username = `${dto.username}@${restaurant.slug}.com`;
    const existingUsername = await this.prisma.user.findUnique({ where: { username } });
    if (existingUsername) throw new ConflictException("Ese nombre de usuario ya está en uso en este restaurant.");

    const password = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        name: dto.name,
        username,
        email: dto.email,
        password,
        role: dto.role as unknown as PrismaUserRole,
        restaurantId,
      },
      select: USER_SELECT,
    });

    await this.auditLog.record({
      restaurantId,
      actorId,
      action: AuditAction.USER_CREATED,
      entityType: "User",
      entityId: user.id,
      metadata: { username: user.username, role: user.role },
    });

    return user;
  }

  async update(restaurantId: string, actorId: string, id: string, dto: UpdateUserDto): Promise<SafeUser> {
    const existing = await this.findOne(restaurantId, id);

    const roleChanged = dto.role !== undefined && dto.role !== existing.role;
    if (roleChanged) {
      this.assertAssignableRole(dto.role as UserRole);
      if (existing.role === UserRole.ADMIN) {
        await this.assertRestaurantKeepsAnActiveAdmin(restaurantId, id);
      }
    }

    const password = dto.password ? await bcrypt.hash(dto.password, 10) : undefined;
    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        name: dto.name,
        email: dto.email,
        password,
        role: dto.role as unknown as PrismaUserRole | undefined,
      },
      select: USER_SELECT,
    });

    await this.auditLog.record({
      restaurantId,
      actorId,
      action: roleChanged ? AuditAction.USER_ROLE_CHANGED : AuditAction.USER_UPDATED,
      entityType: "User",
      entityId: id,
      metadata: roleChanged ? { previousRole: existing.role, newRole: updated.role } : {},
    });

    return updated;
  }

  async deactivate(restaurantId: string, actorId: string, id: string): Promise<SafeUser> {
    const existing = await this.findOne(restaurantId, id);
    if (id === actorId) {
      throw new ForbiddenException("No podés desactivar tu propia cuenta.");
    }
    if (!existing.isActive) {
      return existing;
    }
    if (existing.role === UserRole.ADMIN) {
      await this.assertRestaurantKeepsAnActiveAdmin(restaurantId, id);
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: { isActive: false },
      select: USER_SELECT,
    });

    await this.auditLog.record({
      restaurantId,
      actorId,
      action: AuditAction.USER_DEACTIVATED,
      entityType: "User",
      entityId: id,
      metadata: {},
    });

    return updated;
  }

  async reactivate(restaurantId: string, actorId: string, id: string): Promise<SafeUser> {
    const existing = await this.findOne(restaurantId, id);
    if (id === actorId) {
      throw new ForbiddenException("No podés reactivar tu propia cuenta.");
    }
    if (existing.isActive) {
      return existing;
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: { isActive: true },
      select: USER_SELECT,
    });

    await this.auditLog.record({
      restaurantId,
      actorId,
      action: AuditAction.USER_REACTIVATED,
      entityType: "User",
      entityId: id,
      metadata: {},
    });

    return updated;
  }

  async remove(restaurantId: string, actorId: string, id: string): Promise<void> {
    const existing = await this.findOne(restaurantId, id);
    if (id === actorId) {
      throw new ForbiddenException("No podés eliminar tu propia cuenta.");
    }
    if (existing.role === UserRole.ADMIN) {
      await this.assertRestaurantKeepsAnActiveAdmin(restaurantId, id);
    }
    if (await this.hasHistory(id)) {
      throw new ConflictException(
        "No se puede eliminar este usuario porque tiene pedidos, movimientos de caja u otro historial asociado. Desactivalo en su lugar.",
      );
    }

    await this.prisma.user.delete({ where: { id } });

    await this.auditLog.record({
      restaurantId,
      actorId,
      action: AuditAction.USER_DELETED,
      entityType: "User",
      entityId: id,
      metadata: { username: existing.username, role: existing.role },
    });
  }

  private assertAssignableRole(role: UserRole): void {
    if (!ASSIGNABLE_USER_ROLES.includes(role as (typeof ASSIGNABLE_USER_ROLES)[number])) {
      throw new ForbiddenException("Solo se pueden asignar los roles Manager o Camarero.");
    }
  }

  /**
   * Las FK de User hacia estas tablas son todas `onDelete: SetNull` (no Restrict) — Postgres
   * nunca va a rechazar el delete por FK, solo va a desatribuir al usuario en silencio. Por eso
   * el chequeo de "tiene historial" tiene que hacerse acá, en código, en vez de confiar en que la
   * base lo bloquee.
   */
  private async hasHistory(userId: string): Promise<boolean> {
    const [orders, sessions, movements, stock, ledgerEntries, expenses, auditLogs] = await Promise.all([
      this.prisma.order.count({ where: { assignedToId: userId } }),
      this.prisma.cashRegisterSession.count({
        where: { OR: [{ openedById: userId }, { closedById: userId }, { reopenedById: userId }] },
      }),
      this.prisma.cashMovement.count({ where: { createdById: userId } }),
      this.prisma.stockMovement.count({ where: { createdById: userId } }),
      this.prisma.supplierLedgerEntry.count({ where: { createdById: userId } }),
      this.prisma.expense.count({ where: { paidById: userId } }),
      this.prisma.auditLog.count({ where: { actorId: userId } }),
    ]);
    return orders + sessions + movements + stock + ledgerEntries + expenses + auditLogs > 0;
  }

  private async assertRestaurantKeepsAnActiveAdmin(restaurantId: string, excludingUserId: string): Promise<void> {
    const remainingAdmins = await this.prisma.user.count({
      where: {
        restaurantId,
        role: "ADMIN",
        isActive: true,
        id: { not: excludingUserId },
      },
    });
    if (remainingAdmins === 0) {
      throw new ForbiddenException("El restaurant debe tener al menos un Admin activo.");
    }
  }
}
