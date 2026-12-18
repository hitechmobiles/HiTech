import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FavouritesService } from '../../core/services/favourites.service';
import { DataService } from '../../core/services/data.service';
import { CartService } from '../../core/services/cart.service';
import { ToastService } from '../../core/services/toast.service';
import { ProductItem } from '../../core/models/product.model';
import { OFFLINE_SVG_DATA_URI, resolveCloudinaryProductThumbnail } from '../../core/utils/cloudinary.util';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';

@Component({
  selector: 'app-favourites',
  standalone: true,
  imports: [CommonModule, RouterModule, LoadingSpinnerComponent],
  templateUrl: './favourites.component.html',
  styleUrls: ['./favourites.component.scss']
})
export class FavouritesComponent {
  favService = inject(FavouritesService);
  dataService = inject(DataService);
  cartService = inject(CartService);
  toastService = inject(ToastService);

  get favouriteProducts(): ProductItem[] {
    const ids = this.favService.favouriteIds();
    return this.dataService.allProducts().filter(p => ids.includes(p.id));
  }

  getProductThumb(item: ProductItem): string {
    return resolveCloudinaryProductThumbnail(item.image, item.images, { width: 360 });
  }

  onImgError(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (img && img.src !== OFFLINE_SVG_DATA_URI) {
      img.src = OFFLINE_SVG_DATA_URI;
    }
  }

  moveToCart(product: ProductItem): void {
    if (!product.inStock) {
      this.toastService.show('Item is out of stock.', 'warning');
      return;
    }
    this.cartService.addToCart(product);
    this.toastService.show(`Moved ${product.name} to Cart`, 'success', 'Added to Cart');
  }

  moveAllToCart(): void {
    const inStockItems = this.favouriteProducts.filter(p => p.inStock);
    if (inStockItems.length === 0) {
      this.toastService.show('No in-stock items available to move.', 'warning');
      return;
    }
    inStockItems.forEach(item => this.cartService.addToCart(item));
    this.toastService.show(`Moved ${inStockItems.length} items to your cart!`, 'success', 'Cart Updated');
  }

  removeFav(product: ProductItem): void {
    this.favService.removeFavourite(product.id);
    this.toastService.show(`Removed from favourites`, 'info');
  }

  clearAll(): void {
    this.favService.clearFavourites();
    this.toastService.show('Wishlist cleared', 'info');
  }
}
