const express = require('express');
const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');
const session = require('express-session');
const app = express();
const port = 3000;

// --- STORAGE CONFIG ---
const STORAGE_FILE = path.join(__dirname, 'invoices.json');
const USERS_FILE = path.join(__dirname, 'users.json');

// Initialize users if not exists
if (!fs.existsSync(USERS_FILE)) {
    // Default admin role is 'Admin'
    fs.writeFileSync(USERS_FILE, JSON.stringify([{ username: 'admin', password: 'password123', role: 'Admin' }], null, 2));
}

function getInvoices() {
    if (!fs.existsSync(STORAGE_FILE)) return [];
    try {
        const data = fs.readFileSync(STORAGE_FILE, 'utf8');
        return JSON.parse(data);
    } catch (e) {
        return [];
    }
}

function saveInvoice(invoice) {
    const invoices = getInvoices();
    invoices.push(invoice);
    fs.writeFileSync(STORAGE_FILE, JSON.stringify(invoices, null, 2));
}

function getUsers() {
    try {
        return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
    } catch (e) {
        return [];
    }
}

function saveUsers(users) {
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}

app.use(express.json());
app.use(session({
    secret: 'snap-invoice-secret-key',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 24 * 60 * 60 * 1000 } // 24 hours
}));

// --- AUTH MIDDLEWARE ---
const checkAuth = (req, res, next) => {
    if (req.session.user) {
        next();
    } else {
        if (req.xhr || req.path.startsWith('/api/')) {
            res.status(401).send('Unauthorized');
        } else {
            res.redirect('/login.html');
        }
    }
};

// Serve static files
app.use('/login.html', express.static(path.join(__dirname, 'public/login.html')));
app.use('/login.css', express.static(path.join(__dirname, 'public/login.css'))); // If we use external css
app.use(express.static(path.join(__dirname, 'public'), { index: false }));

// Protect the main generator
app.get('/', checkAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'public/index.html'));
});

app.get('/index.html', checkAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'public/index.html'));
});

app.get('/admin.html', checkAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'public/admin.html'));
});
let dailyInvoiceCount = 0;
let lastInvoiceDate = null;

function generateInvoiceNumber(docType) {
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = String(now.getFullYear()).slice(-2);
    const datePrefix = `${day}${month}${year}`;

    const invoices = getInvoices();

    // Filter by type and today's date
    const todaysInvoices = invoices.filter(inv => {
        const num = inv.invoiceNum;
        const baseNum = num.startsWith('QE') ? num.slice(2) : num;
        return baseNum.startsWith(datePrefix);
    });

    let nextCount = 1;
    if (todaysInvoices.length > 0) {
        // Find max sequence specifically for this day
        const counts = todaysInvoices.map(inv => {
            const num = inv.invoiceNum;
            const seq = num.startsWith('QE') ? num.slice(8) : num.slice(6);
            return parseInt(seq) || 0;
        });
        nextCount = Math.max(...counts) + 1;
    }

    const numberStr = String(nextCount).padStart(2, '0');
    const finalNum = `${datePrefix}${numberStr}`;
    return docType === 'quotation' ? `QE${finalNum}` : finalNum;
}

