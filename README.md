# Snap Invoice System

A professional invoicing and payment tracking system built with Node.js and Puppeteer.

## Features
- **PDF Generation**: High-end, professional invoices and quotations.
- **RBAC**: Multi-user system with Admin, Manage, and User roles.
- **Payments Hub**: Track pending settlements and payment history.
- **Finance Hub**: Real-time financial analytics for admins.

## Deployment
This system is Docker-ready.

### Run with Docker
```bash
docker build -t snap-invoice -f Dockerfile .
docker run -d -p 3000:3000 \
  -v ./invoices.json:/app/invoices.json \
  -v ./users.json:/app/users.json \
  snap-invoice
```
