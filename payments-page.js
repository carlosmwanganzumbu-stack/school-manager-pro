
import { supabase } from '../config/supabase.js';

import { getUserAccess } from '../core/auth.js';

import {
    renderSidebar,
    initializeSidebar
} from '../components/sidebar.js';

// ==========================================
// ÉTAT DE LA PAGE
// ==========================================

const state = {
    user: null,
    access: null,
    schoolId: null,
    canRegisterPayment: false,
    cashSession: null,
    selectedStudent: null,
    obligations: [],
    categories: [],
    payments: [],
    isSaving: false
};

// ==========================================
// ÉLÉMENTS HTML
// ==========================================

const elements = {
    studentSearch: document.getElementById('studentSearch'),
    searchStudentBtn: document.getElementById('searchStudentBtn'),
    studentSearchResults: document.getElementById('studentSearchResults'),

    selectedStudentCard: document.getElementById('selectedStudentCard'),
    selectedStudentName: document.getElementById('selectedStudentName'),
    selectedStudentMatricule: document.getElementById('selectedStudentMatricule'),
    selectedStudentClass: document.getElementById('selectedStudentClass'),
    selectedStudentYear: document.getElementById('selectedStudentYear'),
    changeStudentBtn: document.getElementById('changeStudentBtn'),

    financialSituation: document.getElementById('financialSituation'),
    totalDue: document.getElementById('totalDue'),
    totalPaid: document.getElementById('totalPaid'),
    remainingBalance: document.getElementById('remainingBalance'),

    obligationsTableBody: document.getElementById('obligationsTableBody'),

    paymentForm: document.getElementById('paymentForm'),
    paymentObligation: document.getElementById('paymentObligation'),
    paymentAmount: document.getElementById('paymentAmount'),
    paymentCurrency: document.getElementById('paymentCurrency'),
    paymentMethod: document.getElementById('paymentMethod'),
    paymentNotes: document.getElementById('paymentNotes'),

    paymentPreview: document.getElementById('paymentPreview'),
    previewAmount: document.getElementById('previewAmount'),
    paymentNetAmount: document.getElementById('paymentNetAmount'),
    paymentChange: document.getElementById('paymentChange'),

    savePaymentBtn: document.getElementById('savePaymentBtn'),
    resetPaymentBtn: document.getElementById('resetPaymentBtn'),
    paymentFormCard: document.getElementById('paymentFormCard'),

    paymentsTableBody: document.getElementById('paymentsTableBody'),

    studentsCount: document.getElementById('studentsCount'),
    todayPayments: document.getElementById('todayPayments'),
    todayAmount: document.getElementById('todayAmount'),

    toastContainer: document.getElementById('toastContainer')
};

// ==========================================
// OUTILS
// ==========================================

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[character]);
}

function formatMoney(amount, currency = 'CDF') {
    const value = Number(amount || 0);

    return new Intl.NumberFormat('fr-FR', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    }).format(value) + ' ' + currency;
}

function formatDate(value) {
    if (!value) return '—';

    return new Date(value).toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    });
}

function showToast(message, type = 'info') {
    if (!elements.toastContainer) {
        alert(message);
        return;
    }

    const toast = document.createElement('div');

    toast.className = `toast toast-${type}`;
    toast.textContent = message;

    elements.toastContainer.appendChild(toast);

    setTimeout(() => {
        toast.remove();
    }, 4000);
}

function setLoading(button, loading, loadingText = 'Chargement...') {
    if (!button) return;

    if (loading) {
        button.dataset.originalText = button.textContent;
        button.disabled = true;
        button.textContent = loadingText;
    } else {
        button.disabled = false;

        if (button.dataset.originalText) {
            button.textContent = button.dataset.originalText;
        }
    }
}

function getLocalDayStart() {
    const date = new Date();

    date.setHours(0, 0, 0, 0);

    return date.toISOString();
}