const getInvoiceTemplate = (data, invoiceNum, logoBase64, totals, docType) => {
    const { subTotal, globalDiscountAmount, finalTotal, globalDiscountRate } = totals;
    const dateStr = new Date().toLocaleDateString('en-GB'); // DD/MM/YYYY format
    const docLabel = (docType === 'quotation') ? 'QUOTATION' : 'INVOICE';

    return `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8">
        <style>
            @import url('https://fonts.googleapis.com/css2?family=Roboto:wght@300;400;500;700&display=swap');
            
            body {
                font-family: 'Roboto', 'Helvetica Neue', Helvetica, Arial, sans-serif;
                color: #333;
                max-width: 800px;
                margin: 0 auto;
                padding: 40px;
                background: #fff;
                line-height: 1.5;
            }

            /* Header Section */
            .header {
                display: flex;
                justify-content: space-between;
                align-items: center; /* Center items vertically */
                padding: 0 30px; /* Zero vertical padding for minimum height */
                background-color: #444; /* Slightly lighter Dark Gray */
                border-bottom: 5px solid #008080;
                margin-bottom: 30px; /* Reduced margin */
                border-radius: 8px;
                color: white;
            }

            .logo-section {
                display: flex;
                flex-direction: column;
                align-items: flex-start;
            }

            .logo-img {
                max-height: 180px; /* Reduced size for more compact header */
                width: auto;
                display: block;
            }

            .company-name {
                font-size: 24px;
                font-weight: 700;
                color: #20B2AA; /* Lighter Teal for contrast */
                text-transform: uppercase;
                margin: 0;
                letter-spacing: 1px;
            }

            .company-subtitle {
                font-size: 14px;
                color: #f39c12; /* Orange */
                margin: 5px 0 0 0;
                font-weight: 500;
            }

            .invoice-title-block {
                text-align: right;
            }

            .invoice-label {
                font-size: 42px;
                font-weight: 300;
                color: #fff; /* White for dark background */
                letter-spacing: 4px;
                margin: 0;
                line-height: 1;
            }

            .invoice-id {
                font-size: 16px;
                color: #ccc; /* Light gray for visibility */
                font-weight: 500;
                margin-top: 5px;
            }

            /* Meta Info */
            .meta-info {
                display: flex;
                justify-content: space-between;
                margin-bottom: 40px;
            }

            .bill-to h3, .date-info h3 {
                font-size: 14px;
                text-transform: uppercase;
                color: #777;
                margin: 0 0 10px 0;
                border-bottom: 1px solid #eee;
                padding-bottom: 5px;
                width: 100%;
            }

            .bill-to {
                width: 50%;
            }

            .client-name {
                font-size: 18px;
                font-weight: 700;
                color: #333;
                margin: 0;
            }

            .date-info {
                text-align: right;
            }

            .date-val {
                font-size: 16px;
                font-weight: 500;
            }

            /* Table */
            .invoice-table {
                width: 100%;
                border-collapse: collapse;
                margin-bottom: 30px;
                box-shadow: 0 1px 3px rgba(0,0,0,0.1);
            }

            .invoice-table th {
                background-color: #008080;
                color: #fff;
                text-transform: uppercase;
                font-size: 12px;
                letter-spacing: 1px;
                padding: 12px 15px;
                text-align: left;
            }

            .invoice-table td {
                padding: 12px 15px;
                border-bottom: 1px solid #f0f0f0;
                font-size: 14px;
            }

            .invoice-table tr:nth-child(even) {
                background-color: #fafafa;
            }

            .text-right { text-align: right; }
            .text-center { text-align: center; }

            /* Totals */
            .total-section {
                display: flex;
                justify-content: flex-end;
                margin-bottom: 60px;
            }

            .total-box {
                background: #f9f9f9;
                padding: 20px;
                border-radius: 4px;
                border-left: 5px solid #f39c12;
                min-width: 250px;
            }

            .total-row {
                display: flex;
                justify-content: space-between;
                align-items: center;
            }

            .total-label {
                font-size: 14px;
                color: #777;
                text-transform: uppercase;
            }

            .total-amount {
                font-size: 24px;
                font-weight: 700;
                color: #008080;
            }

            /* Footer */
            .footer {
                display: flex;
                justify-content: space-between;
                padding-top: 30px;
                border-top: 2px solid #eee;
                font-size: 13px;
                color: #666;
            }

            .footer-col {
                width: 48%;
            }

            .thank-you {
                font-size: 18px;
                font-weight: 700;
                color: #008080;
                margin-bottom: 15px;
            }

            .info-item {
                margin: 5px 0;
                display: flex;
                align-items: center;
            }

            .bank-details {
                background: #f0f8f8;
                padding: 15px;
                border-radius: 5px;
            }

            .bank-title {
                font-weight: 700;
                color: #008080;
                margin-bottom: 8px;
                display: block;
                text-transform: uppercase;
                font-size: 12px;
            }
        </style>
    </head>
    <body>
        <div class="header">
            <div class="logo-section">
                ${logoBase64 ? `<img src="${logoBase64}" class="logo-img" alt="Logo" />` : ''}
            </div>
            <div class="invoice-title-block">
                <h1 class="invoice-label">${docLabel}</h1>
                <div class="invoice-id">#${invoiceNum}</div>
            </div>
        </div>

        <div class="meta-info">
            <div class="bill-to">
                <h3>Bill To</h3>
                <p class="client-name">${data.customerName || 'N/A'}</p>
            </div>
            <div class="date-info">
                <h3>Date Issued</h3>
                <p class="date-val">${dateStr}</p>
            </div>
        </div>

        <table class="invoice-table">
            <thead>
                <tr>
                    <th style="width: 40%;">Description</th>
                    <th class="text-right" style="width: 15%;">Unit Price</th>
                    <th class="text-center" style="width: 10%;">Qty</th>
                    <th class="text-right" style="width: 15%;">Discount</th>
                    <th class="text-right" style="width: 20%;">Total</th>
                </tr>
            </thead>
            <tbody>
                ${data.items.map(item => {
        if (item.isFree) {
            return `
                        <tr>
                            <td>${item.description} <br/> <small style="color: #008080; font-weight:bold;">(FREE ITEM)</small></td>
                            <td class="text-right">${item.price.toFixed(2)}</td>
                            <td class="text-center">${item.qty}</td>
                            <td class="text-right">-</td>
                            <td class="text-right" style="color: #008080; font-weight: bold;">FREE</td>
                        </tr>`;
        } else {
            const rowTotal = (item.price * item.qty) * (1 - (item.discount || 0) / 100);
            const discountDisplay = item.discount ? `${item.discount}%` : '-';
            return `
                        <tr>
                            <td>${item.description}</td>
                            <td class="text-right">${item.price.toFixed(2)}</td>
                            <td class="text-center">${item.qty}</td>
                            <td class="text-right">${discountDisplay}</td>
                            <td class="text-right">${rowTotal.toFixed(2)}</td>
                        </tr>`;
        }
    }).join('')}
            </tbody>
        </table>

        <div class="total-section">
            <div class="total-box">
                <div class="total-row" style="margin-bottom: 5px;">
                    <span class="total-label" style="font-size: 12px;">Subtotal</span>
                    <span class="total-amount" style="font-size: 16px; color: #555;">${data.currency || 'LKR'} ${subTotal.toFixed(2)}</span>
                </div>
                ${globalDiscountRate > 0 ? `
                <div class="total-row" style="margin-bottom: 5px; border-bottom: 1px solid #ddd; padding-bottom: 5px;">
                    <span class="total-label" style="font-size: 12px; color: #e74c3c;">Discount (${globalDiscountRate}%)</span>
                    <span class="total-amount" style="font-size: 16px; color: #e74c3c;">- ${data.currency || 'LKR'} ${globalDiscountAmount.toFixed(2)}</span>
                </div>` : ''}
                <div class="total-row">
                    <span class="total-label">Grand Total</span>
                    <span class="total-amount">${data.currency || 'LKR'} ${finalTotal.toFixed(2)}</span>
                </div>
            </div>
        </div>

        <div class="footer">
            <div class="footer-col">
                <div style="font-style: italic; font-size: 11px; margin-bottom: 10px; color: #999;">This is system generated invoice no signature required.</div>
                <div class="thank-you">Thank You!</div>
                <div class="info-item">112, Lansiyawatte Kotugoda</div>
                <div class="info-item">0777428871 / 0707428871</div>
                <div class="info-item">snapmktgsolutions@gmail.com</div>
            </div>
            <div class="footer-col">
                <div class="bank-details">
                    <span class="bank-title">Payment Info</span>
                    <div class="info-item"><strong>Bank:</strong> Commercial Bank</div>
                    <div class="info-item"><strong>Account Name:</strong> H.A.N Amarasinghe</div>
                    <div class="info-item"><strong>Branch:</strong> Seeduwa</div>
                    <div class="info-item"><strong>Account No:</strong> 8710023329</div>
                </div>
            </div>
        </div>
    </body>
    </html>
    `;
};

