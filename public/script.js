let currentUser = null;
let currentUserRole = null;

document.addEventListener('DOMContentLoaded', () => {
    // Check if logged in and identify role
    fetch('/api/check-session').then(res => res.json()).then(data => {
        if (!data.authenticated) {
            window.location.href = '/login.html';
        } else {
            currentUser = data.user.username;
            currentUserRole = data.user.role;
            // Show finance and payment tabs only for admin role
            if (currentUserRole === 'Admin') {
                const financeTab = document.getElementById('nav-finance');
                if (financeTab) financeTab.style.display = 'flex';
                const paymentsTab = document.getElementById('nav-payments');
                if (paymentsTab) paymentsTab.style.display = 'flex';
            }
        }
    });

    addItemRow(); // Add first row by default
    loadHistory();
});

// Section Navigation Logic
function showSection(name) {
    // Update navigation button states
    document.querySelectorAll('.nav-link').forEach(link => {
        link.classList.remove('active');
    });

    // Handle button highlighting based on the name passed
    const activeBtn = document.querySelector(`[onclick="showSection('${name}')"]`);
    if (activeBtn) activeBtn.classList.add('active');

    // Toggle section visibility
    document.querySelectorAll('.page-section').forEach(sec => {
        sec.classList.remove('active');
    });

    const targetSection = document.getElementById(`section-${name}`);
    if (targetSection) targetSection.classList.add('active');

    // Refresh history if entering history section
    if (name === 'history') loadHistory();
    // Refresh payments if entering payments section
    if (name === 'payments') loadPaymentsDashboard();
}

async function logout() {
    await fetch('/api/logout', { method: 'POST' });
    window.location.href = '/login.html';
}

function addItemRow(data = {}) {
    const tbody = document.querySelector('#itemsTable tbody');
    const tr = document.createElement('tr');

    tr.innerHTML = `
        <td><input type="text" class="desc" placeholder="Item Name" value="${data.description || ''}"></td>
        <td><input type="number" class="price" placeholder="0.00" step="0.01" value="${data.price || ''}"></td>
        <td><input type="number" class="qty" value="${data.qty || 1}" min="1"></td>
        <td><input type="number" class="discount" placeholder="0" min="0" max="100" value="${data.discount || ''}"></td>
        <td style="text-align: center;"><input type="checkbox" class="is-free" ${data.isFree ? 'checked' : ''}></td>
        <td><button class="btn-remove" onclick="removeRow(this)">X</button></td>
    `;
    tbody.appendChild(tr);
}

function removeRow(btn) {
    const row = btn.closest('tr');
    if (document.querySelectorAll('#itemsTable tbody tr').length > 1) {
        row.remove();
    }
}

function resetForm() {
    document.getElementById('customerName').value = '';
    document.getElementById('globalDiscount').value = '';
    document.getElementById('recallNumber').value = '';
    const tbody = document.querySelector('#itemsTable tbody');
    tbody.innerHTML = '';
    addItemRow();
}

