import { Component, OnInit, OnDestroy, inject, NgZone, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-scroll-top',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './scroll-top.component.html',
  styleUrls: ['./scroll-top.component.scss']
})
export class ScrollTopComponent implements OnInit, OnDestroy {
  private ngZone = inject(NgZone);
  isVisible = signal<boolean>(false);
  private scrollRafId: number | null = null;
  private boundScrollListener: (() => void) | null = null;

  onWindowScroll(): void {
    if (typeof window !== 'undefined') {
      const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
      const shouldShow = scrollY > 320;
      if (shouldShow !== this.isVisible()) {
        this.ngZone.run(() => this.isVisible.set(shouldShow));
      }
    }
  }

  ngOnInit(): void {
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
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      if (this.boundScrollListener) {
        window.removeEventListener('scroll', this.boundScrollListener);
      }
      if (this.scrollRafId !== null) {
        window.cancelAnimationFrame(this.scrollRafId);
      }
    }
  }

  scrollToTop(): void {
    if (typeof window !== 'undefined') {
      window.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    }
  }
}