function getCategoryName(categoryId) {
    const category = state.categories.find(
        item => item.id === categoryId
    );

    return category?.name || category?.label || 'Frais scolaire';
}

function renderObligations() {
    const tbody = elements.obligationsTableBody;

    if (!tbody) return;

    if (!state.obligations || state.obligations.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6">
                    Aucun frais enregistré pour cette inscription.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = state.obligations.map(item => {
        const due = Number(item.amount_due || 0);
        const paid = Number(item.amount_paid || 0);
        const balance = getObligationBalance(item);
        const currency = item.currency || 'CDF';

        let status = 'Impayé';

        if (balance <= 0) {
            status = 'Payé';
        } else if (paid > 0) {
            status = 'Partiellement payé';
        }

        return `
            <tr>
                <td>${escapeHTML(
                    getCategoryName(item.fee_category_id)
                )}</td>

                <td>${escapeHTML(
                    formatMoney(due, currency)
                )}</td>

                <td>${escapeHTML(
                    formatMoney(paid, currency)
                )}</td>

                <td>${escapeHTML(
                    formatMoney(balance, currency)
                )}</td>

                <td>${escapeHTML(currency)}</td>

                <td>${escapeHTML(status)}</td>
            </tr>
        `;
    }).join('');
}

function getObligationBalance(item) {
    const due = Number(item.amount_due || 0);
    const paid = Number(item.amount_paid || 0);

    return Math.max(0, due - paid);
}

function formatMixedAmounts(items, field) {
    const totals = {};

    items.forEach(item => {
        const currency = item.currency || 'CDF';

        totals[currency] = (totals[currency] || 0)
            + Number(item[field] || 0);
    });

    return Object.entries(totals)
        .map(([currency, amount]) => formatMoney(amount, currency))
        .join(' / ') || '0';
}

// ==========================================
// INITIALISATION
// ==========================================

async function initializePage() {
    try {
        const {
            data: { session },
            error
        } = await supabase.auth.getSession();

        if (error) throw error;

        if (!session?.user) {
            window.location.href = 'index.html';
            return;
        }

        state.user = session.user;
        state.access = await getUserAccess(state.user);

        state.schoolId =
            state.access?.school_id ||
            state.access?.schoolId ||
            null;

        if (!state.schoolId) {
            showToast(
                'Aucune école associée à votre compte.',
                'error'
            );
            return;
        }

        configurePermissions();

        renderSidebar(state.access);
        initializeSidebar();

        await loadCashSession();
        await loadCategories();
        await loadTodayStatistics();

        attachEvents();

    } catch (error) {
        console.error('Erreur initialisation paiements:', error);

        showToast(
            error.message || 'Impossible de charger la page.',
            'error'
        );
    }
}

// ==========================================
// AUTORISATIONS
// ==========================================


function configurePermissions() {
    const role =
        state.access?.role ||
        state.access?.school_role ||
        state.access?.membership?.role;

    state.canRegisterPayment = [
        'cashier',
        'school_admin'
    ].includes(role);

    if (elements.paymentFormCard) {
        elements.paymentFormCard.style.display =
            state.canRegisterPayment ? '' : 'none';
    }

    if (elements.savePaymentBtn) {
        elements.savePaymentBtn.disabled =
            !state.canRegisterPayment;
    }
}


// ==========================================
// SESSION DE CAISSE
// ==========================================

async function loadCashSession() {
    if (!state.canRegisterPayment) return;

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
        console.error('Erreur session caisse:', error);
        showCashNotice(
            'Impossible de vérifier votre session de caisse.'
        );
        return;
    }

    state.cashSession = data || null;

    if (!state.cashSession) {
        showCashNotice(
            'Vous devez ouvrir une session de caisse avant d’enregistrer un paiement.'
        );
    }
}

function showCashNotice(message) {
    const notice = document.getElementById('cashNotice');

    if (notice) {
        notice.textContent = message;
        notice.style.display = 'block';
    } else {
        showToast(message, 'warning');
    }

    updatePaymentButton();
}

