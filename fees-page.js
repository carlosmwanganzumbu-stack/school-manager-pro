
import { supabase, isSupabaseConfigured } from '../config/supabase.js';

import {
    getCurrentSession,
    getUserAccess
} from '../core/auth.js';

import {
    renderSidebar,
    initializeSidebar
} from '../components/sidebar.js';

// =========================================
// ELEMENTS HTML
// =========================================

const elements = {
    form: document.getElementById('tariffForm'),
    formCard: document.getElementById('tariffFormCard'),

    schoolYear: document.getElementById('tariffSchoolYear'),
    classSelect: document.getElementById('tariffClass'),
    category: document.getElementById('tariffCategory'),

    amount: document.getElementById('tariffAmount'),
    currency: document.getElementById('tariffCurrency'),
    billingMode: document.getElementById('tariffBillingMode'),
    latePolicy: document.getElementById('tariffLatePolicy'),
    penalty: document.getElementById('tariffPenalty'),

    search: document.getElementById('tariffSearch'),
    filter: document.getElementById('tariffStatusFilter'),

    table: document.getElementById('tariffsTableBody'),

    total: document.getElementById('totalTariffs'),
    active: document.getElementById('activeTariffs'),
    totalCategories: document.getElementById('totalCategories'),

    saveButton: document.getElementById('saveTariffBtn'),
    toastContainer: document.getElementById('toastContainer')
};

// =========================================
// DONNEES
// =========================================

let currentUser = null;
let currentAccess = null;

let schoolYears = [];
let classes = [];
let categories = [];
let tariffs = [];

// =========================================
// OUTILS
// =========================================

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[character]);
}

function showToast(message, type = 'success') {
    if (!elements.toastContainer) {
        alert(message);
        return;
    }

    const toast = document.createElement('div');

    toast.className = type === 'error'
        ? 'toast error'
        : 'toast';

    toast.textContent = message;

    elements.toastContainer.appendChild(toast);

    setTimeout(() => toast.remove(), 4000);
}

function showTableMessage(message) {
    if (!elements.table) return;

    elements.table.innerHTML = `
        <tr>
            <td colspan="7">${escapeHTML(message)}</td>
        </tr>
    `;
}

function formatAmount(amount) {
    return Number(amount).toLocaleString('fr-FR', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    });
}

function redirectToLogin() {
    window.location.replace('index.html');
}

// =========================================
// PERMISSIONS
// =========================================

function configurePermissions() {
    if (currentAccess.role !== 'school_admin') {
        elements.formCard.hidden = true;
    }
}

// =========================================
// CHARGEMENT DES ANNEES
// =========================================

async function loadSchoolYears() {
    const { data, error } = await supabase
        .from('school_years')
        .select('id, label, status')
        .eq('school_id', currentAccess.schoolId)
        .order('start_date', { ascending: false });

    if (error) {
        console.error('Erreur années scolaires:', error);
        throw error;
    }

    schoolYears = data || [];

    elements.schoolYear.innerHTML =
        '<option value="">Choisir une année scolaire</option>';

    schoolYears.forEach(year => {
        const option = document.createElement('option');

        option.value = year.id;
        option.textContent = year.label;

        elements.schoolYear.appendChild(option);
    });
}

// =========================================
// CHARGEMENT DES CLASSES
// =========================================

async function loadClasses() {
    const { data, error } = await supabase
        .from('classes')
        .select('id, name, class_code, is_active')
        .eq('school_id', currentAccess.schoolId)
        .eq('is_active', true)
        .order('name');

    if (error) {
        console.error('Erreur classes:', error);
        throw error;
    }

    classes = data || [];

    elements.classSelect.innerHTML =
        '<option value="">Choisir une classe</option>';

    classes.forEach(item => {
        const option = document.createElement('option');

        option.value = item.id;
        option.textContent = `${item.name} (${item.class_code})`;

        elements.classSelect.appendChild(option);
    });
}

// =========================================
// CHARGEMENT DES CATEGORIES
// =========================================

