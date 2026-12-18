import { Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { DataService } from '../../core/services/data.service';
import { EmailService } from '../../core/services/email.service';
import { ToastService } from '../../core/services/toast.service';
import { ProductCardComponent } from '../../shared/components/product-card/product-card.component';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { ProductItem } from '../../core/models/product.model';

const INITIAL_PAGE_SIZE = 24;
const PAGE_INCREMENT = 24;

@Component({
  selector: 'app-products',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, ProductCardComponent, LoadingSpinnerComponent],
  templateUrl: './products.component.html',
  styleUrls: ['./products.component.scss']
})
export class ProductsComponent implements OnInit, OnDestroy {
  dataService = inject(DataService);
  emailService = inject(EmailService);
  toastService = inject(ToastService);
  private route = inject(ActivatedRoute);

  private _selectedCategory = signal<string>('all');
  private _selectedSubCategory = signal<string>('all');
  private _selectedBrand = signal<string>('all');
  private _searchQuery = signal<string>('');
  private _sortBy = signal<'featured' | 'price-asc' | 'price-desc' | 'rating'>('featured');
  private _inStockOnly = signal<boolean>(false);
  readonly visibleLimit = signal<number>(INITIAL_PAGE_SIZE);

  private sentinelObserver: IntersectionObserver | null = null;

  @ViewChild('loadMoreSentinel')
  set loadMoreSentinel(el: ElementRef<HTMLElement> | undefined) {
    this.setupSentinelObserver(el?.nativeElement);
  }

  get selectedCategory(): string { return this._selectedCategory(); }
  set selectedCategory(value: string) {
    if (this._selectedCategory() !== value) {
      this._selectedCategory.set(value);
      this.visibleLimit.set(INITIAL_PAGE_SIZE);
    }
  }

  get selectedSubCategory(): string { return this._selectedSubCategory(); }
  set selectedSubCategory(value: string) {
    if (this._selectedSubCategory() !== value) {
      this._selectedSubCategory.set(value);
      this.visibleLimit.set(INITIAL_PAGE_SIZE);
    }
  }

  get selectedBrand(): string { return this._selectedBrand(); }
  set selectedBrand(value: string) {
    if (this._selectedBrand() !== value) {
      this._selectedBrand.set(value);
      this.visibleLimit.set(INITIAL_PAGE_SIZE);
    }
  }

  get searchQuery(): string { return this._searchQuery(); }
  set searchQuery(value: string) {
    if (this._searchQuery() !== value) {
      this._searchQuery.set(value);
      this.visibleLimit.set(INITIAL_PAGE_SIZE);
    }
  }

  get sortBy(): 'featured' | 'price-asc' | 'price-desc' | 'rating' { return this._sortBy(); }
  set sortBy(value: 'featured' | 'price-asc' | 'price-desc' | 'rating') {
    if (this._sortBy() !== value) {
      this._sortBy.set(value);
      this.visibleLimit.set(INITIAL_PAGE_SIZE);
    }
  }

  get inStockOnly(): boolean { return this._inStockOnly(); }
  set inStockOnly(value: boolean) {
    if (this._inStockOnly() !== value) {
      this._inStockOnly.set(value);
      this.visibleLimit.set(INITIAL_PAGE_SIZE);
    }
  }

  readonly accessoryCounts = computed<Record<string, number>>(() => {
    const counts: Record<string, number> = { all: this.dataService.accessories().length };
    for (const acc of this.dataService.accessories()) {
      counts[acc.subCategory] = (counts[acc.subCategory] || 0) + 1;
    }
    return counts;
  });

  readonly filteredProductsSignal = computed<ProductItem[]>(() => {
    let list = this.dataService.publicAllProducts();
    const cat = this._selectedCategory();
    const subCat = this._selectedSubCategory();
    const brand = this._selectedBrand();
    const stockOnly = this._inStockOnly();
    const q = this._searchQuery().trim().toLowerCase();
    const sort = this._sortBy();

    if (cat === 'phone') {
      list = list.filter(p => p.category === 'phone');
    } else if (cat === 'accessory') {
      list = list.filter(p => p.category === 'accessory');
    }

    if (brand !== 'all') {
      const brandLower = brand.toLowerCase();
      list = list.filter(p => p.brand.toLowerCase() === brandLower);
    }

    if (subCat !== 'all') {
      list = list.filter(p => p.subCategory === subCat);
    }

    if (stockOnly) {
      list = list.filter(p => p.inStock);
    }

    if (q) {
      list = list.filter(p =>
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.subCategory.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    }

    return [...list].sort((a, b) => {
      if (sort === 'price-asc') return a.price - b.price;
      if (sort === 'price-desc') return b.price - a.price;
      if (sort === 'rating') return b.rating - a.rating;
      return (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0);
    });
  });

  readonly visibleProducts = computed<ProductItem[]>(() => {
    return this.filteredProductsSignal().slice(0, this.visibleLimit());
  });

  readonly hasMoreProducts = computed<boolean>(() => {
    return this.visibleLimit() < this.filteredProductsSignal().length;
  });

  readonly availableBrands = [
    'Apple', 'Ai+', 'HMD', 'Infinix', 'iQOO', 'itel', 'MIVI',
    'Motorola', 'Narzo', 'Nothing', 'OnePlus', 'OPPO', 'POCO',
    'Realme', 'Redmi', 'Samsung', 'Lava', 'Villaon', 'Vivo'
  ];

  readonly subCategories = [
    'Cases & Covers',
    'Chargers & Cables',
    'Audio & Earphones',
    'Screen Protectors',
    'Power Banks'
  ];

  // Request order form state when phone / product not found
  requestForm = {
    requestedProduct: '',
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    preferredSpecs: '',
    customerNotes: ''
  };
  requestSubmitting: boolean = false;
  requestSubmitted: boolean = false;
  requestFormTouched: boolean = false;

  ngOnInit(): void {
    this.route.queryParams.subscribe(params => {
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      }
      if (params['category']) {
        this.selectedCategory = params['category'];
      }
      const querySearch = params['search'] || params['q'];
      if (querySearch) {
        this.searchQuery = querySearch;
        this.requestForm.requestedProduct = querySearch;
      }
      if (params['brand']) {
        this.selectedBrand = params['brand'];
        this.selectedCategory = 'phone';
      }
    });
  }