function updatePaymentButton() {
    if (!elements.savePaymentBtn) return;

    const disabled =
        !state.canRegisterPayment ||
        !state.cashSession ||
        !state.selectedStudent ||
        state.isSaving;

    elements.savePaymentBtn.disabled = disabled;
}

// ==========================================
// CATÉGORIES DE FRAIS
// ==========================================

async function loadCategories() {
    const { data, error } = await supabase
        .from('fee_categories')
        .select('*')
        .eq('school_id', state.schoolId);

    if (error) {
        console.warn(
            'Chargement des catégories :',
            error.message
        );

        state.categories = [];
        return;
    }

    state.categories = data || [];
}

// ==========================================
// STATISTIQUES DU JOUR
// ==========================================

async function loadTodayStatistics() {
    const start = getLocalDayStart();

    const { data, error } = await supabase
        .from('payments')
        .select('id, amount_tendered, currency')
        .eq('school_id', state.schoolId)
        .gte('recorded_at', start);

    if (error) {
        console.error('Statistiques du jour:', error);
        return;
    }

    const payments = data || [];

    if (elements.todayPayments) {
        elements.todayPayments.textContent = payments.length;
    }

    if (elements.todayAmount) {
        elements.todayAmount.textContent =
            formatMixedAmounts(payments, 'amount_tendered');
    }
}

// ==========================================
// RECHERCHE DES ÉLÈVES
// ==========================================

async function searchStudents() {
    const search = elements.studentSearch?.value.trim();

    if (!search) {
        showToast('Entre le nom ou le matricule de l’élève.', 'warning');
        return;
    }

    setLoading(elements.searchStudentBtn, true, 'Recherche...');

    if (elements.studentSearchResults) {
        elements.studentSearchResults.innerHTML =
            '<p>Recherche en cours...</p>';
    }

    try {
        const { data: byName, error: nameError } = await supabase
            .from('students')
            .select('id, matricule, full_name, school_id')
            .eq('school_id', state.schoolId)
            .ilike('full_name', `%${search}%`)
            .limit(15);

        if (nameError) throw nameError;

        const { data: byMatricule, error: matriculeError } = await supabase
            .from('students')
            .select('id, matricule, full_name, school_id')
            .eq('school_id', state.schoolId)
            .ilike('matricule', `%${search}%`)
            .limit(15);

        if (matriculeError) throw matriculeError;

        const combined = [
            ...(byName || []),
            ...(byMatricule || [])
        ];

        const uniqueStudents = [
            ...new Map(combined.map(student => [
                student.id,
                student
            ])).values()
        ];

        renderStudentSearchResults(uniqueStudents);

    } catch (error) {
        console.error('Recherche élèves:', error);

        showToast(
            error.message || 'Erreur pendant la recherche.',
            'error'
        );

        if (elements.studentSearchResults) {
            elements.studentSearchResults.innerHTML = '';
        }

    } finally {
        setLoading(elements.searchStudentBtn, false);
    }
}

// ==========================================
// AFFICHAGE DES RÉSULTATS
// ==========================================

function renderStudentSearchResults(students) {
    const container = elements.studentSearchResults;

    if (!container) return;

    if (!students.length) {
        container.innerHTML =
            '<p class="empty-state">Aucun élève trouvé.</p>';
        return;
    }

    container.innerHTML = students.map(student => `
        <button
            type="button"
            class="student-result"
            data-student-id="${escapeHTML(student.id)}"
        >
            <strong>${escapeHTML(student.full_name)}</strong>
            <span>Matricule : ${escapeHTML(student.matricule)}</span>
        </button>
    `).join('');

    container.querySelectorAll('[data-student-id]')
        .forEach(button => {
            button.addEventListener('click', () => {
                const student = students.find(
                    item => item.id === button.dataset.studentId
                );

                if (student) {
                    selectStudent(student);
                }
            });
        });
}