async function loadCategories() {
    const { data, error } = await supabase
        .from('fee_categories')
        .select('id, code, name, is_active')
        .eq('school_id', currentAccess.schoolId)
        .eq('is_active', true)
        .order('name');

    if (error) {
        console.error('Erreur catégories:', error);
        throw error;
    }

    categories = data || [];

    elements.category.innerHTML =
        '<option value="">Choisir une catégorie</option>';

    categories.forEach(item => {
        const option = document.createElement('option');

        option.value = item.id;
        option.textContent = item.name;

        elements.category.appendChild(option);
    });

    elements.totalCategories.textContent = categories.length;
}

// =========================================
// STATISTIQUES
// =========================================

function updateStatistics() {
    elements.total.textContent = tariffs.length;

    elements.active.textContent = tariffs.filter(
        item => item.is_active === true
    ).length;
}

// =========================================
// AFFICHAGE DES TARIFS
// =========================================

function renderTariffs() {
    const search = elements.search.value.trim().toLowerCase();
    const filter = elements.filter.value;

    const filtered = tariffs.filter(item => {
        const category = categories.find(
            category => category.id === item.fee_category_id
        );

        const classItem = classes.find(
            classItem => classItem.id === item.class_id
        );

        const year = schoolYears.find(
            year => year.id === item.school_year_id
        );

        const searchable = [
            category?.name,
            classItem?.name,
            classItem?.class_code,
            year?.label,
            item.currency
        ].join(' ').toLowerCase();

        const matchesSearch = searchable.includes(search);

        const matchesFilter =
            filter === 'all' ||
            (filter === 'active' && item.is_active) ||
            (filter === 'inactive' && !item.is_active);

        return matchesSearch && matchesFilter;
    });

    if (!filtered.length) {
        showTableMessage('Aucun tarif trouvé.');
        return;
    }

    elements.table.innerHTML = filtered.map(item => {
        const category = categories.find(
            category => category.id === item.fee_category_id
        );

        const classItem = classes.find(
            classItem => classItem.id === item.class_id
        );

        const year = schoolYears.find(
            year => year.id === item.school_year_id
        );

        const active = item.is_active === true;

        const action = currentAccess.role === 'school_admin'
            ? `<button type="button"
                data-action="toggle"
                data-id="${escapeHTML(item.id)}">
                ${active ? 'Désactiver' : 'Activer'}
               </button>`
            : '<span>Consultation</span>';

        return `
            <tr>
                <td>${escapeHTML(category?.name || 'Inconnue')}</td>
                <td>${escapeHTML(classItem?.name || 'Inconnue')}</td>
                <td>${escapeHTML(year?.label || 'Inconnue')}</td>
                <td><strong>${formatAmount(item.amount)}</strong></td>
                <td>${escapeHTML(item.currency)}</td>
                <td>
                    <span class="status-badge ${
                        active ? 'status-active' : 'status-inactive'
                    }">
                        ${active ? 'Actif' : 'Inactif'}
                    </span>
                </td>
                <td>${action}</td>
            </tr>
        `;
    }).join('');
}

// =========================================
// CHARGEMENT DES TARIFS
// =========================================

async function loadTariffs() {
    showTableMessage('Chargement des tarifs...');

    const { data, error } = await supabase
        .from('fee_tariffs')
        .select(`
            id,
            school_id,
            school_year_id,
            class_id,
            fee_category_id,
            amount,
            currency,
            billing_mode,
            late_policy,
            penalty_amount,
            is_active
        `)
        .eq('school_id', currentAccess.schoolId)
        .order('created_at', { ascending: false });

    if (error) {
        console.error('Erreur tarifs:', error);
        showTableMessage('Impossible de charger les tarifs.');
        showToast(error.message, 'error');
        return;
    }

    tariffs = data || [];

    updateStatistics();
    renderTariffs();
}

// =========================================
// GENERATION AUTOMATIQUE DES OBLIGATIONS
// =========================================