  ngOnDestroy(): void {
    this.sentinelObserver?.disconnect();
    this.sentinelObserver = null;
  }

  private setupSentinelObserver(target?: HTMLElement): void {
    this.sentinelObserver?.disconnect();
    this.sentinelObserver = null;
    if (!target || typeof IntersectionObserver === 'undefined') return;

    this.sentinelObserver = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting) && this.hasMoreProducts()) {
          this.loadMoreProducts();
        }
      },
      { rootMargin: '420px 0px' }
    );
    this.sentinelObserver.observe(target);
  }

  loadMoreProducts(): void {
    this.visibleLimit.update(limit => limit + PAGE_INCREMENT);
  }

  get filteredProducts(): ProductItem[] {
    return this.filteredProductsSignal();
  }

  resetFilters(): void {
    this._selectedCategory.set('all');
    this._selectedSubCategory.set('all');
    this._selectedBrand.set('all');
    this._searchQuery.set('');
    this._inStockOnly.set(false);
    this._sortBy.set('featured');
    this.visibleLimit.set(INITIAL_PAGE_SIZE);
    this.requestSubmitted = false;
  }

  getAccessoryCount(subCat: string): number {
    return this.accessoryCounts()[subCat] || 0;
  }

  initRequestForm(): void {
    this.requestForm.requestedProduct = this.searchQuery.trim() || '';
    this.requestSubmitted = false;
  }

  async submitProductRequest(): Promise<void> {
    this.requestFormTouched = true;

    if (!this.requestForm.requestedProduct.trim()) {
      this.toastService.show('Please enter the device name or model you are looking for.', 'warning');
      return;
    }
    if (!this.requestForm.customerName.trim() || !this.requestForm.customerPhone.trim()) {
      this.toastService.show('Please enter your name and contact phone number.', 'warning');
      return;
    }

    const phoneClean = this.requestForm.customerPhone.trim().replace(/\D/g, '');
    if (phoneClean.length < 10) {
      this.toastService.show('Please enter a valid 10-digit phone number.', 'warning');
      return;
    }

    if (this.requestForm.customerEmail && this.requestForm.customerEmail.trim()) {
      const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
      if (!emailRegex.test(this.requestForm.customerEmail.trim())) {
        this.toastService.show('Please enter a valid email address.', 'warning');
        return;
      }
    }

    this.requestSubmitting = true;
    try {
      await this.emailService.sendProductRequestNotification({
        requestedProduct: this.requestForm.requestedProduct.trim(),
        customerName: this.requestForm.customerName.trim(),
        customerPhone: this.requestForm.customerPhone.trim(),
        customerEmail: this.requestForm.customerEmail.trim() || undefined,
        preferredSpecs: this.requestForm.preferredSpecs.trim() || undefined,
        customerNotes: this.requestForm.customerNotes.trim() || undefined
      });

      // Save to notification requests for admin dashboard visibility
      try {
        const key = 'hitech_notify_requests';
        const existing = JSON.parse(localStorage.getItem(key) || '[]');
        existing.unshift({
          productId: 'CUSTOM-REQ',
          productName: this.requestForm.requestedProduct.trim() + (this.requestForm.preferredSpecs.trim() ? ` (${this.requestForm.preferredSpecs.trim()})` : ''),
          customerName: this.requestForm.customerName.trim(),
          customerPhone: this.requestForm.customerPhone.trim(),
          customerEmail: this.requestForm.customerEmail.trim() || undefined,
          timestamp: new Date().toLocaleString()
        });
        localStorage.setItem(key, JSON.stringify(existing.slice(0, 100)));
      } catch {}

      this.requestSubmitted = true;
      this.toastService.show(
        `Order request for ${this.requestForm.requestedProduct} logged! We will reply shortly.`,
        'success',
        'Request Sent'
      );
    } catch {
      this.toastService.show('Failed to submit product request. Please try again.', 'danger');
    } finally {
      this.requestSubmitting = false;
    }
  }
}