// ==========================================
// SÉLECTION D'UN ÉLÈVE
// ==========================================


async function selectStudent(student) {
    state.selectedStudent = student;
    state.obligations = [];

    // Afficher la carte de l'élève
    if (elements.selectedStudentCard) {
        elements.selectedStudentCard.hidden = false;
    }

    // Afficher les informations personnelles
    elements.selectedStudentName.textContent =
        student.full_name || '—';

    elements.selectedStudentMatricule.textContent =
        student.matricule || '—';

    // Charger classe et année
    elements.selectedStudentClass.textContent = 'Chargement...';
    elements.selectedStudentYear.textContent = 'Chargement...';

    // Masquer les résultats de recherche
    elements.studentSearchResults.innerHTML = '';

    // Afficher la situation financière
    if (elements.financialSituation) {
        elements.financialSituation.hidden = false;
    }

    updatePaymentButton();

    await loadStudentFinancialSituation();
}


// ==========================================
// CHARGEMENT DE LA SITUATION FINANCIÈRE
// ==========================================

       
async function loadStudentFinancialSituation() {
    const student = state.selectedStudent;

    if (!student) return;

    try {
        // 1. Rechercher l'inscription de l'élève
        const { data: enrollments, error: enrollmentError } =
            await supabase
                .from('enrollments')
                .select('*')
                .eq('school_id', state.schoolId)
                .eq('student_id', student.id)
                .order('created_at', { ascending: false })
                .limit(1);

        if (enrollmentError) throw enrollmentError;

        const enrollment = enrollments?.[0] || null;

        state.selectedStudent.enrollment = enrollment;

        if (!enrollment) {
            elements.selectedStudentClass.textContent =
                'Inscription non trouvée';

            elements.selectedStudentYear.textContent = '—';

            state.obligations = [];
            renderObligations();
            updateFinancialTotals();
            populatePaymentObligations();

            showToast(
                'Aucune inscription trouvée pour cet élève.',
                'warning'
            );
            return;
        }

        // 2. Charger la classe
        if (enrollment.class_id) {
            const { data: classData, error: classError } =
                await supabase
                    .from('classes')
                    .select('id, name')
                    .eq('id', enrollment.class_id)
                    .maybeSingle();

            if (classError) throw classError;

            elements.selectedStudentClass.textContent =
                classData?.name || 'Classe introuvable';
        } else {
            elements.selectedStudentClass.textContent = '—';
        }

        // 3. Charger l'année scolaire
        if (enrollment.school_year_id) {
            const { data: yearData, error: yearError } =
                await supabase
                    .from('school_years')
                    .select('id, label')
                    .eq('id', enrollment.school_year_id)
                    .maybeSingle();

            if (yearError) throw yearError;

            elements.selectedStudentYear.textContent =
                yearData?.label || 'Année introuvable';
        } else {
            elements.selectedStudentYear.textContent = '—';
        }

        // 4. Charger les obligations financières
        const { data: obligations, error: obligationsError } =
            await supabase
                .from('student_fee_obligations')
                .select('*')
                .eq('school_id', state.schoolId)
                .eq('student_id', student.id)
                .eq('enrollment_id', enrollment.id)
                .neq('status', 'cancelled')
                .order('created_at', { ascending: true });

        if (obligationsError) throw obligationsError;

        const studentObligations = obligations || [];

        // 5. Charger les paiements déjà affectés à ces obligations
        const obligationIds = studentObligations.map(item => item.id);

        const paidAmounts = {};

        if (obligationIds.length > 0) {
            const { data: allocations, error: allocationsError } =
                await supabase
                    .from('payment_allocations')
                    .select('obligation_id, amount_credited')
                    .eq('school_id', state.schoolId)
                    .in('obligation_id', obligationIds);

            if (allocationsError) throw allocationsError;

            (allocations || []).forEach(allocation => {
                const id = allocation.obligation_id;

                paidAmounts[id] =
                    (paidAmounts[id] || 0) +
                    Number(allocation.amount_credited || 0);
            });
        }

        // 6. Ajouter le montant payé à chaque obligation
        state.obligations = studentObligations.map(item => ({
            ...item,
            amount_paid: paidAmounts[item.id] || 0
        }));

        // 7. Actualiser l'affichage
        renderObligations();
        updateFinancialTotals();
        populatePaymentObligations();

    } catch (error) {
        console.error('Situation financière :', error);

        showToast(
            error.message ||
            'Impossible de charger les informations de cet élève.',
            'error'
        );
    }
}

             
// ==========================================
// TOTAUX DE LA SITUATION FINANCIÈRE
// ==========================================