async function loadHistory() {
    const res = await fetch('/api/invoices');
    const invoices = await res.json();
    const historyList = document.getElementById('historyList');
    if (!historyList) return;

    historyList.innerHTML = '';

    if (invoices.length === 0) {
        historyList.innerHTML = '<p style="text-align: center; color: #94a3b8; padding: 40px;">No documents found yet.</p>';
        updateAnalytics([]);
        return;
    }

    updateAnalytics(invoices);

    invoices.reverse().forEach(inv => {
        const isPaid = inv.status === 'Paid';
        const div = document.createElement('div');
        div.className = 'history-item';

        const isQuotation = inv.invoiceNum.startsWith('QE');
        const typeLabel = isQuotation ? '<span style="color:#f39c12; font-weight:bold;">[QUOT]</span>' : '<span style="color:#20B2AA; font-weight:bold;">[INV]</span>';
        const methodTag = inv.paymentMethod ? ` <span style="background:#eef2f3; padding:2px 6px; border-radius:4px; font-size:10px; color:#64748b;">${inv.paymentMethod}</span>` : '';

        div.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center;">
                <span style="font-size: 14px;">${typeLabel} <strong>#${inv.invoiceNum}</strong> - ${inv.customerName}${methodTag}</span>
                <span style="font-size: 11px; font-weight: 800; padding: 4px 8px; border-radius: 20px; background: ${isPaid ? '#f0fdf4' : '#fff1f2'}; color: ${isPaid ? '#16a34a' : '#e11d48'};">
                    ${isPaid ? 'PAID' : 'PENDING'}
                </span>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 5px;">
                <span style="color: #64748b; font-weight: 600; font-size: 14px;">${inv.currency} ${inv.finalTotal.toFixed(2)}</span>
                <div style="display: flex; gap: 8px;">
                    ${!isQuotation && currentUserRole === 'Admin' ? `
                        ${isPaid ?
                    `<button onclick="updateStatus('${inv.invoiceNum}', 'Unpaid')" style="padding: 5px 12px; background: #94a3b8; color: white;">Unpay</button>` :
                    `<button onclick="openPaymentModal('${inv.invoiceNum}')" style="padding: 5px 12px; background: #22c55e; color: white;">Add Payment</button>`
                }
                    ` : ''}
                    <button onclick="viewSpecificInvoice('${inv.invoiceNum}')" style="padding: 5px 12px; background: #334155; color: white;">View PDF</button>
                    <button onclick="recallSpecificInvoice('${inv.invoiceNum}')" style="padding: 5px 12px; border: 1px solid #cbd5e1; background: white; color: #475569;">Edit</button>
                </div>
            </div>
        `;
        historyList.appendChild(div);
    });
}

function updateAnalytics(invoices) {
    let totalInvoiced = 0;
    let totalCollected = 0;
    let totalPending = 0;
    let invCount = 0;
    let quotCount = 0;

    invoices.forEach(inv => {
        const isQuotation = inv.invoiceNum.startsWith('QE');
        if (isQuotation) {
            quotCount++;
        } else {
            invCount++;
            totalInvoiced += inv.finalTotal;
            if (inv.status === 'Paid') {
                totalCollected += inv.finalTotal;
            } else {
                totalPending += inv.finalTotal;
            }
        }
    });

    const elInvoiced = document.getElementById('totalInvoiced');
    const elCollected = document.getElementById('totalCollected');
    const elPending = document.getElementById('totalPending');
    const elDocs = document.getElementById('docCounts');

    if (elInvoiced) elInvoiced.innerText = `LKR ${totalInvoiced.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
    if (elCollected) elCollected.innerText = `LKR ${totalCollected.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
    if (elPending) elPending.innerText = `LKR ${totalPending.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
    if (elDocs) elDocs.innerText = `${invCount} Invoices / ${quotCount} Quotations`;
}

// Payment Modal Logic
let pendingPaymentInvoice = null;

function openPaymentModal(num) {
    pendingPaymentInvoice = num;
    const label = document.getElementById('paymentInvoiceNum');
    if (label) label.innerText = `Recording payment for #${num}`;
    const modal = document.getElementById('paymentModal');
    if (modal) modal.style.display = 'flex';
}

function closePaymentModal() {
    const modal = document.getElementById('paymentModal');
    if (modal) modal.style.display = 'none';
    pendingPaymentInvoice = null;
}

async function confirmPayment() {
    const methodSelect = document.getElementById('paymentMethodSelect');
    const method = methodSelect ? methodSelect.value : 'Cash';
    await updateStatus(pendingPaymentInvoice, 'Paid', method);
    closePaymentModal();
}

// Dedicated Payment Section Functions
async function loadPaymentsDashboard() {
    const res = await fetch('/api/invoices');
    const invoices = await res.json();

    const pendingList = document.getElementById('pendingPaymentsList');
    const completedList = document.getElementById('completedPaymentsList');

    if (!pendingList || !completedList) return;

    pendingList.innerHTML = '';
    completedList.innerHTML = '';

    const pendingInvoices = invoices.filter(inv => inv.status !== 'Paid' && !inv.invoiceNum.startsWith('QE'));
    const paidInvoices = invoices.filter(inv => inv.status === 'Paid' && !inv.invoiceNum.startsWith('QE'));

    if (pendingInvoices.length === 0) {
        pendingList.innerHTML = '<p style="text-align: center; color: #94a3b8; padding: 20px; font-size: 13px;">No pending settlements.</p>';
    } else {
        pendingInvoices.reverse().forEach(inv => {
            const div = document.createElement('div');
            div.className = 'history-item';
            div.innerHTML = `
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="font-size: 14px; font-weight: 600;">#${inv.invoiceNum} - ${inv.customerName}</span>
                    <button onclick="openPaymentModal('${inv.invoiceNum}')" style="background: #22c55e; color: white; padding: 6px 15px; font-size: 12px;">Settle Now</button>
                </div>
                <div style="margin-top: 8px; font-size: 15px; font-weight: 800; color: #1e293b;">
                    ${inv.currency} ${inv.finalTotal.toFixed(2)}
                </div>
            `;
            pendingList.appendChild(div);
        });
    }

    if (paidInvoices.length === 0) {
        completedList.innerHTML = '<p style="text-align: center; color: #94a3b8; padding: 20px; font-size: 13px;">No completed registry.</p>';
    } else {
        paidInvoices.reverse().forEach(inv => {
            const div = document.createElement('div');
            div.className = 'history-item';
            div.style.borderLeft = '4px solid #16a34a';
            div.innerHTML = `
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="font-size: 14px; color: #475569;">#${inv.invoiceNum} - ${inv.customerName}</span>
                    <span style="font-size: 11px; background: #f0fdf4; color: #16a34a; padding: 2px 8px; border-radius: 4px; font-weight: 700;">${inv.paymentMethod}</span>
                </div>
                <div style="margin-top: 8px; display: flex; justify-content: space-between; align-items: flex-end;">
                    <span style="font-size: 14px; font-weight: 800; color: #64748b;">${inv.currency} ${inv.finalTotal.toFixed(2)}</span>
                    <span style="font-size: 11px; color: #94a3b8;">${new Date().toLocaleDateString('en-GB')}</span>
                </div>
            `;
            completedList.appendChild(div);
        });
    }
}

async function updateStatus(num, status, paymentMethod = null) {
    const res = await fetch(`/api/invoice/${num}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, paymentMethod })
    });
    if (res.ok) {
        loadHistory();
        loadPaymentsDashboard(); // Also refresh the dashboard
    } else {
        alert("Failed to update status.");
    }
}

async function viewSpecificInvoice(num) {
    const response = await fetch(`/api/invoice/${num}/pdf`);
    if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        window.open(url, '_blank');
    } else {
        alert("Failed to fetch PDF.");
    }
}

async function recallSpecificInvoice(num) {
    const res = await fetch(`/api/invoice/${num}`);
    if (res.ok) {
        const inv = await res.json();
        populateForm(inv);
        showSection('invoicing'); // Switch back to form view
    } else {
        alert("Document not found.");
    }
}

async function recallInvoice() {
    const num = document.getElementById('recallNumber').value;
    if (!num) return;
    recallSpecificInvoice(num);
}

async function recallInvoicing() {
    const num = document.getElementById('recallNumberInvoicing').value;
    if (!num) return;
    recallSpecificInvoice(num);
}

function populateForm(inv) {
    document.getElementById('customerName').value = inv.customerName;
    document.getElementById('currency').value = inv.currency || 'LKR';
    document.getElementById('globalDiscount').value = inv.globalDiscount || '';

    const docType = inv.docType || 'invoice';
    const radios = document.getElementsByName('docType');
    radios.forEach(r => r.checked = (r.value === docType));

    const tbody = document.querySelector('#itemsTable tbody');
    tbody.innerHTML = '';
    inv.items.forEach(item => addItemRow(item));
}

async function generateInvoice() {
    const customerName = document.getElementById('customerName').value;
    const currency = document.getElementById('currency').value;
    const globalDiscount = parseFloat(document.getElementById('globalDiscount').value) || 0;
    const docType = document.querySelector('input[name="docType"]:checked').value;

    if (!customerName) return alert("Please enter a customer name.");

    const rows = document.querySelectorAll('#itemsTable tbody tr');
    const items = [];

    rows.forEach(row => {
        const description = row.querySelector('.desc').value;
        const price = parseFloat(row.querySelector('.price').value);
        const qty = parseInt(row.querySelector('.qty').value);
        const discount = parseFloat(row.querySelector('.discount').value) || 0;
        const isFree = row.querySelector('.is-free').checked;

        if (description) {
            items.push({ description, price: price || 0, qty, discount, isFree });
        }
    });

    if (items.length === 0) return alert("Please add at least one valid item.");

    const response = await fetch('/generate-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customerName, items, currency, globalDiscount, docType })
    });

    if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const contentDisposition = response.headers.get('Content-Disposition');
        let fileName = 'document.pdf';
        if (contentDisposition) {
            const fileNameMatch = contentDisposition.match(/filename="?(.+)"?/);
            if (fileNameMatch) fileName = fileNameMatch[1];
        }
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();

        setTimeout(() => {
            resetForm();
            loadHistory();
        }, 500);
    } else {
        alert("Failed to generate document.");
    }
}