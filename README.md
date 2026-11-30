# GymPro — Multi-Gym Discovery, Customization & Membership Management Platform

GymPro is a full-stack multi-gym marketplace and management platform built with **Node.js, Express, and SQLite (`better-sqlite3`)**. It connects **Visitors**, **Customers**, **Gym Owners**, and **Platform Administrators** within a role-isolated architecture.

## Key Features
- **Role-Based Access Control (RBAC):** Strict separation between Visitor, Customer, Gym Owner, and Admin workflows.
- **Encapsulated Single Gym Page:** Complete gym profile (Overview, Live Offers, Audience-Restricted Packages, Facilities, Equipment, Photos/YouTube Media, Verified Reviews, Contact, and Gym-Specific AI).
- **Discovery, 3-Gym Compare & 100-Point Smart Match:** Multi-parameter filtering, side-by-side comparison, and deterministic scoring (capped at 99%) with gender safety rules.
- **Online Checkout & SSLCommerz Integration:** Server-side price/discount recalculation, idempotent transaction verification, printable Digital Receipts, and automated membership expiration.
- **Dual-Scope Grounded AI Chatbot:** Platform-wide gym discovery assistant + single-gym FAQ assistant supporting English, Bangla, and Banglish with zero-hallucination grounding.

## Quick Start
1. Install dependencies:
   ```bash
   npm install
   3. Initialize & seed the SQLite database:
   ```bash
   node db.js