function updateFinancialTotals() {
    const obligations = state.obligations;

    const totals = {
        due: {},
        paid: {},
        remaining: {}
    };

    obligations.forEach(item => {
        const currency = item.currency || 'CDF';

        const due = Number(item.amount_due || 0);
        const paid = Number(item.amount_paid || 0);
        const remaining = getObligationBalance(item);

        totals.due[currency] =
            (totals.due[currency] || 0) + due;

        totals.paid[currency] =
            (totals.paid[currency] || 0) + paid;

        totals.remaining[currency] =
            (totals.remaining[currency] || 0) + remaining;
    });

    const formatTotals = values =>
        Object.entries(values)
            .map(([currency, amount]) =>
                formatMoney(amount, currency)
            )
            .join(' / ') || '0';

    if (elements.totalDue) {
        elements.totalDue.textContent =
            formatTotals(totals.due);
    }

    if (elements.totalPaid) {
        elements.totalPaid.textContent =
            formatTotals(totals.paid);
    }

    if (elements.remainingBalance) {
        elements.remainingBalance.textContent =
            formatTotals(totals.remaining);
    }
}

// ==========================================
// LISTE DES FRAIS POUR LE PAIEMENT
// ==========================================

function populatePaymentObligations() {
    const select = elements.paymentObligation;

    if (!select) return;

    const available = state.obligations.filter(item =>
        getObligationBalance(item) > 0
    );

    select.innerHTML = `
        <option value="">Choisir un frais à payer</option>
        ${available.map(item => `
            <option value="${escapeHTML(item.id)}">
                ${escapeHTML(getCategoryName(item.fee_category_id))}
                — Reste : ${escapeHTML(
                    formatMoney(getObligationBalance(item), item.currency)
                )}
            </option>
        `).join('')}
    `;

    if (available.length === 1) {
        select.value = available[0].id;

        if (elements.paymentCurrency) {
            elements.paymentCurrency.value =
                available[0].currency || 'CDF';
        }
    }
}

// ==========================================
// APERÇU DU PAIEMENT
// ==========================================

function updatePaymentPreview() {
    const amount = Number(elements.paymentAmount?.value || 0);
    const obligationId = elements.paymentObligation?.value;

    const obligation = state.obligations.find(
        item => item.id === obligationId
    );

    const currency =
        elements.paymentCurrency?.value ||
        obligation?.currency ||
        'CDF';

    const balance = obligation
        ? getObligationBalance(obligation)
        : 0;

    const netAmount = Math.min(amount, balance);
    const change = Math.max(0, amount - balance);

    if (elements.paymentPreview) {
        elements.paymentPreview.style.display =
            amount > 0 && obligation ? '' : 'none';
    }

    if (elements.previewAmount) {
        elements.previewAmount.textContent =
            formatMoney(amount, currency);
    }

    if (elements.paymentNetAmount) {
        elements.paymentNetAmount.textContent =
            formatMoney(netAmount, currency);
    }

    if (elements.paymentChange) {
        elements.paymentChange.textContent =
            formatMoney(change, currency);
    }

    updatePaymentButton();
}

