
import { supabase } from '../config/supabase.js';
import { getUserAccess } from '../core/auth.js';

import {
    renderSidebar,
    initializeSidebar
} from '../components/sidebar.js';

import {
    getFinancialReport
} from '../services/report-service.js';

/* =========================================
   SCHOOL MANAGER PRO
   PAGE : RAPPORTS FINANCIERS
========================================= */

const elements = {
    period: document.getElementById('reportPeriod'),
    startDate: document.getElementById('reportStartDate'),
    endDate: document.getElementById('reportEndDate'),
    currency: document.getElementById('reportCurrency'),

    applyBtn: document.getElementById('applyFiltersBtn'),
    refreshBtn: document.getElementById('refreshReportsBtn'),

    totalPayments: document.getElementById('totalPayments'),
    totalCDF: document.getElementById('totalCDF'),
    totalUSD: document.getElementById('totalUSD'),
    totalSessions: document.getElementById('totalSessions'),

    categoryBody: document.getElementById('categoryReportBody'),
    paymentsBody: document.getElementById('paymentsReportBody'),
    cashBody: document.getElementById('cashReportBody'),

    message: document.getElementById('reportMessage'),
    toast: document.getElementById('toastContainer')
};

const state = {
    user: null,
    access: null,
    schoolId: null,
    role: null,
    report: null,
    loading: false
};

/* =========================================
   OUTILS
========================================= */

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);
}

