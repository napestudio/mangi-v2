import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  AuditAction,
  MenuItemType,
  type MenuDetail,
  type MenuDetailItem,
  type MenuListItem,
  type PriceType,
  type ProductTag,
  type PublicMenu,
  type PublicMenuEntry,
  type PublicMenuList,
  type PublicRestaurant,
} from "@mangiar/shared";
import type {
  MenuItemType as PrismaMenuItemType,
  PriceType as PrismaPriceType,
  Prisma,
} from "../../../generated/prisma/client";
import { AuditLogService } from "../../common/audit/audit-log.service";
import { slugify } from "../../common/slugify";
import { PrismaService } from "../../prisma/prisma.service";
import type { CreateMenuDto } from "./dto/create-menu.dto";
import type { SaveMenuDto } from "./dto/save-menu.dto";

// `itemCount` cuenta solo productos: los bloques de texto no son "productos de la carta".
const MENU_LIST_INCLUDE = {
  sections: { select: { _count: { select: { items: { where: { type: "PRODUCT" } } } } } },
} as const satisfies Prisma.MenuInclude;

const MENU_DETAIL_INCLUDE = {
  sections: {
    orderBy: { sortOrder: "asc" },
    include: {
      items: {
        orderBy: { sortOrder: "asc" },
        include: {
          product: {
            select: {
              id: true,
              name: true,
              image: true,
              isActive: true,
              category: { select: { id: true, name: true } },
              prices: { select: { type: true, price: true } },
            },
          },
        },
      },
    },
  },
} as const satisfies Prisma.MenuInclude;

type MenuWithCounts = Prisma.MenuGetPayload<{ include: typeof MENU_LIST_INCLUDE }>;
type MenuWithTree = Prisma.MenuGetPayload<{ include: typeof MENU_DETAIL_INCLUDE }>;

const PUBLIC_RESTAURANT_SELECT = {
  name: true,
  slug: true,
  logo: true,
  description: true,
  address: true,
  city: true,
  phone: true,
  instagram: true,
  primaryColor: true,
} as const satisfies Prisma.RestaurantSelect;