app.post('/generate-invoice', checkAuth, async (req, res) => {
    try {
        console.log('--- GENERATE INVOICE START ---');
        const data = req.body;
        console.log('Request payload:', JSON.stringify(data, null, 2));
        const docType = data.docType || 'invoice';
        const invoiceNum = generateInvoiceNumber(docType);
        console.log('Generated ID:', invoiceNum);

        // New: Read logo and convert to base64
        let logoBase64 = null;
        try {
            const logoPath = path.join(__dirname, 'public', 'logo.png');
            if (fs.existsSync(logoPath)) {
                const logoData = fs.readFileSync(logoPath);
                logoBase64 = `data:image/png;base64,${logoData.toString('base64')}`;
            }
        } catch (err) {
            console.warn("Could not load logo:", err);
        }

        // Calculate totals here in the route handler so they are available for both template and storage
        const subTotal = data.items.reduce((sum, item) => {
            if (item.isFree) return sum;
            const baseTotal = item.price * item.qty;
            const discountedTotal = baseTotal * (1 - (item.discount || 0) / 100);
            return sum + discountedTotal;
        }, 0);

        const globalDiscountRate = data.globalDiscount || 0;
        const globalDiscountAmount = subTotal * (globalDiscountRate / 100);
        const finalTotal = subTotal - globalDiscountAmount;

        const totals = { subTotal, globalDiscountAmount, finalTotal, globalDiscountRate };
        const htmlContent = getInvoiceTemplate(data, invoiceNum, logoBase64, totals, docType);

        // Save to storage
        const invoiceData = {
            ...data,
            invoiceNum,
            docType,
            status: 'Unpaid', // Default status
            date: new Date().toISOString(),
            subTotal,
            globalDiscountAmount,
            finalTotal
        };
        saveInvoice(invoiceData);

        const browser = await puppeteer.launch({
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });
        const page = await browser.newPage();
        console.log('PDF: Browser page opened');
        await page.setContent(htmlContent, { waitUntil: 'domcontentloaded' });
        console.log('PDF: Content set on page');

        const pdfBuffer = await page.pdf({
            format: 'A4',
            printBackground: true,
            margin: { top: '20px', bottom: '20px', left: '20px', right: '20px' }
        });
        console.log('PDF: Generation complete');

        await browser.close();

        res.set({
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename=invoice_${invoiceNum}.pdf`,
            'Content-Length': pdfBuffer.length
        });
        res.send(pdfBuffer);
    } catch (error) {
        console.error(error);
        res.status(500).send('Error generating invoice');
    }
});

app.get('/api/invoices', checkAuth, (req, res) => {
    res.json(getInvoices());
});

app.get('/api/invoice/:number', checkAuth, (req, res) => {
    const invoices = getInvoices();
    const invoice = invoices.find(inv => inv.invoiceNum === req.params.number);
    if (!invoice) return res.status(404).send('Invoice not found');
    res.json(invoice);
});

app.patch('/api/invoice/:number/status', checkAuth, (req, res) => {
    const { status, paymentMethod } = req.body;
    if (!['Paid', 'Unpaid'].includes(status)) return res.status(400).send('Invalid status');

    const invoices = getInvoices();
    const index = invoices.findIndex(inv => inv.invoiceNum === req.params.number);
    if (index === -1) return res.status(404).send('Invoice not found');

    invoices[index].status = status;
    if (status === 'Paid') {
        invoices[index].paymentMethod = paymentMethod || 'Cash';
        invoices[index].paymentDate = new Date().toISOString();
    } else {
        delete invoices[index].paymentMethod;
        delete invoices[index].paymentDate;
    }

    fs.writeFileSync(STORAGE_FILE, JSON.stringify(invoices, null, 2));
    res.json({ success: true, status, paymentMethod: invoices[index].paymentMethod });
});

app.get('/api/invoice/:number/pdf', checkAuth, async (req, res) => {
    try {
        const invoices = getInvoices();
        const invoiceData = invoices.find(inv => inv.invoiceNum === req.params.number);
        if (!invoiceData) return res.status(404).send('Invoice not found');

        // Prepare logo
        let logoBase64 = null;
        try {
            const logoPath = path.join(__dirname, 'public', 'logo.png');
            if (fs.existsSync(logoPath)) {
                const logoData = fs.readFileSync(logoPath);
                logoBase64 = `data:image/png;base64,${logoData.toString('base64')}`;
            }
        } catch (err) { }

        const totals = {
            subTotal: invoiceData.subTotal,
            globalDiscountAmount: invoiceData.globalDiscountAmount,
            finalTotal: invoiceData.finalTotal,
            globalDiscountRate: invoiceData.globalDiscount || 0
        };

        const htmlContent = getInvoiceTemplate(invoiceData, invoiceData.invoiceNum, logoBase64, totals, invoiceData.docType || 'invoice');

        const browser = await puppeteer.launch({
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });
        const page = await browser.newPage();
        console.log('API PDF: Browser page opened');
        await page.setContent(htmlContent, { waitUntil: 'domcontentloaded' });
        console.log('API PDF: Content set on page');

        const pdfBuffer = await page.pdf({
            format: 'A4',
            printBackground: true,
            margin: { top: '20px', bottom: '20px', left: '20px', right: '20px' }
        });
        console.log('API PDF: Generation complete');

        await browser.close();

        res.set({
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename=invoice_${invoiceData.invoiceNum}.pdf`,
            'Content-Length': pdfBuffer.length
        });
        res.send(pdfBuffer);
    } catch (e) {
        console.error('API PDF Generation Error:', e);
        res.status(500).send('Error generating PDF');
    }
});

