import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Router } from '@angular/router';
import { DataService } from '../../core/services/data.service';
import { ToastService } from '../../core/services/toast.service';
import { EmailService } from '../../core/services/email.service';
import { CatalogPublishService } from '../../core/services/catalog-publish.service';
import { ShopOwner, ShopRegistrationForm } from '../../core/models/shop-owner.model';

@Component({
  selector: 'app-shop-registration',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './shop-registration.component.html',
  styleUrls: ['./shop-registration.component.scss']
})
export class ShopRegistrationComponent {
  dataService = inject(DataService);
  toastService = inject(ToastService);
  emailService = inject(EmailService);
  publishService = inject(CatalogPublishService);
  private router = inject(Router);

  isSubmitting = false;
  isRegistered = false;
  formSubmitted = false;
  registeredShop: ShopOwner | null = null;

  form: ShopRegistrationForm = {
    shopName: '',
    ownerName: '',
    email: '',
    phone: '',
    location: '',
    shopPhoto: '',
    gstNumber: '',
    additionalNotes: ''
  };

  photoPreview: string | null = null;

  readonly sampleShopPhotos = [
    'https://res.cloudinary.com/vvhl0lp8/image/upload/f_auto,q_auto/v1797590134/shops/shop-1.jpg',
    'https://res.cloudinary.com/vvhl0lp8/image/upload/f_auto,q_auto/v1797590134/shops/shop-2.jpg',
    'https://res.cloudinary.com/vvhl0lp8/image/upload/f_auto,q_auto/v1797590134/shops/shop-3.jpg',
    'https://res.cloudinary.com/vvhl0lp8/image/upload/f_auto,q_auto/v1797590135/shops/shop-4.jpg'
  ];

  selectSamplePhoto(url: string): void {
    this.form.shopPhoto = url;
    this.photoPreview = url;
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      const file = input.files[0];
      const reader = new FileReader();
      reader.onload = (e) => {
        this.photoPreview = e.target?.result as string;
        this.form.shopPhoto = this.photoPreview;
      };
      reader.readAsDataURL(file);
    }
  }

  async submitRegistration(): Promise<void> {
    this.formSubmitted = true;

    if (!this.form.shopName.trim() || !this.form.ownerName.trim() || !this.form.location.trim() || !this.form.shopPhoto.trim()) {
      this.toastService.show('Shop Name, Owner Name, Location, and Shop Photo are mandatory.', 'warning');
      return;
    }

    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!this.form.email.trim() || !emailRegex.test(this.form.email.trim())) {
      this.toastService.show('A valid business email address is required for application review and credential delivery.', 'warning');
      return;
    }

    const phoneClean = this.form.phone.trim().replace(/\D/g, '');
    if (phoneClean.length < 10) {
      this.toastService.show('Please provide a valid 10-digit mobile or WhatsApp number.', 'warning');
      return;
    }

    if (this.form.gstNumber && this.form.gstNumber.trim()) {
      const gstClean = this.form.gstNumber.trim().toUpperCase();
      if (gstClean.length !== 15) {
        this.toastService.show('GST number must be 15 characters long if provided.', 'warning');
        return;
      }
    }

    this.isSubmitting = true;
    try {
      const newOwner = this.dataService.registerNewShopOwner(this.form);
      this.registeredShop = newOwner;

      // 1. Dispatch Email notification to Admin and Confirmation to Applicant
      try {
        await this.emailService.sendShopRegistrationNotification(this.form, newOwner);
      } catch (mailErr) {
        console.warn('Direct email dispatch fallback notice:', mailErr);
      }

      // 2. Immediate Server-Side Trigger: Call same-origin /api/register-shop first (localhost fallback to production)
      try {
        const isLocalhost = typeof window !== 'undefined' &&
          (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

        let res = await fetch('/api/register-shop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ form: this.form, owner: newOwner })
        });

        if (!res.ok && isLocalhost) {
          res = await fetch('https://hitechmobiles.tech/api/register-shop', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ form: this.form, owner: newOwner })
          });
        }
      } catch (apiErr) {
        console.warn('Serverless registration sync notice:', apiErr);
      }

      // 3. Client-side GitHub PAT fallback (if admin or configured client is executing)
      if (this.publishService.isConfigured()) {
        try {
          const ownersJson = JSON.stringify(this.dataService.shopOwners(), null, 2);
          await this.publishService.publishFiles([
            { path: 'public/data/shop-owners.json', content: ownersJson }
          ], `feat(shop): new wholesale partner registration - ${newOwner.shopName}`);
        } catch (syncErr) {
          console.warn('Background GitHub sync skipped or failed:', syncErr);
        }
      }

      this.isRegistered = true;
      this.toastService.show('Application submitted! Your wholesale partner request has been sent to admin and is pending verification.', 'success', 'Application Received');
    } catch (e) {
      this.toastService.show('Failed to register shop. Please try again.', 'danger');
    } finally {
      this.isSubmitting = false;
    }
  }
}