// ==========================================
// VALIDATION DU PAIEMENT
// ==========================================

function validatePayment() {
    if (!state.canRegisterPayment) {
        showToast(
            'Vous n’avez pas l’autorisation d’enregistrer un paiement.',
            'error'
        );
        return false;
    }

    if (!state.cashSession) {
        showToast(
            'Ouvrez une session de caisse avant de continuer.',
            'warning'
        );
        return false;
    }

    if (!state.selectedStudent?.enrollment) {
        showToast(
            'Sélectionnez un élève inscrit.',
            'warning'
        );
        return false;
    }

    const obligationId = elements.paymentObligation?.value;

    const obligation = state.obligations.find(
        item => item.id === obligationId
    );

    if (!obligation) {
        showToast('Choisissez un frais à payer.', 'warning');
        return false;
    }

    const amount = Number(elements.paymentAmount?.value || 0);

    if (!Number.isFinite(amount) || amount <= 0) {
        showToast('Le montant doit être supérieur à zéro.', 'warning');
        return false;
    }

    if (amount > getObligationBalance(obligation)) {
        showToast(
            'Le montant dépasse le solde restant de ce frais.',
            'warning'
        );
        return false;
    }

    const currency = elements.paymentCurrency?.value;

    if (!currency || currency !== obligation.currency) {
        showToast(
            'La devise choisie doit correspondre à celle du frais.',
            'warning'
        );
        return false;
    }

    return true;
}

// ==========================================
// ENREGISTREMENT DU PAIEMENT
// ==========================================

async function savePayment(event) {
    event?.preventDefault();

    if (state.isSaving) return;

    if (!validatePayment()) return;

    const obligationId = elements.paymentObligation.value;

    const obligation = state.obligations.find(
        item => item.id === obligationId
    );

    const amount = Number(elements.paymentAmount.value);
    const currency = elements.paymentCurrency.value;

    state.isSaving = true;
    updatePaymentButton();

    setLoading(
        elements.savePaymentBtn,
        true,
        'Enregistrement...'
    );

    try {
        const allocations = [{
            obligation_id: obligation.id,
            amount_tendered_allocated: amount
        }];

        const { data, error } = await supabase.rpc(
            'register_school_payment',
            {
                p_school_id: state.schoolId,
                p_student_id: state.selectedStudent.id,
                p_enrollment_id: state.selectedStudent.enrollment.id,
                p_cash_session_id: state.cashSession.id,
                p_amount_tendered: amount,
                p_change_amount: 0,
                p_currency: currency,
                p_allocations: allocations,
                p_device_operation_id: null,
                p_notes: elements.paymentNotes?.value.trim() || null
            }
        );

        if (error) throw error;

        if (!data || data.success === false) {
            throw new Error(
                data?.message || 'Le paiement n’a pas été confirmé.'
            );
        }

        const paymentId =
            data.payment_id ||
            data.payment?.id ||
            data.id ||
            null;

        const receiptNumber =
            data.receipt_number ||
            data.receipt?.receipt_number ||
            null;

        showToast(
            'Paiement enregistré avec succès.',
            'success'
        );

        if (receiptNumber) {
            showToast(
                `Numéro du reçu : ${receiptNumber}`,
                'success'
            );
        }

        resetPaymentForm();

        await loadStudentFinancialSituation();
        await loadTodayStatistics();
        await loadPaymentHistory();

        if (paymentId) {
            await loadReceipt(paymentId, receiptNumber);
        }

    } catch (error) {
        console.error('Enregistrement paiement:', error);

        showToast(
            error.message || 'Erreur lors de l’enregistrement du paiement.',
            'error'
        );

    } finally {
        state.isSaving = false;

        setLoading(elements.savePaymentBtn, false);

        updatePaymentButton();
    }
}

// ==========================================
// RÉINITIALISER LE FORMULAIRE
// ==========================================