async function generateObligationsForTariff(tariff) {
    // Retrouver les élèves inscrits dans cette classe et cette année.

    const { data: enrollments, error: enrollmentError } = await supabase
        .from('enrollments')
        .select('id, student_id')
        .eq('school_id', tariff.school_id)
        .eq('school_year_id', tariff.school_year_id)
        .eq('class_id', tariff.class_id)
        .eq('status', 'enrolled');

    if (enrollmentError) throw enrollmentError;

    if (!enrollments || enrollments.length === 0) {
        return 0;
    }

    // Vérifier les obligations déjà créées pour ce tarif.

    const { data: existing, error: existingError } = await supabase
        .from('student_fee_obligations')
        .select('enrollment_id')
        .eq('school_id', tariff.school_id)
        .eq('tariff_id', tariff.id);

    if (existingError) throw existingError;

    const existingIds = new Set(
        (existing || []).map(item => item.enrollment_id)
    );

    const category = categories.find(
        item => item.id === tariff.fee_category_id
    );

    // Préparer uniquement les obligations manquantes.

    const obligations = enrollments
        .filter(item => !existingIds.has(item.id))
        .map(item => ({
            school_id: tariff.school_id,
            student_id: item.student_id,
            enrollment_id: item.id,
            school_year_id: tariff.school_year_id,
            class_id: tariff.class_id,
            tariff_id: tariff.id,
            fee_category_id: tariff.fee_category_id,
            amount_due: tariff.amount,
            currency: tariff.currency,
            status: 'unpaid',
            description: category?.name || 'Frais scolaires',
            created_by: currentUser.id
        }));

    if (obligations.length === 0) {
        return 0;
    }

    const { error: insertError } = await supabase
        .from('student_fee_obligations')
        .insert(obligations);

    if (insertError) throw insertError;

    return obligations.length;
}

// =========================================
// CREATION D'UN TARIF
// =========================================

async function createTariff(event) {
    event.preventDefault();

    if (currentAccess.role !== 'school_admin') {
        showToast(
            'Vous n’avez pas les autorisations nécessaires.',
            'error'
        );
        return;
    }

    const schoolYearId = elements.schoolYear.value;
    const classId = elements.classSelect.value;
    const categoryId = elements.category.value;

    const amount = Number(elements.amount.value);
    const currency = elements.currency.value;

    const billingMode = elements.billingMode.value;
    const latePolicy = elements.latePolicy.value;
    const penalty = Number(elements.penalty.value || 0);

    if (!schoolYearId || !classId || !categoryId) {
        showToast(
            'Veuillez compléter les champs obligatoires.',
            'error'
        );
        return;
    }

    if (!Number.isFinite(amount) || amount <= 0) {
        showToast(
            'Le montant doit être supérieur à zéro.',
            'error'
        );
        return;
    }

    if (!Number.isFinite(penalty) || penalty < 0) {
        showToast('Montant de pénalité invalide.', 'error');
        return;
    }

    const selectedCategory = categories.find(
        item => item.id === categoryId
    );

    // Minimum de 50 000 CDF uniquement
    // pour les frais scolaires.

    const categoryText = (
        `${selectedCategory?.code || ''} ${selectedCategory?.name || ''}`
    ).toLowerCase();

    const isSchoolFee =
        categoryText.includes('scolaire') &&
        !categoryText.includes('inscription');

    if (
        isSchoolFee &&
        currency === 'CDF' &&
        amount < 50000
    ) {
        showToast(
            'Les frais scolaires doivent être au minimum de 50 000 CDF.',
            'error'
        );
        return;
    }

    if (latePolicy === 'fixed' && penalty <= 0) {
        showToast(
            'Veuillez définir un montant de pénalité valide.',
            'error'
        );
        return;
    }

    const duplicate = tariffs.some(item =>
        item.school_year_id === schoolYearId &&
        item.class_id === classId &&
        item.fee_category_id === categoryId &&
        item.is_active === true
    );

    if (duplicate) {
        showToast(
            'Un tarif actif existe déjà pour cette classe, année et catégorie.',
            'error'
        );
        return;
    }

    elements.saveButton.disabled = true;
    elements.saveButton.textContent = 'Enregistrement...';

    try {
        // Enregistrer le tarif et récupérer sa ligne créée.

        const { data: newTariff, error } = await supabase
            .from('fee_tariffs')
            .insert({
                school_id: currentAccess.schoolId,
                school_year_id: schoolYearId,
                class_id: classId,
                fee_category_id: categoryId,
                amount,
                currency,
                billing_mode: billingMode,
                late_policy: latePolicy,
                penalty_amount: penalty,
                is_active: true,
                created_by: currentUser.id
            })
            .select('*')
            .single();

        if (error) throw error;

        // Générer les obligations sans annuler le tarif
        // si cette deuxième opération rencontre une erreur.

        try {
            const createdObligations =
                await generateObligationsForTariff(newTariff);

            showToast(
                `Tarif enregistré. ${createdObligations} obligation(s) créée(s).`
            );

        } catch (generationError) {
            console.error(
                'Erreur de génération des obligations:',
                generationError
            );

            showToast(
                'Tarif enregistré, mais la création des obligations a échoué.',
                'error'
            );
        }

        elements.form.reset();

        await loadTariffs();

    } catch (error) {
        console.error('Erreur création tarif:', error);

        showToast(
            error.message || 'Erreur lors de l’enregistrement.',
            'error'
        );

    } finally {
        elements.saveButton.disabled = false;
        elements.saveButton.textContent = 'Enregistrer le tarif';
    }
}

