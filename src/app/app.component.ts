import { Component, OnInit, OnDestroy, inject, DestroyRef, NgZone, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterOutlet, NavigationEnd } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs/operators';
import { HeaderComponent } from './shared/components/header/header.component';
import { FooterComponent } from './shared/components/footer/footer.component';
import { ToastService } from './core/services/toast.service';
import { SeoService } from './core/services/seo.service';
import { AnalyticsService } from './core/services/analytics.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, HeaderComponent, FooterComponent],
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss']
})
export class AppComponent implements OnInit, OnDestroy {
  toastService = inject(ToastService);
  private seoService = inject(SeoService);
  private analyticsService = inject(AnalyticsService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private ngZone = inject(NgZone);
  private cdr = inject(ChangeDetectorRef);

  showScrollTop: boolean = false;
  private scrollRafId: number | null = null;
  private boundScrollListener: (() => void) | null = null;

  onWindowScroll(): void {
    if (typeof window === 'undefined') return;
    const scrollY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
    const shouldShow = scrollY > 280;
    if (shouldShow !== this.showScrollTop) {
      this.ngZone.run(() => {
        this.showScrollTop = shouldShow;
        this.cdr.markForCheck();
      });
    }
  }

  scrollToTop(): void {
    if (typeof window !== 'undefined') {
      window.scrollTo({
        top: 0,
        left: 0,
        behavior: 'smooth'
      });
    }
  }

  ngOnInit(): void {
    // Initialize Google Analytics 4 tracking
    this.analyticsService.initialize();

    if (typeof window !== 'undefined') {
      this.ngZone.runOutsideAngular(() => {
        this.boundScrollListener = () => {
          if (this.scrollRafId !== null) return;
          this.scrollRafId = window.requestAnimationFrame(() => {
            this.scrollRafId = null;
            this.onWindowScroll();
          });
        };
        window.addEventListener('scroll', this.boundScrollListener, { passive: true });
      });
    }

    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((event: NavigationEnd) => {
        // Universal scroll restoration: every page starts cleanly at the top
        if (typeof window !== 'undefined') {
          window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
          document.documentElement.scrollTop = 0;
          document.body.scrollTop = 0;
        }
        this.updateRouteSeo(event.urlAfterRedirects || event.url);
      });
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      if (this.boundScrollListener) {
        window.removeEventListener('scroll', this.boundScrollListener);
        this.boundScrollListener = null;
      }
      if (this.scrollRafId !== null) {
        window.cancelAnimationFrame(this.scrollRafId);
        this.scrollRafId = null;
      }
    }
  }

  private updateRouteSeo(url: string): void {
    const cleanUrl = url.split('?')[0];

    if (cleanUrl === '/' || cleanUrl === '') {
      this.seoService.updateMeta({
        title: 'HiTech Mobiles Trichy — Buy Phones, Accessories & Repair Service',
        description: 'Hi Tech Mobile Sales and Service — Your trusted destination for genuine flagship smartphones, certified mobile repair with doorstep pickup, and premium accessories in Maniyarampatti, Trichy.',
        canonicalUrl: '/'
      });
    } else if (cleanUrl === '/products') {
      this.seoService.updateMeta({
        title: 'Mobile Phones & Accessories — HiTech Mobiles Trichy',
        description: 'Shop genuine smartphones from Apple, Samsung, OnePlus, Vivo, Realme, Redmi and premium accessories like GaN fast chargers, tempered glass, and cases at HiTech Mobiles Trichy.',
        canonicalUrl: '/products'
      });
    } else if (cleanUrl === '/services') {
      this.seoService.updateMeta({
        title: 'Phone Repair Service in Trichy — Screen & Battery — HiTech Mobiles',
        description: 'Book certified mobile phone repair in Trichy — display replacement, battery revival, water damage cleaning with 6-month warranty and free doorstep pickup across Maniyarampatti.',
        canonicalUrl: '/services'
      });
    } else if (cleanUrl === '/register-shop') {
      this.seoService.updateMeta({
        title: 'B2B Wholesale Mobile Registration — HiTech Mobiles Trichy',
        description: 'Register your mobile retail store with HiTech to unlock 10% to 20% wholesale bulk discounts, priority stock dispatch, and GST billing.',
        canonicalUrl: '/register-shop'
      });
    } else if (cleanUrl === '/cart') {
      this.seoService.updateMeta({
        title: 'Shopping Cart & Checkout — HiTech Mobiles',
        description: 'Review your selected smartphones, original accessories, and proceed to secure checkout with Cash on Delivery or UPI.',
        canonicalUrl: '/cart'
      });
    } else if (cleanUrl === '/favourites') {
      this.seoService.updateMeta({
        title: 'Saved Favourites & Wishlist — HiTech Mobiles',
        description: 'Your saved favorite smartphones and accessories at HiTech Mobiles Trichy.',
        canonicalUrl: '/favourites'
      });
    }
  }
}
