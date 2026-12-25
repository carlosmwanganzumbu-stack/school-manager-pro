
import { supabase, isSupabaseConfigured } from '../config/supabase.js';

import {
    getCurrentSession,
    getUserAccess
} from '../core/auth.js';

import {
    renderSidebar,
    initializeSidebar
} from '../components/sidebar.js';

// ==========================================
// ÉTAT
// ==========================================

const state = {
    user: null,
    access: null,
    schoolId: null,
    school: null
};

// ==========================================
// ÉLÉMENTS HTML
// ==========================================

const elements = {
    app: document.getElementById('app'),
    schoolForm: document.getElementById('schoolSettingsForm'),
    schoolName: document.getElementById('schoolName'),
    schoolCode: document.getElementById('schoolCode'),
    timezone: document.getElementById('schoolTimezone'),
    defaultCurrency: document.getElementById('defaultCurrency'),
    exchangeRate: document.getElementById('exchangeRate'),
    saveFinancial: document.getElementById('saveFinancialSettings'),
    activeSchoolYear: document.getElementById('activeSchoolYear'),
    status: document.getElementById('settingsStatus'),
    toast: document.getElementById('toastContainer')
};

// ==========================================
// MESSAGES
// ==========================================

function showMessage(message, success = true) {
    elements.status.textContent = message;

    if (elements.toast) {
        elements.toast.textContent = message;
    }

    console.log(message);
}

// ==========================================
// DATE DU JOUR
// ==========================================

function getToday() {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
}

// ==========================================
// CHARGER L'ÉCOLE
// ==========================================

async function loadSchool() {
    const { data, error } = await supabase
        .from('schools')
        .select('id, name, code, status')
        .eq('id', state.schoolId)
        .single();

    if (error) throw error;

    state.school = data;

    elements.schoolName.value = data.name || '';
    elements.schoolCode.value = data.code || '';

    elements.timezone.value = 'Africa/Kinshasa';
}

// ==========================================
// CHARGER LES ANNÉES SCOLAIRES
// ==========================================

async function loadSchoolYears() {
    const { data, error } = await supabase
        .from('school_years')
        .select('id, label, status, start_date')
        .eq('school_id', state.schoolId)
        .order('start_date', { ascending: false });

    if (error) throw error;

    elements.activeSchoolYear.innerHTML = '';

    if (!data || data.length === 0) {
        elements.activeSchoolYear.innerHTML =
            '<option value="">Aucune année scolaire</option>';
        return;
    }

    data.forEach(year => {
        const option = document.createElement('option');

        option.value = year.id;
        option.textContent =
            year.label + (year.status === 'active' ? ' (Active)' : '');

        elements.activeSchoolYear.appendChild(option);

        if (year.status === 'active') {
            option.selected = true;
        }
    });

    elements.activeSchoolYear.disabled = true;
}

// ==========================================
// CHARGER LE TAUX DE CHANGE
// ==========================================

async function loadExchangeRate() {
    const { data, error } = await supabase
        .from('exchange_rates')
        .select('rate, effective_date')
        .eq('school_id', state.schoolId)
        .eq('from_currency', 'USD')
        .eq('to_currency', 'CDF')
        .order('effective_date', { ascending: false })
        .limit(1)
        .maybeSingle();

    if (error) throw error;

    if (data) {
        elements.exchangeRate.value = data.rate;
        showMessage(
            `Dernier taux enregistré : 1 USD = ${data.rate} CDF`
        );
    } else {
        elements.exchangeRate.value = '';
        showMessage('Aucun taux de change enregistré.');
    }
}

// ==========================================
// ENREGISTRER LE NOM DE L'ÉCOLE
// ==========================================

async function saveSchoolSettings(event) {
    event.preventDefault();

    const name = elements.schoolName.value.trim();

    if (!name) {
        showMessage('Le nom de l’établissement est obligatoire.', false);
        return;
    }

    const { error } = await supabase
        .from('schools')
        .update({
            name: name
        })
        .eq('id', state.schoolId);

    if (error) {
        console.error(error);
        showMessage('Erreur : impossible de modifier l’école.', false);
        return;
    }

    state.school.name = name;

    showMessage('Informations de l’établissement enregistrées.');
}

// ==========================================
// ENREGISTRER LE TAUX DE CHANGE
// ==========================================

async function saveFinancialSettings() {
    const rate = Number(elements.exchangeRate.value);

    if (!Number.isFinite(rate) || rate <= 0) {
        showMessage('Entre un taux de change valide.', false);
        return;
    }

    elements.saveFinancial.disabled = true;

    try {
        const { error } = await supabase
            .from('exchange_rates')
            .insert({
                school_id: state.schoolId,
                from_currency: 'USD',
                to_currency: 'CDF',
                rate: rate,
                effective_date: getToday(),
                created_by: state.user.id
            });

        if (error) throw error;

        showMessage(`Taux enregistré : 1 USD = ${rate} CDF`);
    } catch (error) {
        console.error(error);
        showMessage(
            error.message || 'Impossible d’enregistrer le taux.',
            false
        );
    } finally {
        elements.saveFinancial.disabled = false;
    }
}

// ==========================================
// INITIALISATION
// ==========================================

async function initializeSettingsPage() {
    try {
        if (!isSupabaseConfigured) {
            showMessage('Supabase n’est pas configuré.', false);
            return;
        }

        const session = await getCurrentSession();

        if (!session?.user) {
            window.location.href = 'login.html';
            return;
        }

        state.user = session.user;

        state.access = await getUserAccess(session.user);

        if (!state.access?.schoolId) {
            showMessage('Aucune école associée à ce compte.', false);
            return;
        }

        state.schoolId = state.access.schoolId;

        renderSidebar({
            role: state.access.role,
            email: session.user.email
        });

        initializeSidebar();

        // La devise principale n'est pas encore enregistrée
        // dans une colonne connue de la table schools.
        elements.defaultCurrency.disabled = true;

        await loadSchool();
        await loadSchoolYears();
        await loadExchangeRate();

        elements.schoolForm.addEventListener(
            'submit',
            saveSchoolSettings
        );

        elements.saveFinancial.addEventListener(
            'click',
            saveFinancialSettings
        );

        showMessage('Paramètres chargés avec succès.');

    } catch (error) {
        console.error('Erreur paramètres :', error);
        showMessage(
            error.message || 'Erreur lors du chargement des paramètres.',
            false
        );
    }
}

initializeSettingsPage();