function formatMoney(value, currency) {
    return new Intl.NumberFormat('fr-FR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    }).format(Number(value || 0)) + ' ' + currency;
}

function formatDate(value) {
    if (!value) return '—';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '—';

    return new Intl.DateTimeFormat('fr-FR', {
        dateStyle: 'short',
        timeStyle: 'short'
    }).format(date);
}

function localDateString(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
}

function showToast(message) {
    if (!elements.toast) {
        alert(message);
        return;
    }

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;

    elements.toast.appendChild(toast);

    setTimeout(() => toast.remove(), 4000);
}

function showMessage(message, type = 'info') {
    elements.message.hidden = false;
    elements.message.className = `report-message ${type}`;
    elements.message.textContent = message;
}

function hideMessage() {
    elements.message.hidden = true;
    elements.message.textContent = '';
}

function setLoading(loading) {
    state.loading = loading;

    elements.applyBtn.disabled = loading;
    elements.refreshBtn.disabled = loading;

    elements.applyBtn.textContent = loading
        ? 'Chargement...'
        : 'Appliquer';

    elements.refreshBtn.textContent = loading
        ? 'Actualisation...'
        : 'Actualiser';
}

function getCurrency() {
    return elements.currency.value;
}

function getVisiblePayments(payments) {
    const currency = getCurrency();

    if (currency === 'ALL') return payments;

    return payments.filter(
        payment => payment.currency === currency
    );
}

function getSelectedDates() {
    return {
        start: elements.startDate.value,
        end: elements.endDate.value
    };
}

/* =========================================
   GESTION DES PERIODES
========================================= */

function setPeriodDates(period) {
    const now = new Date();

    let start = new Date(now);
    let end = new Date(now);

    if (period === 'today') {
        // Aujourd'hui
    }

    if (period === 'week') {
        const day = now.getDay();
        const difference = day === 0 ? 6 : day - 1;

        start.setDate(now.getDate() - difference);
    }

    if (period === 'month') {
        start = new Date(
            now.getFullYear(),
            now.getMonth(),
            1
        );
    }

    if (period === 'year') {
        start = new Date(
            now.getFullYear(),
            0,
            1
        );
    }

    elements.startDate.value = localDateString(start);
    elements.endDate.value = localDateString(end);
}

/* =========================================
   INITIALISATION
========================================= */

async function initializePage() {
    try {
        const { data, error } = await supabase.auth.getUser();

        if (error || !data.user) {
            window.location.href = 'index.html';
            return;
        }

        state.user = data.user;

        state.access = await getUserAccess(state.user);

        if (!state.access) {
            window.location.href = 'index.html';
            return;
        }

        state.role = state.access.role;
        state.schoolId = state.access.schoolId;

        const allowedRoles = [
            'school_admin',
            'secretary',
            'cashier'
        ];

        if (
            !state.schoolId ||
            !allowedRoles.includes(state.role)
        ) {
            window.location.href = 'index.html';
            return;
        }

        renderSidebar({
            role: state.role,
            email: state.user.email,
            currentPage: 'reports.html'
        });

        initializeSidebar();

        setPeriodDates('month');

        attachEvents();

        await loadReports();

    } catch (error) {
        console.error('Initialisation rapports :', error);

        showMessage(
            'Impossible d’initialiser les rapports financiers.',
            'error'
        );
    }
}

/* =========================================
   CHARGEMENT DES RAPPORTS
========================================= */

async function loadReports() {
    if (state.loading) return;

    const dates = getSelectedDates();

    if (!dates.start || !dates.end) {
        showMessage(
            'Veuillez sélectionner les deux dates.',
            'error'
        );
        return;
    }

    if (dates.start > dates.end) {
        showMessage(
            'La date de début doit précéder la date de fin.',
            'error'
        );
        return;
    }

    setLoading(true);
    hideMessage();

    try {
        const report = await getFinancialReport(
            state.schoolId,
            dates.start,
            dates.end
        );

        state.report = report;

        renderStatistics();
        renderCategories();
        renderPayments();
        renderCashSessions();

        showMessage(
            'Rapports actualisés à partir des données Supabase.',
            'success'
        );

    } catch (error) {
        console.error('Chargement rapports :', error);

        showMessage(
            error.message || 'Erreur lors du chargement des rapports.',
            'error'
        );

        clearReports();

    } finally {
        setLoading(false);
    }
}

/* =========================================
   STATISTIQUES
========================================= */

function renderStatistics() {
    if (!state.report) return;

    const payments = getVisiblePayments(
        state.report.payments
    );

    let totalCDF = 0;
    let totalUSD = 0;

    payments.forEach(payment => {
        const amount = Number(payment.amount_tendered || 0);

        if (payment.currency === 'CDF') {
            totalCDF += amount;
        }

        if (payment.currency === 'USD') {
            totalUSD += amount;
        }
    });

    elements.totalPayments.textContent = payments.length;

    elements.totalCDF.textContent =
        formatMoney(totalCDF, 'CDF');

    elements.totalUSD.textContent =
        formatMoney(totalUSD, 'USD');

    elements.totalSessions.textContent =
        state.report.sessions.length;
}

/* =========================================
   RAPPORT PAR CATEGORIE
========================================= */

function renderCategories() {
    if (!state.report) return;

    const currency = getCurrency();

    const categories = state.report.categories || [];

    if (!categories.length) {
        elements.categoryBody.innerHTML = `
            <tr>
                <td colspan="4">
                    Aucun encaissement réparti par catégorie.
                </td>
            </tr>
        `;
        return;
    }

    elements.categoryBody.innerHTML = categories.map(item => {
        const cdf = currency === 'USD' ? 0 : item.CDF;
        const usd = currency === 'CDF' ? 0 : item.USD;

        return `
            <tr>
                <td>${escapeHTML(item.name)}</td>
                <td>${item.paymentCount}</td>
                <td>${formatMoney(cdf, 'CDF')}</td>
                <td>${formatMoney(usd, 'USD')}</td>
            </tr>
        `;
    }).join('');
}

/* =========================================
   HISTORIQUE DES PAIEMENTS
========================================= */

function renderPayments() {
    if (!state.report) return;

    const payments = getVisiblePayments(
        state.report.payments
    );

    if (!payments.length) {
        elements.paymentsBody.innerHTML = `
            <tr>
                <td colspan="7">
                    Aucun paiement trouvé pour cette période.
                </td>
            </tr>
        `;
        return;
    }

    elements.paymentsBody.innerHTML = payments.map(payment => {
        const statusLabels = {
            completed: 'Terminé',
            paid: 'Payé',
            pending: 'En attente',
            cancelled: 'Annulé',
            failed: 'Échoué',
            reversed: 'Annulé / corrigé'
        };

        const status = statusLabels[payment.status] ||
            payment.status ||
            'Non défini';

        return `
            <tr>
                <td>${escapeHTML(payment.payment_reference || payment.id)}</td>
                <td>${formatDate(payment.recorded_at)}</td>
                <td>${escapeHTML(payment.cashier_user_id || '—')}</td>
                <td>${escapeHTML(payment.student_id || '—')}</td>
                <td>${formatMoney(payment.amount_tendered, payment.currency)}</td>
                <td>${escapeHTML(payment.currency)}</td>
                <td>${escapeHTML(status)}</td>
            </tr>
        `;
    }).join('');
}

/* =========================================
   SITUATION DES CAISSES
========================================= */

function renderCashSessions() {
    if (!state.report) return;

    const sessions = state.report.sessions || [];

    if (!sessions.length) {
        elements.cashBody.innerHTML = `
            <tr>
                <td colspan="6">
                    Aucune session de caisse trouvée.
                </td>
            </tr>
        `;
        return;
    }

    elements.cashBody.innerHTML = sessions.map(session => `
        <tr>
            <td>${escapeHTML(session.cashier_user_id || '—')}</td>

            <td>${formatDate(session.opened_at)}</td>

            <td>${formatDate(session.closed_at)}</td>

            <td>${formatMoney(session.discrepancy_cdf, 'CDF')}</td>

            <td>${formatMoney(session.discrepancy_usd, 'USD')}</td>

            <td>${escapeHTML(session.status || 'Non défini')}</td>
        </tr>
    `).join('');
}

/* =========================================
   REINITIALISATION AFFICHAGE
========================================= */

function clearReports() {
    elements.totalPayments.textContent = '0';
    elements.totalCDF.textContent = formatMoney(0, 'CDF');
    elements.totalUSD.textContent = formatMoney(0, 'USD');
    elements.totalSessions.textContent = '0';

    elements.categoryBody.innerHTML = `
        <tr><td colspan="4">Données indisponibles.</td></tr>
    `;

    elements.paymentsBody.innerHTML = `
        <tr><td colspan="7">Données indisponibles.</td></tr>
    `;

    elements.cashBody.innerHTML = `
        <tr><td colspan="6">Données indisponibles.</td></tr>
    `;
}

/* =========================================
   EVENEMENTS
========================================= */

function attachEvents() {
    elements.period.addEventListener('change', () => {
        if (elements.period.value !== 'custom') {
            setPeriodDates(elements.period.value);
        }
    });

    elements.applyBtn.addEventListener('click', loadReports);

    elements.refreshBtn.addEventListener('click', loadReports);

    elements.currency.addEventListener('change', () => {
        if (!state.report) return;

        renderStatistics();
        renderCategories();
        renderPayments();
    });
}

/* =========================================
   DEMARRAGE
========================================= */

initializePage();