// =========================================
// ACTIVATION / DESACTIVATION
// =========================================

async function toggleTariff(tariffId) {
    if (currentAccess.role !== 'school_admin') {
        return;
    }

    const tariff = tariffs.find(item => item.id === tariffId);

    if (!tariff) return;

    const action = tariff.is_active ? 'désactiver' : 'activer';

    if (!confirm(`Voulez-vous vraiment ${action} ce tarif ?`)) {
        return;
    }

    const { error } = await supabase
        .from('fee_tariffs')
        .update({
            is_active: !tariff.is_active
        })
        .eq('id', tariffId)
        .eq('school_id', currentAccess.schoolId);

    if (error) {
        console.error(error);
        showToast(error.message, 'error');
        return;
    }

    showToast('Statut du tarif modifié.');

    await loadTariffs();
}

// =========================================
// EVENEMENTS
// =========================================

function initializeEvents() {
    elements.form.addEventListener('submit', createTariff);

    elements.search.addEventListener('input', renderTariffs);

    elements.filter.addEventListener('change', renderTariffs);

    elements.table.addEventListener('click', event => {
        const button = event.target.closest(
            'button[data-action="toggle"]'
        );

        if (!button) return;

        toggleTariff(button.dataset.id);
    });

    elements.latePolicy.addEventListener('change', () => {
        elements.penalty.disabled =
            elements.latePolicy.value !== 'fixed';

        if (elements.latePolicy.value !== 'fixed') {
            elements.penalty.value = 0;
        }
    });

    elements.penalty.disabled = true;
}

// =========================================
// INITIALISATION
// =========================================

async function initializeFeesPage() {
    try {
        if (!isSupabaseConfigured) {
            showToast(
                'Configuration Supabase manquante.',
                'error'
            );
            return;
        }

        const session = await getCurrentSession();

        currentUser = session?.user;

        if (!currentUser) {
            redirectToLogin();
            return;
        }

        currentAccess = await getUserAccess(currentUser);

        if (!currentAccess || !currentAccess.schoolId) {
            window.location.replace('dashboard.html');
            return;
        }

        const allowedRoles = ['school_admin', 'secretary'];

        if (!allowedRoles.includes(currentAccess.role)) {
            window.location.replace('school-dashboard.html');
            return;
        }

        renderSidebar(currentAccess, 'fees.html');
        initializeSidebar();

        configurePermissions();
        initializeEvents();

        await Promise.all([
            loadSchoolYears(),
            loadClasses(),
            loadCategories()
        ]);

        await loadTariffs();

    } catch (error) {
        console.error(
            'Initialisation gestion des frais:',
            error
        );

        showToast(
            error.message || 'Impossible de charger la page.',
            'error'
        );
    }
}

initializeFeesPage();
