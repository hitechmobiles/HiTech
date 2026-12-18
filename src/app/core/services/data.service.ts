import { Injectable, signal, computed, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { ProductItem } from '../models/product.model';
import { ServiceBookingItem } from '../models/service.model';
import { ShopOwner, ShopRegistrationForm } from '../models/shop-owner.model';
import { parseDiscountPercent } from '../utils/wholesale.util';
import { resolveCloudinaryProductGallery } from '../utils/cloudinary.util';
import { LoggerService } from './logger.service';
import { SupabaseService } from './supabase.service';

const STORAGE_KEYS = {
  PRODUCTS: 'hitech_custom_products',
  ACCESSORIES: 'hitech_custom_accessories',
  SERVICES: 'hitech_custom_services',
  SHOP_OWNERS: 'hitech_custom_shopowners'
};

@Injectable({
  providedIn: 'root'
})
export class DataService {
  private http = inject(HttpClient);
  private logger = inject(LoggerService);
  private supabaseService = inject(SupabaseService);

  // Reactive state signals
  private _products = signal<ProductItem[]>([]);
  private _accessories = signal<ProductItem[]>([]);
  private _services = signal<ServiceBookingItem[]>([]);
  private _shopOwners = signal<ShopOwner[]>([]);
  private _isLoaded = signal<boolean>(false);
  private _isLoading = signal<boolean>(true);

  // Readonly public signals
  readonly products = this._products.asReadonly();
  readonly accessories = this._accessories.asReadonly();
  readonly services = this._services.asReadonly();
  readonly shopOwners = this._shopOwners.asReadonly();
  readonly isLoaded = this._isLoaded.asReadonly();
  readonly isLoading = this._isLoading.asReadonly();

  // Computed signals
  readonly allProducts = computed(() => [...this._products(), ...this._accessories()]);
  readonly publicProducts = computed(() => this._products().filter(p => p.inStock));
  readonly publicAccessories = computed(() => this._accessories().filter(p => p.inStock));
  readonly publicAllProducts = computed(() => [...this.publicProducts(), ...this.publicAccessories()]);
  readonly featuredProducts = computed(() => this.publicAllProducts().filter(p => p.isFeatured));
  readonly activeShopOwners = computed(() => this._shopOwners().filter(o => o.status === 'active'));
  readonly pendingShopOwners = computed(() => this._shopOwners().filter(o => o.status === 'pending'));

  constructor() {
    this.initData();
  }

  /**
   * Initializes data by loading bundled JSON and merging any localStorage modifications
   */
  async initData(): Promise<void> {
    try {
      // 1. Attempt to load live products from Supabase PostgreSQL first
      let loadedFromSupabase = false;
      try {
        const supaProducts = await this.supabaseService.getProducts();
        if (supaProducts && supaProducts.length > 0) {
          const phones = supaProducts.filter(p => p.category === 'phone');
          const accessories = supaProducts.filter(p => p.category === 'accessory');
          this._products.set(phones);
          this._accessories.set(accessories);
          try {
            this.persistProducts(phones);
            this.persistAccessories(accessories);
          } catch {}
          loadedFromSupabase = true;
          this.logger.info('DataService', `Loaded ${supaProducts.length} live products directly from Supabase`);
        }
      } catch {
        this.logger.warn('DataService', 'Supabase tables not initialized or unreachable; falling back to local cache');
      }

      // If Supabase was empty or offline, fallback to cached local data
      if (!loadedFromSupabase) {
        const localProducts = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
        if (localProducts) {
          try {
            const parsed = JSON.parse(localProducts) as ProductItem[];
            this._products.set(parsed.map(item => {
              const images = resolveCloudinaryProductGallery(item.images, item.image);
              return { ...item, image: images[0], images };
            }));
          } catch {}
        }

        const localAccessories = localStorage.getItem(STORAGE_KEYS.ACCESSORIES);
        if (localAccessories) {
          try {
            const parsed = JSON.parse(localAccessories) as ProductItem[];
            this._accessories.set(parsed.map(item => {
              const images = resolveCloudinaryProductGallery(item.images, item.image);
              return { ...item, image: images[0], images };
            }));
          } catch {}
        }
      }

      // 3. Load Services (Supabase first -> localStorage -> public/data/services.json)
      let servicesLoadedFromSupabase = false;
      try {
        const supaServices = await this.supabaseService?.getServices?.();
        if (Array.isArray(supaServices) && supaServices.length > 0) {
          this._services.set(supaServices);
          try {
            localStorage.setItem(STORAGE_KEYS.SERVICES, JSON.stringify(supaServices));
          } catch {}
          servicesLoadedFromSupabase = true;
        }
      } catch {
        // Fallback when services table is not yet initialized
      }

      if (!servicesLoadedFromSupabase) {
        const localServices = localStorage.getItem(STORAGE_KEYS.SERVICES);
        if (localServices) {
          this._services.set(JSON.parse(localServices));
        } else {
          this.http.get<ServiceBookingItem[]>('data/services.json').subscribe({
            next: (data) => this._services.set(data),
            error: (err) => this.logger.error('DataService', 'Failed to load services.json', err)
          });
        }
      }

      // 4. Load Shop Owners (Supabase first -> localStorage -> public/data/shop-owners.json)
      let ownersLoadedFromSupabase = false;
      try {
        const supaOwners = await this.supabaseService?.getShopOwners?.();
        if (Array.isArray(supaOwners) && supaOwners.length > 0) {
          this._shopOwners.set(supaOwners);
          try {
            this.persistOwners(supaOwners);
          } catch {}
          ownersLoadedFromSupabase = true;
        }
      } catch {
        // Fallback when shop_owners table is not yet initialized
      }

      if (!ownersLoadedFromSupabase) {
        const localOwners = localStorage.getItem(STORAGE_KEYS.SHOP_OWNERS);
        if (localOwners) {
          try {
            this._shopOwners.set(JSON.parse(localOwners));
          } catch {}
        } else {
          this.http.get<ShopOwner[]>('data/shop-owners.json').subscribe({
            next: (data) => this._shopOwners.set(data),
            error: (err) => this.logger.error('DataService', 'Failed to load shop-owners.json', err)
          });
        }
      }

      this._isLoaded.set(true);
      this._isLoading.set(false);
      this.logger.info('DataService', 'Catalogs initialized successfully');
    } catch (e) {
      this.logger.error('DataService', 'Error during initData', e);
      this._isLoaded.set(true);
      this._isLoading.set(false);
    }
  }

  // --- Products & Accessories Modifiers ---

  private persistProducts(list: ProductItem[]): void {
    localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(list));
  }

  private persistAccessories(list: ProductItem[]): void {
    localStorage.setItem(STORAGE_KEYS.ACCESSORIES, JSON.stringify(list));
  }

  private persistOwners(list: ShopOwner[]): void {
    localStorage.setItem(STORAGE_KEYS.SHOP_OWNERS, JSON.stringify(list));
  }

  getDiscountPercent(tier?: string): number {
    return parseDiscountPercent(tier, 10);
  }

  addProduct(product: Omit<ProductItem, 'id'> & { id?: string }): ProductItem {
    const newProduct: ProductItem = {
      ...product,
      id: product.id || 'prod-' + Date.now(),
      rating: product.rating ?? 4.5,
      reviewsCount: product.reviewsCount ?? 0,
      inStock: product.inStock ?? true
    };

    if (newProduct.category === 'accessory') {
      this._accessories.update(list => {
        const updated = [newProduct, ...list];
        this.persistAccessories(updated);
        return updated;
      });
    } else {
      this._products.update(list => {
        const updated = [newProduct, ...list];
        this.persistProducts(updated);
        return updated;
      });
    }
    return newProduct;
  }

  updateProduct(product: ProductItem): void {
    const inPhones = this._products().some(p => p.id === product.id);
    const inAccessories = this._accessories().some(p => p.id === product.id);
    const shouldBeAccessory = product.category === 'accessory';

    if (inPhones && shouldBeAccessory) {
      this._products.update(list => {
        const updated = list.filter(p => p.id !== product.id);
        this.persistProducts(updated);
        return updated;
      });
      this._accessories.update(list => {
        const updated = [product, ...list];
        this.persistAccessories(updated);
        return updated;
      });
      return;
    }

    if (inAccessories && !shouldBeAccessory) {
      this._accessories.update(list => {
        const updated = list.filter(p => p.id !== product.id);
        this.persistAccessories(updated);
        return updated;
      });
      this._products.update(list => {
        const updated = [product, ...list];
        this.persistProducts(updated);
        return updated;
      });
      return;
    }

    if (inPhones || (!inAccessories && !shouldBeAccessory)) {
      this._products.update(list => {
        const updated = list.map(item => item.id === product.id ? product : item);
        this.persistProducts(updated);
        return updated;
      });
    } else {
      this._accessories.update(list => {
        const updated = list.map(item => item.id === product.id ? product : item);
        this.persistAccessories(updated);
        return updated;
      });
    }
  }

  deleteProduct(id: string): void {
    this._products.update(list => {
      const updated = list.filter(p => p.id !== id);
      this.persistProducts(updated);
      return updated;
    });
    this._accessories.update(list => {
      const updated = list.filter(p => p.id !== id);
      this.persistAccessories(updated);
      return updated;
    });
    this.supabaseService.deleteProduct(id).catch(err => {
      this.logger.warn('DataService', 'Supabase delete async notice: ' + (err?.message || err));
    });
  }

  toggleProductAvailability(id: string): void {
    let newInStock = false;
    const isPhone = this._products().some(p => p.id === id);
    if (isPhone) {
      this._products.update(list => {
        const updated = list.map(item => {
          if (item.id === id) {
            newInStock = !item.inStock;
            return { ...item, inStock: newInStock };
          }
          return item;
        });
        this.persistProducts(updated);
        return updated;
      });
    } else {
      this._accessories.update(list => {
        const updated = list.map(item => {
          if (item.id === id) {
            newInStock = !item.inStock;
            return { ...item, inStock: newInStock };
          }
          return item;
        });
        this.persistAccessories(updated);
        return updated;
      });
    }
    this.supabaseService.toggleStock(id, newInStock).catch(err => {
      this.logger.warn('DataService', 'Supabase stock toggle async notice: ' + (err?.message || err));
    });
  }

  updateProductPrice(id: string, newPrice: number, newOwnerPrice?: number): void {
    const isPhone = this._products().some(p => p.id === id);
    const calculatedOriginal = Math.round(newPrice * 1.10);
    const resolvedOwnerPrice = (newOwnerPrice !== undefined && newOwnerPrice > 0)
      ? newOwnerPrice
      : Math.round(newPrice * 0.85);

    const updater = (item: ProductItem): ProductItem => {
      if (item.id !== id) return item;
      return {
        ...item,
        price: newPrice,
        ownerPrice: resolvedOwnerPrice,
        originalPrice: calculatedOriginal
      };
    };

    if (isPhone) {
      this._products.update(list => {
        const updated = list.map(updater);
        this.persistProducts(updated);
        return updated;
      });
    } else {
      this._accessories.update(list => {
        const updated = list.map(updater);
        this.persistAccessories(updated);
        return updated;
      });
    }
    this.supabaseService.updateProductPrice(id, newPrice, resolvedOwnerPrice).catch(err => {
      this.logger.warn('DataService', 'Supabase price update async notice: ' + (err?.message || err));
    });
  }

  // --- Services Modifiers ---

  toggleServiceAvailability(id: string): void {
    let updatedSrv: ServiceBookingItem | undefined;
    this._services.update(list => {
      const updated = list.map(srv => {
        if (srv.id === id) {
          updatedSrv = { ...srv, available: !srv.available };
          return updatedSrv;
        }
        return srv;
      });
      localStorage.setItem(STORAGE_KEYS.SERVICES, JSON.stringify(updated));
      return updated;
    });
    if (updatedSrv) {
      this.supabaseService?.upsertService?.(updatedSrv)?.catch(() => {});
    }
  }

  updateServicePrice(id: string, newPrice: number): void {
    let updatedSrv: ServiceBookingItem | undefined;
    this._services.update(list => {
      const updated = list.map(srv => {
        if (srv.id === id) {
          updatedSrv = { ...srv, startingPrice: newPrice };
          return updatedSrv;
        }
        return srv;
      });
      localStorage.setItem(STORAGE_KEYS.SERVICES, JSON.stringify(updated));
      return updated;
    });
    if (updatedSrv) {
      this.supabaseService?.upsertService?.(updatedSrv)?.catch(() => {});
    }
  }

  // --- Shop Owners Modifiers ---

  toggleShopOwnerStatus(id: string): void {
    let updatedOwner: ShopOwner | undefined;
    this._shopOwners.update(list => {
      const updated = list.map(owner => {
        if (owner.id === id) {
          if (owner.status === 'pending') {
            return owner;
          }
          const newStatus: 'active' | 'suspended' = owner.status === 'active' ? 'suspended' : 'active';
          updatedOwner = { ...owner, status: newStatus };
          return updatedOwner;
        }
        return owner;
      });
      this.persistOwners(updated);
      return updated;
    });
    if (updatedOwner) {
      this.supabaseService?.upsertShopOwner?.(updatedOwner)?.catch(() => {});
    }
  }

  updateShopOwnerCredentials(id: string, email: string, passwordPlain?: string, tier?: string): void {
    let updatedOwner: ShopOwner | undefined;
    this._shopOwners.update(list => {
      const updated = list.map(owner => {
        if (owner.id === id) {
          updatedOwner = {
            ...owner,
            email: email || owner.email,
            defaultPasswordPlain: passwordPlain || owner.defaultPasswordPlain,
            bulkDiscountTier: tier || owner.bulkDiscountTier
          };
          return updatedOwner;
        }
        return owner;
      });
      this.persistOwners(updated);
      return updated;
    });
    if (updatedOwner) {
      this.supabaseService?.upsertShopOwner?.(updatedOwner)?.catch(() => {});
    }
  }

  approveShopOwner(id: string, email: string, passwordPlain: string, tier: string): ShopOwner | null {
    let approved: ShopOwner | null = null;
    this._shopOwners.update(list => {
      const updated = list.map(owner => {
        if (owner.id !== id) return owner;
        approved = {
          ...owner,
          email: email || owner.email,
          defaultPasswordPlain: passwordPlain || owner.defaultPasswordPlain || 'Owner@HiTech123',
          bulkDiscountTier: tier || owner.bulkDiscountTier || 'Silver (10% OFF)',
          status: 'active'
        };
        return approved;
      });
      this.persistOwners(updated);
      return updated;
    });
    if (approved) {
      this.supabaseService?.upsertShopOwner?.(approved)?.catch(() => {});
    }
    return approved;
  }

  registerNewShopOwner(form: ShopRegistrationForm): ShopOwner {
    const newOwner: ShopOwner = {
      id: 'owner-' + Date.now(),
      email: form.email,
      defaultPasswordPlain: '',
      role: 'shopowner',
      shopName: form.shopName,
      ownerName: form.ownerName,
      phone: form.phone,
      location: form.location,
      shopPhoto: form.shopPhoto || 'https://res.cloudinary.com/vvhl0lp8/image/upload/f_auto,q_auto/v1797590134/shops/shop-1.jpg',
      gstNumber: form.gstNumber || '',
      status: 'pending',
      registeredDate: new Date().toISOString().split('T')[0],
      bulkDiscountTier: 'Silver (10% OFF)'
    };

    this._shopOwners.update(list => {
      const updated = [newOwner, ...list];
      this.persistOwners(updated);
      return updated;
    });

    this.supabaseService?.upsertShopOwner?.(newOwner)?.catch(() => {});

    return newOwner;
  }

  async refreshShopOwners(): Promise<ShopOwner[]> {
    try {
      let remote: ShopOwner[] | null = null;
      try {
        const supaOwners = await this.supabaseService?.getShopOwners?.();
        if (Array.isArray(supaOwners) && supaOwners.length > 0) {
          remote = supaOwners;
        }
      } catch {
        // Fall back to static JSON if Supabase table isn't ready
      }

      if (!remote) {
        remote = await firstValueFrom(
          this.http.get<ShopOwner[]>('data/shop-owners.json')
        );
      }

      if (Array.isArray(remote)) {
        const current = this._shopOwners();
        const merged = [...current];
        for (const r of remote) {
          const idx = merged.findIndex(o => o.id === r.id || o.email.toLowerCase() === r.email.toLowerCase());
          if (idx === -1) {
            merged.unshift(r);
          } else {
            merged[idx] = { ...merged[idx], ...r };
          }
        }
        this._shopOwners.set(merged);
        this.persistOwners(merged);
        this.logger.info('DataService', `Shop owners refreshed: ${merged.length} partners loaded`);
        return merged;
      }
    } catch (err) {
      this.logger.warn('DataService', 'Failed to refresh remote shop owners', err);
    }
    return this._shopOwners();
  }

  // --- Helpers for Static Data Reset and Export ---

  resetAllData(): void {
    localStorage.removeItem(STORAGE_KEYS.PRODUCTS);
    localStorage.removeItem(STORAGE_KEYS.ACCESSORIES);
    localStorage.removeItem(STORAGE_KEYS.SERVICES);
    localStorage.removeItem(STORAGE_KEYS.SHOP_OWNERS);
    this.initData();
  }

  exportDataJson(type: 'products' | 'accessories' | 'services' | 'shop-owners'): void {
    let data: any = [];
    if (type === 'products') data = this._products();
    if (type === 'accessories') data = this._accessories();
    if (type === 'services') data = this._services();
    if (type === 'shop-owners') data = this._shopOwners();
    this.downloadJsonFile(`${type}.json`, data);
  }

  getCatalogSnapshot(): { products: ProductItem[]; accessories: ProductItem[]; services: ServiceBookingItem[]; shopOwners: ShopOwner[] } {
    return {
      products: this._products(),
      accessories: this._accessories(),
      services: this._services(),
      shopOwners: this._shopOwners()
    };
  }

  downloadJsonFile(filename: string, data: unknown): void {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.URL.revokeObjectURL(url);
  }
}
