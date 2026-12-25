
import { supabase } from '../config/supabase.js';
import { getUserAccess } from '../core/auth.js';
import { renderSidebar, initializeSidebar } from '../components/sidebar.js';

const state = {
    user: null,
    access: null,
    schoolId: null,
    role: null,
    register: null,
    session: null,
    isOpening: false,
    isClosing: false
};

const $ = (id) => document.getElementById(id);

function showToast(message, type = 'info') {
    const container = $('toastContainer');

    if (!container) {
        alert(message);
        return;
    }

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => toast.remove(), 4000);
}

function setText(id, value) {
    const element = $(id);
    if (element) element.textContent = value ?? '—';
}

function formatMoney(value) {
    return Number(value || 0).toLocaleString('fr-FR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function formatDate(value) {
    if (!value) return '—';

    return new Date(value).toLocaleString('fr-FR', {
        dateStyle: 'short',
        timeStyle: 'short'
    });
}

function setVisible(id, visible) {
    const element = $(id);
    if (element) element.hidden = !visible;
}

async function initializePage() {
    try {
        const { data: { user }, error } = await supabase.auth.getUser();

        if (error || !user) {
            window.location.href = 'login.html';
            return;
        }

        state.user = user;
        state.access = await getUserAccess(user);

        if (!state.access || !state.access.schoolId) {
            showToast('Accès à l’établissement non autorisé.', 'error');
            return;
        }

        state.schoolId = state.access.schoolId;
        state.role = state.access.role;

        if (!['school_admin', 'cashier'].includes(state.role)) {
            showToast('Vous ne pouvez pas gérer cette caisse.', 'error');
            return;
        }

        renderSidebar({
            role: state.role,
            email: user.email,
            currentPage: 'cash.html'
        });

        initializeSidebar();

        attachEvents();
        await loadOrCreateRegister();
        await loadActiveSession();
        await loadTodayStatistics();
        await loadCashMovements();

    } catch (error) {
        console.error('Initialisation caisse :', error);
        showToast('Impossible de charger la caisse.', 'error');
    }
}

async function loadOrCreateRegister() {
    const { data, error } = await supabase
        .from('cash_registers')
        .select('*')
        .eq('school_id', state.schoolId)
        .eq('cashier_user_id', state.user.id)
        .eq('is_active', true)
        .limit(1)
        .maybeSingle();

    if (error) {
        console.error('Recherche caisse :', error);
        showToast('Erreur lors du chargement de la caisse.', 'error');
        return;
    }

    if (data) {
        state.register = data;
        return;
    }

    const { data: newRegister, error: insertError } = await supabase
        .from('cash_registers')
        .insert({
            school_id: state.schoolId,
            cashier_user_id: state.user.id,
            register_name: `Caisse - ${state.user.email}`,
            is_active: true
        })
        .select()
        .single();

    if (insertError) {
        console.error('Création caisse :', insertError);
        showToast(
            'Impossible de créer la caisse. Vérifie les autorisations Supabase.',
            'error'
        );
        return;
    }

    state.register = newRegister;
}

async function loadActiveSession() {
    const { data, error } = await supabase
        .from('cash_sessions')
        .select('*')
        .eq('school_id', state.schoolId)
        .eq('cashier_user_id', state.user.id)
        .eq('status', 'open')
        .order('opened_at', { ascending: false })
        .limit(1)
        .maybeSingle();

    if (error) {
        console.error('Recherche session :', error);
        showToast('Erreur lors du chargement de la session.', 'error');
        return;
    }

    state.session = data || null;
    renderSession();
}

function renderSession() {
    const isOpen = Boolean(state.session);

    setVisible('noSessionCard', !isOpen);
    setVisible('openSessionCard', !isOpen);
    setVisible('activeSessionCard', isOpen);
    setVisible('closeSessionCard', isOpen);

    setText('cashStatus', isOpen ? 'Caisse ouverte' : 'Caisse fermée');

    if (!isOpen) return;

    const session = state.session;

    setText('sessionStatusBadge', 'Ouverte');
    setText('sessionOpenedAt', formatDate(session.opened_at));
    setText('sessionCashier', state.user.email);
    setText('sessionOpeningUSD', formatMoney(session.opening_float_usd));
    setText('sessionOpeningCDF', formatMoney(session.opening_float_cdf));
    setText('sessionReceivedUSD', '0,00');
    setText('sessionReceivedCDF', '0,00');
    setText('sessionBalanceUSD', formatMoney(session.opening_float_usd));
    setText('sessionBalanceCDF', formatMoney(session.opening_float_cdf));
}

async function openCashSession(event) {
    event.preventDefault();

    if (state.isOpening) return;

    if (!state.register) {
        showToast('Aucune caisse active n’est disponible.', 'error');
        return;
    }

    const openingUSD = Number($('openingFloatUSD')?.value || 0);
    const openingCDF = Number($('openingFloatCDF')?.value || 0);

    if (openingUSD < 0 || openingCDF < 0) {
        showToast('Les montants ne peuvent pas être négatifs.', 'error');
        return;
    }

    state.isOpening = true;
    const button = $('openSessionBtn');
    if (button) button.disabled = true;

    try {
        const { data, error } = await supabase
            .from('cash_sessions')
            .insert({
                school_id: state.schoolId,
                register_id: state.register.id,
                cashier_user_id: state.user.id,
                status: 'open',
                opening_float_usd: openingUSD,
                opening_float_cdf: openingCDF
            })
            .select()
            .single();

        if (error) throw error;

        state.session = data;
        renderSession();

        $('openSessionForm')?.reset();

        showToast('La session de caisse est ouverte.', 'success');

        await loadTodayStatistics();
        await loadCashMovements();

    } catch (error) {
        console.error('Ouverture de caisse :', error);
        showToast(
            error.message || 'Impossible d’ouvrir la caisse.',
            'error'
        );
    } finally {
        state.isOpening = false;
        if (button) button.disabled = false;
    }
}

async function loadTodayStatistics() {
    if (!state.schoolId) return;

    const start = new Date();
    start.setHours(0, 0, 0, 0);

    const end = new Date();
    end.setHours(23, 59, 59, 999);

    const { data, error } = await supabase
        .from('payments')
        .select('*')
        .eq('school_id', state.schoolId)
        .gte('created_at', start.toISOString())
        .lte('created_at', end.toISOString());

    if (error) {
        console.error('Statistiques caisse :', error);
        return;
    }

    const payments = data || [];

    const totalUSD = payments
        .filter(payment => String(payment.currency).toUpperCase() === 'USD')
        .reduce((sum, payment) => sum + Number(payment.amount_tendered || 0), 0);

    const totalCDF = payments
        .filter(payment => String(payment.currency).toUpperCase() === 'CDF')
        .reduce((sum, payment) => sum + Number(payment.amount_tendered || 0), 0);

    setText('todayPayments', payments.length);
    setText('todayAmountUSD', formatMoney(totalUSD));
    setText('todayAmountCDF', formatMoney(totalCDF));
}

async function loadCashMovements() {
    const tbody = $('cashMovementsTableBody');
    if (!tbody) return;

    if (!state.session) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5">Aucune session de caisse ouverte.</td>
            </tr>
        `;
        return;
    }

    const { data, error } = await supabase
        .from('payments')
        .select('*')
        .eq('school_id', state.schoolId)
        .eq('cash_session_id', state.session.id)
        .order('created_at', { ascending: false });

    if (error) {
        console.error('Mouvements caisse :', error);
        tbody.innerHTML = `
            <tr><td colspan="5">Impossible de charger les mouvements.</td></tr>
        `;
        return;
    }

    if (!data || data.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="5">Aucun paiement enregistré dans cette session.</td></tr>
        `;
        return;
    }

    tbody.innerHTML = data.map(payment => `
        <tr>
            <td>${formatDate(payment.created_at)}</td>
            <td>${escapeHTML(payment.reference || '—')}</td>
            <td>${formatMoney(payment.amount_tendered)}</td>
            <td>${escapeHTML(payment.currency || '—')}</td>
            <td>${escapeHTML(payment.status || 'Enregistré')}</td>
        </tr>
    `).join('');
}

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[character]);
}

