import { Component, Input, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { SeoService } from '../../core/services/seo.service';
import { DataService } from '../../core/services/data.service';
import { ProductItem } from '../../core/models/product.model';
import { ProductCardComponent } from '../../shared/components/product-card/product-card.component';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, ProductCardComponent],
  templateUrl: './not-found.component.html',
  styleUrls: ['./not-found.component.scss']
})
export class NotFoundComponent implements OnInit {
  private router = inject(Router);
  private seoService = inject(SeoService);
  dataService = inject(DataService);

  @Input() scenario: 'page' | 'product' = 'page';
  @Input() requestedResource: string = '';

  searchQuery: string = '';

  readonly popularBrands: string[] = [
    'Apple',
    'Samsung',
    'OnePlus',
    'Nothing',
    'Vivo',
    'OPPO',
    'Anker'
  ];

  get attemptedPath(): string {
    if (this.requestedResource?.trim()) {
      return this.requestedResource.trim();
    }
    return this.router.url || '/';
  }

  get headingText(): string {
    return this.scenario === 'product'
      ? 'Product Unavailable or Discontinued'
      : "Oops! We Couldn't Find That Page";
  }

  get subtitleText(): string {
    return this.scenario === 'product'
      ? 'The smartphone, spare part, or accessory you requested may have sold out, been unlisted, or had a typo in the product link.'
      : 'The page, deal, or category link you followed may have expired, moved, or been mistyped. Search our live inventory or continue shopping below.';
  }

  get badgeText(): string {
    return this.scenario === 'product'
      ? 'HTTP 404 • ITEM NOT FOUND'
      : 'HTTP 404 • PAGE NOT FOUND';
  }

  get recommendedProducts(): ProductItem[] {
    const featured = this.dataService.featuredProducts();
    if (featured.length >= 4) {
      return featured.slice(0, 4);
    }
    return this.dataService.publicAllProducts().slice(0, 4);
  }

  ngOnInit(): void {
    this.seoService.updateMeta({
      title: this.scenario === 'product'
        ? '404 — Product Not Found | HiTech Mobiles'
        : '404 — Page Not Found | HiTech Mobiles',
      description: 'The requested page or product could not be found on HiTech Mobiles & Accessories. Browse certified smartphones, accessories, and doorstep repair care.'
    });
  }

  handleSearch(): void {
    if (this.searchQuery.trim()) {
      this.router.navigate(['/products'], { queryParams: { search: this.searchQuery.trim() } });
    } else {
      this.router.navigate(['/products']);
    }
  }
}