@Injectable()
export class MenusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly configService: ConfigService,
  ) {}

  // ─── Autenticado (apps/app) ──────────────────────────────────────────────

  async findAll(restaurantId: string): Promise<MenuListItem[]> {
    const restaurantSlug = await this.restaurantSlug(restaurantId);
    const menus = await this.prisma.menu.findMany({
      where: { restaurantId },
      include: MENU_LIST_INCLUDE,
      orderBy: { createdAt: "asc" },
    });
    return menus.map((menu) => this.toListItem(menu, restaurantSlug));
  }

  async findOne(restaurantId: string, id: string): Promise<MenuDetail> {
    const restaurantSlug = await this.restaurantSlug(restaurantId);
    const menu = await this.prisma.menu.findFirst({ where: { id, restaurantId }, include: MENU_DETAIL_INCLUDE });
    if (!menu) throw new NotFoundException("Carta no encontrada");
    return this.toDetail(menu, restaurantSlug);
  }

  async create(restaurantId: string, actorId: string, dto: CreateMenuDto): Promise<MenuDetail> {
    const slug = await this.uniqueSlug(restaurantId, dto.name);
    const menu = await this.prisma.menu.create({
      data: {
        restaurantId,
        name: dto.name.trim(),
        slug,
        priceType: dto.priceType as unknown as PrismaPriceType,
        isActive: dto.isActive ?? true,
      },
    });
    await this.auditLog.record({
      restaurantId,
      actorId,
      action: AuditAction.MENU_CREATED,
      entityType: "Menu",
      entityId: menu.id,
      metadata: { name: menu.name, priceType: menu.priceType },
    });
    return this.findOne(restaurantId, menu.id);
  }

  /** Reemplaza metadatos + grupos + productos en una sola transacción (borrar/recrear, mismo
   * criterio que `ProductPrice`). El slug NO se toca: es parte de la URL impresa en los QR. */
  async save(restaurantId: string, actorId: string, id: string, dto: SaveMenuDto): Promise<MenuDetail> {
    const before = await this.prisma.menu.findFirst({ where: { id, restaurantId }, include: MENU_LIST_INCLUDE });
    if (!before) throw new NotFoundException("Carta no encontrada");

    await this.validateProducts(restaurantId, dto);

    await this.prisma.$transaction(async (tx) => {
      await tx.menu.update({
        where: { id },
        data: {
          name: dto.name.trim(),
          priceType: dto.priceType as unknown as PrismaPriceType,
          isActive: dto.isActive,
        },
      });
      await tx.menuSection.deleteMany({ where: { menuId: id } });
      for (const [sectionIndex, section] of dto.sections.entries()) {
        await tx.menuSection.create({
          data: {
            menuId: id,
            name: section.name.trim(),
            sortOrder: sectionIndex,
            items: {
              create: section.items.map((item, itemIndex) =>
                item.type === MenuItemType.TEXT
                  ? { type: "TEXT" as PrismaMenuItemType, text: item.text?.trim(), sortOrder: itemIndex }
                  : { type: "PRODUCT" as PrismaMenuItemType, productId: item.productId, sortOrder: itemIndex },
              ),
            },
          },
        });
      }
    });

    await this.auditLog.record({
      restaurantId,
      actorId,
      action: AuditAction.MENU_UPDATED,
      entityType: "Menu",
      entityId: id,
      metadata: {
        before: {
          name: before.name,
          priceType: before.priceType,
          isActive: before.isActive,
          sectionCount: before.sections.length,
          itemCount: countItems(before),
        },
        after: {
          name: dto.name.trim(),
          priceType: dto.priceType,
          isActive: dto.isActive,
          sectionCount: dto.sections.length,
          itemCount: dto.sections.reduce(
            (total, section) => total + section.items.filter((item) => item.type === MenuItemType.PRODUCT).length,
            0,
          ),
        },
      },
    });

    return this.findOne(restaurantId, id);
  }

  async remove(restaurantId: string, actorId: string, id: string): Promise<void> {
    const menu = await this.prisma.menu.findFirst({ where: { id, restaurantId }, include: MENU_LIST_INCLUDE });
    if (!menu) throw new NotFoundException("Carta no encontrada");
    await this.prisma.menu.delete({ where: { id } });
    await this.auditLog.record({
      restaurantId,
      actorId,
      action: AuditAction.MENU_DELETED,
      entityType: "Menu",
      entityId: id,
      metadata: { name: menu.name, slug: menu.slug, sectionCount: menu.sections.length, itemCount: countItems(menu) },
    });
  }

  // ─── Público (apps/web, sin login) ───────────────────────────────────────

  async findPublicList(restaurantSlug: string): Promise<PublicMenuList> {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { slug: restaurantSlug },
      select: { ...PUBLIC_RESTAURANT_SELECT, id: true },
    });
    if (!restaurant) throw new NotFoundException("Restaurante no encontrado");
    const menus = await this.prisma.menu.findMany({
      where: { restaurantId: restaurant.id, isActive: true },
      select: { name: true, slug: true },
      orderBy: { createdAt: "asc" },
    });
    return { restaurant: toPublicRestaurant(restaurant), menus };
  }

  /** Solo cartas activas. Deja afuera productos inactivos, sin precio para el tipo de la carta, y
   * grupos que quedan vacíos — el comensal nunca ve un producto que no se puede pedir. */
  async findPublic(restaurantSlug: string, menuSlug: string): Promise<PublicMenu> {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { slug: restaurantSlug },
      select: { ...PUBLIC_RESTAURANT_SELECT, id: true },
    });
    if (!restaurant) throw new NotFoundException("Restaurante no encontrado");

    const menu = await this.prisma.menu.findFirst({
      where: { restaurantId: restaurant.id, slug: menuSlug, isActive: true },
      include: {
        sections: {
          orderBy: { sortOrder: "asc" },
          include: {
            items: {
              orderBy: { sortOrder: "asc" },
              // Textos siempre; productos solo si están activos.
              where: { isAvailable: true, OR: [{ type: "TEXT" }, { product: { isActive: true } }] },
              include: {
                product: {
                  select: {
                    id: true,
                    name: true,
                    description: true,
                    image: true,
                    tags: true,
                    prices: { select: { type: true, price: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!menu) throw new NotFoundException("Carta no disponible");

    const sections = menu.sections
      .map((section) => ({
        id: section.id,
        name: section.name,
        items: section.items.flatMap((item): PublicMenuEntry[] => {
          if (item.type === "TEXT") {
            return item.text ? [{ type: MenuItemType.TEXT, id: item.id, text: item.text }] : [];
          }
          if (!item.product) return [];
          const price = item.product.prices.find((entry) => entry.type === menu.priceType);
          if (!price) return [];
          return [
            {
              type: MenuItemType.PRODUCT,
              id: item.product.id,
              name: item.nameOverride ?? item.product.name,
              description: item.descOverride ?? item.product.description,
              image: item.product.image,
              tags: item.product.tags as unknown as ProductTag[],
              price: (item.priceOverride ?? price.price).toString(),
            },
          ];
        }),
      }))
      // Un grupo sin ningún producto visible no se muestra (aunque tenga textos: sin productos, la
      // aclaración no tiene a qué referirse).
      .filter((section) => section.items.some((entry) => entry.type === MenuItemType.PRODUCT));

    return {
      restaurant: toPublicRestaurant(restaurant),
      menu: { name: menu.name, slug: menu.slug, priceType: menu.priceType as unknown as PriceType, sections },
    };
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

  private async validateProducts(restaurantId: string, dto: SaveMenuDto): Promise<void> {
    const allIds = new Set<string>();
    for (const section of dto.sections) {
      const sectionIds = new Set<string>();
      for (const item of section.items) {
        if (item.type !== MenuItemType.PRODUCT || !item.productId) continue;
        if (sectionIds.has(item.productId)) {
          throw new BadRequestException(`El grupo "${section.name}" tiene un producto repetido.`);
        }
        sectionIds.add(item.productId);
        allIds.add(item.productId);
      }
    }
    if (allIds.size === 0) return;
    const found = await this.prisma.product.count({ where: { restaurantId, id: { in: [...allIds] } } });
    if (found !== allIds.size) {
      throw new BadRequestException("Uno o más productos no existen en este restaurante.");
    }
  }

  private async uniqueSlug(restaurantId: string, name: string): Promise<string> {
    const base = slugify(name) || "carta";
    const taken = new Set(
      (
        await this.prisma.menu.findMany({
          where: { restaurantId, slug: { startsWith: base } },
          select: { slug: true },
        })
      ).map((menu) => menu.slug),
    );
    if (!taken.has(base)) return base;
    let suffix = 2;
    while (taken.has(`${base}-${suffix}`)) suffix += 1;
    return `${base}-${suffix}`;
  }

  private async restaurantSlug(restaurantId: string): Promise<string> {
    const restaurant = await this.prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { slug: true } });
    if (!restaurant) throw new NotFoundException("Restaurante no encontrado");
    return restaurant.slug;
  }

  private publicUrl(restaurantSlug: string, menuSlug: string): string {
    const base = this.configService.getOrThrow<string>("app.publicWebUrl");
    return `${base}/${encodeURIComponent(restaurantSlug)}/carta/${encodeURIComponent(menuSlug)}`;
  }

  private toListItem(menu: MenuWithCounts, restaurantSlug: string): MenuListItem {
    return {
      id: menu.id,
      name: menu.name,
      slug: menu.slug,
      isActive: menu.isActive,
      priceType: menu.priceType as unknown as PriceType,
      sectionCount: menu.sections.length,
      itemCount: countItems(menu),
      publicUrl: this.publicUrl(restaurantSlug, menu.slug),
      updatedAt: menu.updatedAt.toISOString(),
    };
  }

  private toDetail(menu: MenuWithTree, restaurantSlug: string): MenuDetail {
    return {
      id: menu.id,
      name: menu.name,
      slug: menu.slug,
      isActive: menu.isActive,
      priceType: menu.priceType as unknown as PriceType,
      sectionCount: menu.sections.length,
      itemCount: menu.sections.reduce(
        (total, section) => total + section.items.filter((item) => item.type === "PRODUCT").length,
        0,
      ),
      publicUrl: this.publicUrl(restaurantSlug, menu.slug),
      updatedAt: menu.updatedAt.toISOString(),
      sections: menu.sections.map((section) => ({
        id: section.id,
        name: section.name,
        items: section.items.flatMap((item): MenuDetailItem[] => {
          if (item.type === "TEXT") return [{ id: item.id, type: MenuItemType.TEXT, text: item.text ?? "" }];
          if (!item.product) return [];
          return [
            {
              id: item.id,
              type: MenuItemType.PRODUCT,
              product: {
                id: item.product.id,
                name: item.product.name,
                image: item.product.image,
                isActive: item.product.isActive,
                category: item.product.category,
                prices: item.product.prices.map((price) => ({
                  type: price.type as unknown as PriceType,
                  price: price.price.toString(),
                })),
              },
            },
          ];
        }),
      })),
    };
  }
}

function countItems(menu: MenuWithCounts): number {
  return menu.sections.reduce((total, section) => total + section._count.items, 0);
}

function toPublicRestaurant(restaurant: PublicRestaurant & { id: string }): PublicRestaurant {
  return {
    name: restaurant.name,
    slug: restaurant.slug,
    logo: restaurant.logo,
    description: restaurant.description,
    address: restaurant.address,
    city: restaurant.city,
    phone: restaurant.phone,
    instagram: restaurant.instagram,
    primaryColor: restaurant.primaryColor,
  };
}