function resetPaymentForm() {
    elements.paymentForm?.reset();

    if (elements.paymentMethod) {
        elements.paymentMethod.value = 'cash';
    }

    if (elements.paymentPreview) {
        elements.paymentPreview.style.display = 'none';
    }

    updatePaymentButton();
}

// ==========================================
// HISTORIQUE DES PAIEMENTS
// ==========================================

async function loadPaymentHistory() {
    if (!state.selectedStudent) return;

    const { data, error } = await supabase
        .from('payments')
        .select(`
            id,
            amount_tendered,
            currency,
            recorded_at,
            payment_reference,
            change_amount,
            status
        `)
        .eq('school_id', state.schoolId)
        .eq('student_id', state.selectedStudent.id)
        .order('recorded_at', { ascending: false })
        .limit(30);

    if (error) {
        console.error('Historique paiements:', error);
        return;
    }

    state.payments = data || [];

    renderPaymentHistory();
}

function renderPaymentHistory() {
    const tbody = elements.paymentsTableBody;

    if (!tbody) return;

    if (!state.payments.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6">Aucun paiement enregistré.</td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = state.payments.map(payment => `
        <tr>
            <td>${escapeHTML(formatDate(payment.recorded_at))}</td>
            <td>${escapeHTML(payment.payment_reference || '—')}</td>
            <td>${escapeHTML(formatMoney(
                payment.amount_tendered,
                payment.currency
            ))}</td>
            <td>${escapeHTML(formatMoney(
                payment.change_amount,
                payment.currency
            ))}</td>
            <td>${escapeHTML(payment.status || '—')}</td>
            <td>
                <button
                    type="button"
                    class="btn btn-sm btn-secondary"
                    data-receipt-id="${escapeHTML(payment.id)}"
                >
                    Voir reçu
                </button>
            </td>
        </tr>
    `).join('');

    tbody.querySelectorAll('[data-receipt-id]')
        .forEach(button => {
            button.addEventListener('click', () => {
                loadReceipt(button.dataset.receiptId);
            });
        });
}

// ==========================================
// CHARGER ET AFFICHER LE REÇU
// ==========================================

async function loadReceipt(paymentId, knownReceiptNumber = null) {
    try {
        const { data: receipt, error } = await supabase
            .from('receipts')
            .select('id, receipt_number, issued_at, payment_id')
            .eq('school_id', state.schoolId)
            .eq('payment_id', paymentId)
            .maybeSingle();

        if (error) throw error;

        const receiptNumber =
            receipt?.receipt_number || knownReceiptNumber;

        if (!receiptNumber) {
            showToast(
                'Le paiement existe, mais son numéro de reçu est introuvable.',
                'warning'
            );
            return;
        }

        const student = state.selectedStudent;

        const payment = state.payments.find(
            item => item.id === paymentId
        );

        const amount = payment?.amount_tendered ??
            Number(elements.paymentAmount?.value || 0);

        const currency = payment?.currency ||
            elements.paymentCurrency?.value ||
            'CDF';

        const date = receipt?.issued_at ||
            payment?.recorded_at ||
            new Date().toISOString();

        printReceipt({
            receiptNumber,
            studentName: student?.full_name || '',
            matricule: student?.matricule || '',
            amount,
            currency,
            date,
            reference: payment?.payment_reference || ''
        });

    } catch (error) {
        console.error('Chargement reçu:', error);

        showToast(
            error.message || 'Impossible de charger le reçu.',
            'error'
        );
    }
}

// ==========================================
// IMPRESSION DU REÇU
// ==========================================

function printReceipt(receipt) {
    const printWindow = window.open('', '_blank');

    if (!printWindow) {
        showToast(
            'Autorisez les fenêtres contextuelles pour imprimer le reçu.',
            'warning'
        );
        return;
    }

    printWindow.document.write(`
        <!DOCTYPE html>
        <html lang="fr">
        <head>
            <meta charset="UTF-8">
            <title>Reçu ${escapeHTML(receipt.receiptNumber)}</title>

            <style>
                body {
                    font-family: Arial, sans-serif;
                    padding: 30px;
                    color: #111;
                }

                .receipt {
                    max-width: 500px;
                    margin: auto;
                    border: 1px solid #222;
                    padding: 25px;
                }

                h2, h3 {
                    text-align: center;
                }

                .number {
                    text-align: center;
                    font-size: 20px;
                    font-weight: bold;
                    margin: 20px 0;
                }

                .line {
                    border-bottom: 1px dashed #777;
                    margin: 15px 0;
                }

                .amount {
                    font-size: 22px;
                    font-weight: bold;
                    text-align: center;
                    margin: 25px 0;
                }

                .footer {
                    text-align: center;
                    margin-top: 30px;
                    font-size: 12px;
                }
            </style>
        </head>

        <body>
            <div class="receipt">
                <h2>SCHOOL MANAGER PRO</h2>
                <h3>REÇU DE PAIEMENT</h3>

                <div class="number">
                    N° ${escapeHTML(receipt.receiptNumber)}
                </div>

                <div class="line"></div>

                <p><strong>Élève :</strong>
                    ${escapeHTML(receipt.studentName)}</p>

                <p><strong>Matricule :</strong>
                    ${escapeHTML(receipt.matricule)}</p>

                <p><strong>Date :</strong>
                    ${escapeHTML(formatDate(receipt.date))}</p>

                <p><strong>Référence :</strong>
                    ${escapeHTML(receipt.reference || '—')}</p>

                <div class="line"></div>

                <div class="amount">
                    ${escapeHTML(formatMoney(
                        receipt.amount,
                        receipt.currency
                    ))}
                </div>

                <div class="line"></div>

                <p>Mode de paiement : Espèces</p>

                <div class="footer">
                    Merci pour votre paiement.
                    <br><br>
                    Signature / Cachet
                </div>
            </div>

            <script>
                window.onload = function() {
                    window.print();
                };
            <\/script>
        </body>
        </html>
    `);

    printWindow.document.close();
}

// ==========================================
// ÉVÉNEMENTS
// ==========================================

function attachEvents() {
    elements.searchStudentBtn?.addEventListener(
        'click',
        searchStudents
    );

    elements.studentSearch?.addEventListener(
        'keydown',
        event => {
            if (event.key === 'Enter') {
                event.preventDefault();
                searchStudents();
            }
        }
    );

    elements.changeStudentBtn?.addEventListener(
        'click',
        () => {
            state.selectedStudent = null;
            state.obligations = [];

            if (elements.selectedStudentCard) {
                elements.selectedStudentCard.style.display = 'none';
            }

            if (elements.financialSituation) {
                elements.financialSituation.style.display = 'none';
            }

            if (elements.studentSearch) {
                elements.studentSearch.value = '';
                elements.studentSearch.focus();
            }

            if (elements.obligationsTableBody) {
                elements.obligationsTableBody.innerHTML = '';
            }

            updatePaymentButton();
        }
    );

    elements.paymentObligation?.addEventListener(
        'change',
        () => {
            const obligation = state.obligations.find(
                item => item.id === elements.paymentObligation.value
            );

            if (obligation && elements.paymentCurrency) {
                elements.paymentCurrency.value =
                    obligation.currency || 'CDF';
            }

            updatePaymentPreview();
        }
    );

    elements.paymentAmount?.addEventListener(
        'input',
        updatePaymentPreview
    );

    elements.paymentCurrency?.addEventListener(
        'change',
        updatePaymentPreview
    );

    elements.paymentForm?.addEventListener(
        'submit',
        savePayment
    );

    elements.resetPaymentBtn?.addEventListener(
        'click',
        resetPaymentForm
    );
}

// ==========================================
// DÉMARRAGE
// ==========================================

initializePage();