function attachEvents() {
    $('openSessionForm')?.addEventListener('submit', openCashSession);
}

async function closeCashSession(event) {
    event.preventDefault();

    if (!state.session || state.isClosing) {
        showToast('Aucune session ouverte à fermer.', 'error');
        return;
    }

    const declaredUSD = Number($('closingAmountUSD')?.value || 0);
    const declaredCDF = Number($('closingAmountCDF')?.value || 0);
    const notes = $('closingNotes')?.value?.trim() || null;

    if (declaredUSD < 0 || declaredCDF < 0) {
        showToast('Les montants déclarés ne peuvent pas être négatifs.', 'error');
        return;
    }

    const button = $('closeSessionBtn');
    state.isClosing = true;
    if (button) button.disabled = true;

    try {
        const { data: payments, error: paymentsError } = await supabase
            .from('payments')
            .select('amount_tendered, currency')
            .eq('cash_session_id', state.session.id);

        if (paymentsError) throw paymentsError;

        const receivedUSD = (payments || [])
            .filter(p => String(p.currency).toUpperCase() === 'USD')
            .reduce((sum, p) => sum + Number(p.amount_tendered || 0), 0);

        const receivedCDF = (payments || [])
            .filter(p => String(p.currency).toUpperCase() === 'CDF')
            .reduce((sum, p) => sum + Number(p.amount_tendered || 0), 0);

        const calculatedUSD =
            Number(state.session.opening_float_usd || 0) + receivedUSD;

        const calculatedCDF =
            Number(state.session.opening_float_cdf || 0) + receivedCDF;

        const { error } = await supabase
            .from('cash_sessions')
            .update({
                status: 'closed',
                declared_closing_usd: declaredUSD,
                declared_closing_cdf: declaredCDF,
                calculated_closing_usd: calculatedUSD,
                calculated_closing_cdf: calculatedCDF,
                discrepancy_usd: declaredUSD - calculatedUSD,
                discrepancy_cdf: declaredCDF - calculatedCDF,
                closing_notes: notes,
                closed_at: new Date().toISOString()
            })
            .eq('id', state.session.id)
            .eq('school_id', state.schoolId);

        if (error) throw error;

        state.session = null;
        renderSession();

        $('closeSessionForm')?.reset();

        showToast('La caisse a été fermée.', 'success');

        await loadTodayStatistics();
        await loadCashMovements();
        await loadCashSessionsHistory();

    } catch (error) {
        console.error('Fermeture caisse :', error);
        showToast(
            error.message || 'Impossible de fermer la caisse.',
            'error'
        );
    } finally {
        state.isClosing = false;
        if (button) button.disabled = false;
    }
}

async function loadCashSessionsHistory() {
    const tbody = $('cashSessionsTableBody');
    if (!tbody) return;

    const { data, error } = await supabase
        .from('cash_sessions')
        .select('*')
        .eq('school_id', state.schoolId)
        .eq('cashier_user_id', state.user.id)
        .order('opened_at', { ascending: false })
        .limit(20);

    if (error) {
        console.error('Historique caisse :', error);
        tbody.innerHTML = `
            <tr><td colspan="5">Impossible de charger l'historique.</td></tr>
        `;
        return;
    }

    if (!data || data.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="5">Aucune session enregistrée.</td></tr>
        `;
        return;
    }

    tbody.innerHTML = data.map(session => `
        <tr>
            <td>${formatDate(session.opened_at)}</td>
            <td>${session.closed_at ? formatDate(session.closed_at) : 'En cours'}</td>
            <td>${formatMoney(session.declared_closing_usd)} USD</td>
            <td>${formatMoney(session.declared_closing_cdf)} CDF</td>
            <td>${escapeHTML(session.status || '—')}</td>
        </tr>
    `).join('');
}

// Événements de la page
$('closeSessionForm')?.addEventListener('submit', closeCashSession);

// Démarrage
initializePage();