// --- AUTH API ---
app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    const users = getUsers();
    const user = users.find(u => u.username === username && u.password === password);
    if (user) {
        req.session.user = { username: user.username, role: user.role || 'User' };
        res.json({ success: true });
    } else {
        res.status(401).json({ success: false, message: 'Invalid credentials' });
    }
});

app.post('/api/logout', (req, res) => {
    req.session.destroy();
    res.json({ success: true });
});

app.get('/api/check-session', (req, res) => {
    if (req.session.user) {
        res.json({ authenticated: true, user: req.session.user });
    } else {
        res.json({ authenticated: false });
    }
});

// --- USER MANAGEMENT API ---
// Strictly restricted to Admin role
const checkAdmin = (req, res, next) => {
    if (req.session.user && req.session.user.role === 'Admin') {
        next();
    } else {
        res.status(403).send('Forbidden: Admin access required');
    }
};

app.get('/api/users', checkAuth, checkAdmin, (req, res) => {
    const users = getUsers().map(u => ({ username: u.username, role: u.role || 'User' })); // Don't send passwords
    res.json(users);
});

app.post('/api/users', checkAuth, checkAdmin, (req, res) => {
    const { username, password, role } = req.body;
    if (!username || !password || !role) return res.status(400).send('User/Pass/Role required');
    const users = getUsers();
    if (users.find(u => u.username === username)) return res.status(400).send('User exists');
    users.push({ username, password, role });
    saveUsers(users);
    res.json({ success: true });
});

app.delete('/api/users/:username', checkAuth, checkAdmin, (req, res) => {
    const username = req.params.username;
    if (username === 'admin') return res.status(400).send('Cannot delete primary admin');
    let users = getUsers();
    users = users.filter(u => u.username !== username);
    saveUsers(users);
    res.json({ success: true });
});

app.listen(port, () => {
    console.log(`System running at http://localhost:${port}`);
});