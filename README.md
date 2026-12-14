# Personal Finance & Custom Branding Platform

A production-oriented personal finance management web application built with **React, TypeScript, Vite, Tailwind CSS v4, Recharts, React Hook Form + Zod**, and **Firebase (Authentication, Cloud Firestore, Storage, Cloud Functions, App Check, Hosting)**.

## Features Implemented

- **Centralized Branding Studio (`appConfig/branding`)**: Customize application name, short name, tagline, logos (light/dark/favicon/app icon via Firebase Storage), 9 color tokens, typography, layout/radius styles, and authentication copy with live Desktop/Mobile previews, Undo/Redo, Reset, and JSON Export/Import.
- **Real Firebase Authentication**: Email/Password login & signup with password strength meter, terms acceptance, email verification gate, Google Sign-In (`signInWithPopup`), Remember Me persistence, Forgot Password reset, password change with reauthentication, and full account deletion.
- **Integer Minor-Unit Money Engine (`src/utils/money.ts`)**: All monetary amounts are stored and computed in integer minor units (e.g., paise for INR) with atomic Firestore transactions (`runTransaction`) updating account balances safely.
- **Core Modules**: Dashboard (customizable widgets, time filters, Recharts graphs, heatmap, calendar, Monthly Wrapped), Transactions (expense/income/transfer/refund, bulk edit/delete, pagination, receipt uploads), Accounts & Net Worth, Budgets (50/75/90/100% thresholds & rollover), Savings Goals (distinct contribution/withdrawal logs), Recurring Payments, Analytics Center, Reports & Backup (CSV/PDF/JSON export & validated CSV/JSON import with duplicate detection), Notifications Center, and Settings.
- **10 Explainable Financial Intelligence Modules**: Purchase Shadow, Money DNA, Quiet Leak Radar, Financial Future Replay, Spending Friction, Goal Collision Detector, Cashflow Weather, Financial Memory Timeline, Subscription Drift, and Life Runway.

---

## Firebase Console Setup Guide

1. **Create / Open Firebase Project**:
   - Visit the [Firebase Console](https://console.firebase.google.com/) and open your project (`model-solstice-4c43l` or your custom project).
2. **Enable Authentication Providers**:
   - Go to **Build → Authentication → Sign-in method**.
   - Enable **Email/Password** and **Google**.
   - Under **Authentication → Settings → Authorized domains**, verify your preview and hosting domains are listed.
3. **Cloud Firestore Database & Rules**:
   - Firestore rules are defined in `firestore.rules` and indexes in `firestore.indexes.json`.
   - Deploy rules and indexes:
     ```bash
     firebase deploy --only firestore:rules,firestore:indexes
     ```
4. **Enable Firebase Storage**:
   - Go to **Build → Storage → Get started** and deploy `storage.rules`:
     ```bash
     firebase deploy --only storage
     ```
5. **Deploy Cloud Functions (Scheduled Recurring Engine & Admin Claims)**:
   - Install dependencies and deploy:
     ```bash
     cd functions && npm install && cd ..
     firebase deploy --only functions
     ```
6. **Configure Firebase App Check (Production Hardening)**:
   - Go to **Build → App Check → Apps → Register** using **reCAPTCHA v3**.
   - Copy the reCAPTCHA v3 Site Key into `.env` (`VITE_FIREBASE_RECAPTCHA_SITE_KEY`) or `firebase-applet-config.json` (`recaptchaSiteKey`).
   - Enforce App Check on Cloud Firestore, Authentication, and Storage in the Firebase Console once verified.

---

## Local Development, Build & Deployment

```bash
# Install dependencies
npm install

# Run local development server (port 3000)
npm run dev

# Type-check & lint
npm run lint
npx eslint firestore.rules

# Production build
npm run build

# Deploy full stack to Firebase Hosting, Firestore, Storage & Functions
firebase deploy
```
