import { ChangeDetectionStrategy, Component, Input, OnChanges, SimpleChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ProductItem } from '../../../core/models/product.model';
import { CartService } from '../../../core/services/cart.service';
import { FavouritesService } from '../../../core/services/favourites.service';
import { ToastService } from '../../../core/services/toast.service';
import { EmailService } from '../../../core/services/email.service';
import { AuthService } from '../../../core/services/auth.service';
import {
  OFFLINE_SVG_DATA_URI,
  getDefaultCloudinaryProductImageUrl,
  resolveCloudinaryProductGallery
} from '../../../core/utils/cloudinary.util';

@Component({
  selector: 'app-product-card',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './product-card.component.html',
  styleUrls: ['./product-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProductCardComponent implements OnChanges {
  @Input({ required: true }) product!: ProductItem;

  cartService = inject(CartService);
  favService = inject(FavouritesService);
  toastService = inject(ToastService);
  emailService = inject(EmailService);
  authService = inject(AuthService);

  currentImageIndex: number = 0;
  imageLoaded: { [idx: number]: boolean } = {};
  imageFailed: { [idx: number]: boolean } = {};
  private cachedImages: string[] = [];

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['product']) {
      this.cachedImages = resolveCloudinaryProductGallery(
        this.product?.images,
        this.product?.image,
        { width: 480 }
      ).slice(0, 3);
      this.currentImageIndex = 0;
      this.imageLoaded = {};
      this.imageFailed = {};
    }
  }

  showNotifyModal: boolean = false;
  isSubmittingNotify: boolean = false;
  notifyForm = {
    name: '',
    phone: '',
    email: ''
  };

  /**
   * Whether logged in as verified wholesale shop owner
   */
  get isOwner(): boolean {
    return this.authService.isShopOwner();
  }

  /**
   * Selling price:
   * - Shop owner gets entered ownerPrice (or default 15% wholesale discount)
   * - Regular user gets entered user price (product.price)
   */
  get activePrice(): number {
    if (this.isOwner) {
      return this.product.ownerPrice && this.product.ownerPrice > 0
        ? this.product.ownerPrice
        : Math.round(this.product.price * 0.85);
    }
    return this.product.price;
  }

  /**
   * Display original price (for marketing / discount presentation):
   * - User price -> 10% above selling price
   * - Owner price -> 20% above selling price
   */
  get activeOriginalPrice(): number {
    if (this.isOwner) {
      return Math.round(this.activePrice * 1.20);
    }
    return Math.round(this.activePrice * 1.10);
  }

  /**
   * Discount percent badge:
   * - Regular user: 10% OFF
   * - Shop owner: 20% OFF
   */
  get activeDiscountPercent(): number {
    return this.isOwner ? 20 : 10;
  }

  get defaultFallbackImage(): string {
    return getDefaultCloudinaryProductImageUrl();
  }

  get productImages(): string[] {
    if (this.cachedImages.length > 0) {
      return this.cachedImages;
    }
    return resolveCloudinaryProductGallery(this.product?.images, this.product?.image, { width: 480 }).slice(0, 3);
  }

  get currentImage(): string {
    if (this.imageFailed[this.currentImageIndex]) {
      return OFFLINE_SVG_DATA_URI;
    }
    const list = this.productImages;
    return list[this.currentImageIndex] || this.defaultFallbackImage;
  }

  onImageLoaded(idx: number): void {
    this.imageLoaded[idx] = true;
    this.imageFailed[idx] = false;
  }

  onImageError(idx: number, event?: Event): void {
    const imgEl = event?.target as HTMLImageElement | undefined;
    if (imgEl && !imgEl.dataset['fallbackApplied']) {
      imgEl.dataset['fallbackApplied'] = '1';
      if (imgEl.src !== this.defaultFallbackImage) {
        imgEl.src = this.defaultFallbackImage;
        return;
      }
    }
    this.imageFailed[idx] = true;
    this.imageLoaded[idx] = true;
    if (imgEl && imgEl.src !== OFFLINE_SVG_DATA_URI) {
      imgEl.src = OFFLINE_SVG_DATA_URI;
    }
  }

  nextImage(e: Event): void {
    e.stopPropagation();
    e.preventDefault();
    const total = this.productImages.length;
    if (total > 1) {
      this.currentImageIndex = (this.currentImageIndex + 1) % total;
    }
  }

  prevImage(e: Event): void {
    e.stopPropagation();
    e.preventDefault();
    const total = this.productImages.length;
    if (total > 1) {
      this.currentImageIndex = (this.currentImageIndex - 1 + total) % total;
    }
  }

  selectImage(idx: number, e: Event): void {
    e.stopPropagation();
    e.preventDefault();
    this.currentImageIndex = idx;
  }

  addToCart(e: Event): void {
    e.stopPropagation();
    if (!this.product.inStock) {
      this.toastService.show('Item is currently out of stock.', 'warning');
      return;
    }
    this.cartService.addToCart(this.product, 1, this.activePrice);
    this.toastService.show(`Added ${this.product.name} to your cart`, 'success', 'Cart Updated');
  }

  toggleFav(e: Event): void {
    e.stopPropagation();
    const added = this.favService.toggleFavourite(this.product);
    if (added) {
      this.toastService.show(`Saved ${this.product.name} to favourites`, 'info');
    } else {
      this.toastService.show(`Removed from favourites`, 'info');
    }
  }

  openNotifyModal(e: Event): void {
    e.stopPropagation();
    this.showNotifyModal = true;
  }

  closeNotifyModal(e?: Event): void {
    if (e) e.stopPropagation();
    this.showNotifyModal = false;
  }

  async submitNotifyRequest(e: Event): Promise<void> {
    e.stopPropagation();
    if (!this.notifyForm.name.trim() || !this.notifyForm.phone.trim()) {
      this.toastService.show('Please provide your name and 10-digit phone number.', 'warning');
      return;
    }

    if (this.notifyForm.phone.trim().length < 10) {
      this.toastService.show('Please enter a valid 10-digit mobile number.', 'warning');
      return;
    }

    this.isSubmittingNotify = true;
    try {
      await this.emailService.sendProductRequestNotification({
        requestedProduct: this.product.name,
        customerName: this.notifyForm.name.trim(),
        customerPhone: this.notifyForm.phone.trim(),
        customerEmail: this.notifyForm.email.trim() || undefined,
        preferredSpecs: this.product.specs?.storage || this.product.specs?.ram || 'Standard model',
        customerNotes: 'Restock notification request for out-of-stock item'
      });
      this.toastService.show(`Notification registered! We will update you as soon as ${this.product.name} is restocked.`, 'success', 'Alert Created');
      this.closeNotifyModal();
      this.notifyForm = { name: '', phone: '', email: '' };
    } catch {
      this.toastService.show('Failed to save notification request. Please try again.', 'danger');
    } finally {
      this.isSubmittingNotify = false;
    }
  }
}
