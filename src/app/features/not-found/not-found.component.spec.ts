import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { NotFoundComponent } from './not-found.component';

describe('NotFoundComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NotFoundComponent],
      providers: [provideRouter([]), provideHttpClient()]
    }).compileComponents();
  });

  it('should render standard page 404 heading and shortcuts', () => {
    const fixture = TestBed.createComponent(NotFoundComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.not-found-title')?.textContent).toContain("Oops! We Couldn't Find That Page");
    expect(el.querySelectorAll('.shortcut-card').length).toBeGreaterThanOrEqual(4);
    expect(el.querySelectorAll('.brand-chip').length).toBeGreaterThan(0);
  });

  it('should render product-unavailable heading and requested ID when scenario is "product"', () => {
    const fixture = TestBed.createComponent(NotFoundComponent);
    fixture.componentInstance.scenario = 'product';
    fixture.componentInstance.requestedResource = '/products/missing-phone-id';
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.not-found-title')?.textContent).toContain('Product Unavailable or Discontinued');
    expect(el.querySelector('.path-value')?.textContent).toContain('/products/missing-phone-id');
  });

  it('should navigate to /products with search query when search form submits', () => {
    const fixture = TestBed.createComponent(NotFoundComponent);
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate');
    fixture.componentInstance.searchQuery = 'iPhone 16';
    fixture.componentInstance.handleSearch();
    expect(router.navigate).toHaveBeenCalledWith(['/products'], { queryParams: { search: 'iPhone 16' } });
  });
});
